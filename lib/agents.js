/**
 * Agent 任务台账（lib/agents.js）。
 *
 * 落纸本身没有会话权限：Agent 模块的「派活」产物是结构化任务卡，
 * 由人在对话里说「按落纸任务 X 执行」驱动 DSH 的真实 Agent。
 * 台账只做三件事：
 *   1. dispatch：把目标写成一张任务卡（目标、指派、产出落点、状态机）
 *   2. record：记录进展（阶段推进、日志行），append-only
 *   3. list/read：给作战室 UI 读
 *
 * 持久化在 `<libraryRoot>/agents.json`（原子写、可恢复）。
 * 状态机：queued → running → done | blocked；blocked 可回 running。
 */

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { libraryRoot } from './store.js'

export const AGENT_STATUSES = ['queued', 'running', 'done', 'blocked']

export const AGENT_ROLES = [
  { id: 'write', label: '墨 · 写作', desc: '长文写作与润色，产出写回内容库' },
  { id: 'research', label: '星 · 调研', desc: '多源调研与综述，产出调研笔记' },
  { id: 'image', label: '采 · 配图', desc: '按图位规划生图，产出入 assets/' },
  { id: 'deck', label: '简 · 讲稿', desc: 'Markdown 转讲稿，产出 deck.html' },
]

/** 台账文件路径。 */
export function agentsPath() {
  return join(libraryRoot(), 'agents.json')
}

async function readStore() {
  try {
    const raw = await readFile(agentsPath(), 'utf8')
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed?.tasks) ? parsed.tasks : []
  } catch {
    return []
  }
}

async function writeStore(tasks) {
  const path = agentsPath()
  await mkdir(dirname(path), { recursive: true })
  const temp = `${path}.${process.pid}-${randomUUID().slice(0, 8)}.tmp`
  await writeFile(temp, `${JSON.stringify({ version: 1, tasks }, null, 2)}\n`, 'utf8')
  try {
    await rename(temp, path)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

function nowIso() {
  return new Date().toISOString()
}

function normalizeTask(raw) {
  const task = {
    id: String(raw?.id ?? randomUUID()),
    goal: String(raw?.goal ?? '').trim(),
    role: AGENT_ROLES.some((r) => r.id === raw?.role) ? raw.role : 'write',
    status: AGENT_STATUSES.includes(raw?.status) ? raw.status : 'queued',
    stages: Array.isArray(raw?.stages)
      ? raw.stages.map((s) => ({ label: String(s?.label ?? ''), state: ['todo', 'run', 'done'].includes(s?.state) ? s.state : 'todo' }))
      : [],
    logs: Array.isArray(raw?.logs)
      ? raw.logs.slice(0, 200).map((l) => ({
        at: String(l?.at ?? nowIso()), text: String(l?.text ?? '').slice(0, 500),
      }))
      : [],
    createdAt: String(raw?.createdAt ?? nowIso()),
    updatedAt: String(raw?.updatedAt ?? nowIso()),
  }
  if (task.goal === '') throw new Error('任务目标不能为空')
  return task
}

/** 派发新任务：目标必填，角色四选一，初始阶段可给。 */
export async function dispatchTask({ goal, role = 'write', stages = [] }) {
  if (String(goal ?? '').trim() === '') throw new Error('任务目标不能为空')
  const task = normalizeTask({
    goal: String(goal).trim(),
    role,
    status: 'queued',
    stages: (Array.isArray(stages) ? stages : []).map((label) => ({ label: String(label), state: 'todo' })),
    logs: [{ at: nowIso(), text: '任务已创建，等待接单' }],
  })
  const tasks = await readStore()
  tasks.unshift(task)
  await writeStore(tasks)
  return task
}

/** 记录一条日志并推进状态/阶段。 */
export async function recordTask(id, { status, stageIndex, stageState, log } = {}) {
  const tasks = await readStore()
  const index = tasks.findIndex((t) => t.id === id)
  if (index === -1) throw new Error(`no task ${JSON.stringify(id)}`)
  const task = { ...tasks[index], updatedAt: nowIso() }

  if (status !== undefined) {
    if (!AGENT_STATUSES.includes(status)) throw new Error(`invalid status ${JSON.stringify(status)}`)
    task.status = status
  }
  if (stageIndex !== undefined) {
    const i = Number(stageIndex)
    if (!Number.isInteger(i) || i < 0 || i >= task.stages.length) throw new Error(`invalid stage index ${i}`)
    if (stageState !== undefined) {
      if (!['todo', 'run', 'done'].includes(stageState)) throw new Error(`invalid stage state ${JSON.stringify(stageState)}`)
      task.stages = task.stages.map((s, si) => (si === i ? { ...s, state: stageState } : s))
    }
  }
  if (log !== undefined && String(log).trim() !== '') {
    task.logs = [...task.logs, { at: nowIso(), text: String(log).slice(0, 500) }].slice(-200)
  }
  tasks[index] = task
  await writeStore(tasks)
  return task
}

/** 列出任务（作战室默认只看未完成的）。 */
export async function listTasks({ includeDone = false } = {}) {
  const tasks = await readStore()
  const visible = includeDone ? tasks : tasks.filter((t) => t.status !== 'done')
  return visible.slice(0, 100)
}

/** 读单个任务。 */
export async function readTask(id) {
  const tasks = await readStore()
  const task = tasks.find((t) => t.id === id)
  if (!task) throw new Error(`no task ${JSON.stringify(id)}`)
  return task
}

/** 删除任务（软删：只从台账移除，日志随任务消失，不碰内容库）。 */
export async function removeTask(id) {
  const tasks = await readStore()
  const next = tasks.filter((t) => t.id !== id)
  if (next.length === tasks.length) throw new Error(`no task ${JSON.stringify(id)}`)
  await writeStore(next)
  return { id, removed: true }
}

/** 生成给 DSH Agent 的派单提示词：人复制进对话即可开工。 */
export function taskPrompt(task) {
  const role = AGENT_ROLES.find((r) => r.id === task.role) ?? AGENT_ROLES[0]
  const stages = task.stages.length
    ? `\n建议阶段：\n${task.stages.map((s, i) => `${i + 1}. ${s.label}`).join('\n')}`
    : ''
  return [
    `请执行落纸任务「${task.goal}」。`,
    `执行角色：${role.label}（${role.desc}）。`,
    '完成后用落纸工具把产出写入内容库，并用 agents op=record 汇报阶段与日志。',
    stages,
  ].filter(Boolean).join('\n')
}

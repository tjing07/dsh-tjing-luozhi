/**
 * Agent 模块回归：台账状态机（lib/agents.js 真实落盘）+ 组件树 + API 接线。
 * 运行：node test/agents-module.mjs
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const owned = await mkdtemp(join(tmpdir(), 'luozhi-agents-'))
process.env.LUOZHI_HOME = owned

const failures = []
function check(name, condition, detail = '') {
  if (condition) console.log(`  ok   ${name}`)
  else { failures.push(`${name} ${detail}`); console.log(`  FAIL ${name} ${detail}`) }
}

console.log('ledger (lib/agents.js)')
const ledger = await import('../lib/agents.js')
const { dispatchTask, recordTask, listTasks, readTask, removeTask, taskPrompt, AGENT_ROLES, AGENT_STATUSES } = ledger

check('四角色', AGENT_ROLES.length === 4 && ['write', 'research', 'image', 'deck'].every((id) => AGENT_ROLES.some((r) => r.id === id)))
check('状态机四态', AGENT_STATUSES.join() === 'queued,running,done,blocked')

let threw = false
try { await dispatchTask({ goal: '' }) } catch { threw = true }
check('空目标拒绝', threw)

const task = await dispatchTask({ goal: '补写量化综述第 4 节', role: 'research', stages: ['读原文', '改写', '写回'] })
check('派发生成 id', Boolean(task.id))
check('初始 queued', task.status === 'queued')
check('阶段三条', task.stages.length === 3 && task.stages.every((s) => s.state === 'todo'))
check('派单提示词含目标', taskPrompt(task).includes('补写量化综述第 4 节'))
check('派单提示词含角色', taskPrompt(task).includes('星 · 调研'))

const started = await recordTask(task.id, { status: 'running', stageIndex: 0, stageState: 'run', log: '开始读取原文' })
check('状态推进 running', started.status === 'running')
check('阶段 0 变 run', started.stages[0].state === 'run')
check('日志追加', started.logs.some((l) => l.text === '开始读取原文'))

const done = await recordTask(task.id, { stageIndex: 0, stageState: 'done', stageIndex2: 1, log: '读取完成' })
check('阶段 0 变 done', done.stages[0].state === 'done')

threw = false
try { await recordTask(task.id, { status: 'bad' }) } catch { threw = true }
check('非法状态拒绝', threw)
threw = false
try { await recordTask(task.id, { stageIndex: 99 }) } catch { threw = true }
check('越界阶段拒绝', threw)

const task2 = await dispatchTask({ goal: '另一件事', role: 'image' })
const list = await listTasks({})
check('未完成列表两条', list.length === 2)
const listAll = await listTasks({ includeDone: true })
check('全量含隐藏', listAll.length >= 2)

const readBack = await readTask(task.id)
check('读回一致', readBack.goal === '补写量化综述第 4 节')

const removed = await removeTask(task2.id)
check('移除确认', removed.removed === true)
check('移除后少一条', (await listTasks({})).length === 1)

const promptOf = taskPrompt(await readTask(task.id))
check('提示词含落纸工具说明', promptOf.includes('落纸工具'))

console.log('component tree')
const React = {
  Component: class Component { constructor(props) { this.props = props; this.state = {} } },
  // 真语义：children 合并进 props.children（类组件 render 从 this.props.children 取）。
  createElement: (type, props, ...children) => {
    const flat = children.flat()
    return { type, props: { ...props, ...(flat.length ? { children: flat } : {}) }, children: flat }
  },
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useRef: (initial) => ({ current: initial }),
}
const calls = []
const api = {
  get: (path) => {
    calls.push(['GET', path])
    if (path === '/agents') return Promise.resolve({
      tasks: [
        { id: 't1', goal: '补写第 4 节', role: 'research', status: 'running', updatedAt: '2026-12-17T12:00:00Z',
          stages: [{ label: '读原文', state: 'done' }, { label: '改写', state: 'run' }, { label: '写回', state: 'todo' }],
          logs: [{ at: '2026-12-17T11:30:00Z', text: '开始' }] },
        { id: 't2', goal: '配封面', role: 'image', status: 'queued', updatedAt: '2026-12-17T12:10:00Z', stages: [], logs: [] },
      ],
      roles: AGENT_ROLES,
    })
    return Promise.resolve({})
  },
  post: (path, body) => {
    calls.push(['POST', path, body])
    return Promise.resolve({ ok: true, task: { id: 't3', goal: body.goal }, prompt: 'PROMPT' })
  },
}
const { createAgentsModule } = await import('../src/modules/agents.js')
const { AgentsModule, AgentsView } = createAgentsModule(React, { api })

function collect(node, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((child) => collect(child, out)); return out }
  // 类组件（ModuleBoundary）：new 实例后 render
  if (typeof node.type === 'function') {
    if (node.type.prototype && typeof node.type.prototype.render === 'function') {
      const instance = new node.type(node.props)
      return collect(instance.render(), out)
    }
    return collect(node.type(node.props), out)
  }
  if (node.type) out.push(node)
  collect(node.children, out)
  if (node.props?.children) collect(node.props.children, out)
  return out
}
function textOf(node, out = []) {
  if (node === null || node === undefined || node === false) return out
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
  if (Array.isArray(node)) { node.forEach((child) => textOf(child, out)); return out }
  if (typeof node !== 'object') return out
  if (typeof node.type === 'function') return textOf(node.type(node.props), out)
  if (node.children) node.children.forEach((child) => textOf(child, out))
  if (node.props?.children) textOf(node.props.children, out)
  if (node.props?.['aria-label']) out.push(String(node.props['aria-label']))
  return out
}
const noop = () => {}

const tasks = [
  { id: 't1', goal: '补写第 4 节', role: 'research', status: 'running', updatedAt: '2026-12-17T12:00:00Z',
    stages: [{ label: '读原文', state: 'done' }, { label: '改写', state: 'run' }], logs: [{ at: '2026-12-17T11:30:00Z', text: '开始' }] },
]
const tree = AgentsView({
  tasks, roles: AGENT_ROLES, selectedRole: 'research', goal: '新目标',
  onRole: noop, onGoal: noop, onDispatch: noop, onCopyPrompt: noop, onAdvance: noop, onRemove: noop,
})
check('模块可渲染', Boolean(tree))
check('两栏布局', tree.props?.className === 'lz-agents')
const nodes = collect(tree)
const classes = new Set(nodes.map((n) => n.props?.className).filter(Boolean))
check('编队侧栏存在', classes.has('lz-agents-side'))
check('任务卡存在', classes.has('lz-agents-card'))
const text = textOf(tree).join(' ')
check('四角色渲染', ['墨 · 写作', '星 · 调研', '采 · 配图', '简 · 讲稿'].every((label) => text.includes(label)))
check('状态徽章渲染', text.includes('执行中'))
check('阶段线渲染', text.includes('读原文') && text.includes('改写'))
check('日志渲染', text.includes('开始'))
check('派单区渲染', text.includes('派发任务'))

console.log('a11y')
check('角色 aria-pressed', nodes.some((n) => n.props?.className === 'lz-agents-role' && 'aria-pressed' in n.props))
check('阶段 list 语义', nodes.some((n) => n.props?.className === 'lz-agents-stages' && n.props?.role === 'list'))
check('派单目标 aria-label', nodes.some((n) => n.props?.['aria-label'] === '任务目标'))
check('日志区 aria-label', nodes.some((n) => n.props?.['aria-label'] === '任务日志'))

console.log('css tokens')
const css = tree.children.find((child) => child?.type === 'style')?.children?.[0] ?? ''
check('样式随树注入', css.includes('lz-agents'))
check('样式只用语义 token', css.includes('var(--lz-bg)') && css.includes('var(--lz-accent)'))
check('样式无硬编码颜色', !/background:\s*#[0-9a-fA-F]/.test(css))
check('无障碍兜底', css.includes('prefers-reduced-motion'))
check('响应式断点', css.includes('max-width: 940px'))

console.log('module initial render')
const initial = AgentsModule({})
check('数据壳可渲染', Boolean(initial))

console.log('app shell integration')
const { createAppShell } = await import('../src/app.js')
const shell = createAppShell(React, { agents: () => tree }, { initialModule: 'agents' })
const shellNodes = collect(shell.AppShell({}))
check('骨架挂载 Agent 模块', shellNodes.some((n) => n.props?.className === 'lz-agents'))

await rm(owned, { recursive: true, force: true })
console.log(failures.length ? `\n${failures.length} FAILED` : '\nall agents-module checks passed')
process.exit(failures.length ? 1 : 0)

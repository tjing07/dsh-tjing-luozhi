// 讲解稿有自己独立的生命周期：一份项目包含创作要求和完整文档模型。
// 不依赖文章、不调用模型也能打开、编辑和导出。
import { lstat, mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { libraryRoot } from './store.js'
import { PALETTES, checkedReport, emptyReport, normalizeReport, reportStats } from './report.js'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const maxSize = 2 * 1024 * 1024
const conflict = '这份讲解稿已在别处修改，请重新打开或另存副本。'
function fail(message, status = 400) { throw Object.assign(new Error(message), { status }) }
function idOf(value) {
  if (typeof value !== 'string' || !uuid.test(value)) fail('无效的讲解稿项目编号。')
  return value
}
function str(input, max = 4096, fallback = '') {
  if (input === undefined) return fallback
  if (typeof input !== 'string' || input.length > 2 * max || [...input].length > max) fail(`讲解稿字段格式错误或超过 ${max} 字。`)
  return input
}
function pick(input, choices) {
  if (input === undefined) return choices[0]
  if (!choices.includes(input)) fail('无法识别的讲解稿设置。')
  return input
}
function int(value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail('章节数或当前位置不正确。')
  return value
}

function normalize(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) fail('缺少讲解稿草稿。')
  let report
  try { report = normalizeReport(d.report ?? emptyReport()) } catch (error) { fail(String(error?.message ?? error)) }
  const draft = {
    name: str(d.name, 100), prompt: str(d.prompt, 3000), material: str(d.material, 3000), id: str(d.id, 64),
    audience: str(d.audience, 120), purpose: str(d.purpose, 120, '主题分享'),
    sections: int(d.sections ?? 6, 3, 16), density: pick(d.density, ['regular', 'concise']), mode: pick(d.mode, ['ai', 'local']),
    palette: pick(d.palette, Object.keys(PALETTES)),
    step: pick(d.step ?? (report.sections.length ? 'edit' : 'brief'), ['brief', 'edit', 'preview']),
    active: int(d.active ?? 0, 0, Math.max(0, report.sections.length - 1)),
    warning: str(d.warning, 1000), origin: pick(d.origin, ['', 'ai', 'local', 'sample', 'deck', 'blank']),
    report,
  }
  if (draft.id && !/^[a-z0-9][a-z0-9-]{0,63}$/.test(draft.id)) fail('参考文稿编号无效。')
  const hasText = draft.prompt.trim() || draft.material.trim() || draft.name.trim()
  if (!report.sections.length && !hasText && draft.step !== 'brief') fail('请先输入主题或创建章节。')
  // 预览即导出态：进入预览前文档必须完整，避免「导出时才报错」。
  if (draft.step === 'preview') {
    try { checkedReport(report) } catch (error) { fail(String(error?.message ?? error)) }
  }
  if (Buffer.byteLength(JSON.stringify(draft)) > maxSize - 2048) fail('讲解稿过大，请缩短文字或拆分表格。')
  return draft
}

function summary({ projectId, revision, updated, draft }) {
  const { report, palette, step } = draft
  const stats = reportStats(report)
  const name = draft.name.trim() || report.title.trim() || draft.prompt.trim() || draft.material.trim() || '未命名讲解稿'
  const title = [...name.split('\n')[0]].slice(0, 100).join('')
  return { projectId, revision, updated, title, step, palette, total: stats.sections, blocks: stats.blocks, chars: stats.chars }
}

const root = () => join(libraryRoot(), 'report-projects')
async function checkDirectory(path, create) {
  if (create) await mkdir(path, { recursive: true, mode: 0o700 })
  try { if (!(await lstat(path)).isDirectory()) fail('讲解稿目录不是普通目录。'); return true }
  catch (e) { if (!create && e.code === 'ENOENT') return false; throw e }
}
async function fetchRecord(projectId) {
  const path = join(root(), idOf(projectId) + '.json')
  if (!await checkDirectory(root(), false)) return null
  const stat = await lstat(path).catch(e => { if (e.code === 'ENOENT') return null; throw e })
  if (!stat) return null
  if (!stat.isFile() || stat.size > maxSize) fail('讲解稿项目不可读取。')
  try {
    const r = JSON.parse(await readFile(path, 'utf8'))
    if (r.version !== 1 || r.projectId !== projectId || !Number.isSafeInteger(r.revision) || r.revision <= 0 || typeof r.updated !== 'string' || Number.isNaN(Date.parse(r.updated))) fail('项目格式错误。')
    return { projectId, revision: r.revision, updated: r.updated, draft: normalize(r.draft) }
  } catch { fail('讲解稿文件损坏或版本不支持，未覆盖原文件。', 422) }
}

export async function listReportProjects() {
  if (!await checkDirectory(root(), false)) return []
  const projects = []
  for (const entry of await readdir(root(), { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json') || !uuid.test(entry.name.slice(0, -5))) continue
    const record = await fetchRecord(entry.name.slice(0, -5)).catch(() => null)
    if (record) projects.push(summary(record))
  }
  return projects.sort((a, b) => b.updated.localeCompare(a.updated))
}

export async function readReportProject(projectId) {
  const record = await fetchRecord(projectId)
  if (!record) fail('讲解稿已移走或不存在。', 404)
  return { ...summary(record), draft: record.draft }
}

// UI 和工具写入共用一个 Host。按项目串行比较并交换版本；只重命名完整记录，
// 中断的写入不会留下半个文件。
const writers = new Map()
function serial(id, work) {
  const promise = (writers.get(id) ?? Promise.resolve()).catch(() => {}).then(work)
  writers.set(id, promise)
  return promise.finally(() => { if (writers.get(id) === promise) writers.delete(id) })
}

export async function saveReportProject({ projectId = randomUUID(), revision = 0, draft } = {}) {
  const clean = normalize(draft)
  return serial(idOf(projectId), async () => {
    const current = await fetchRecord(projectId)
    if (!current && revision !== 0) fail('讲解稿已移走或不存在。', 404)
    if (current && JSON.stringify(current.draft) === JSON.stringify(clean)) return { ...summary(current), draft: clean }
    if (current && revision !== current.revision) fail(conflict, 409)
    const record = { version: 1, projectId, revision: revision + 1, updated: new Date().toISOString(), draft: clean }
    await checkDirectory(root(), true)
    const tmp = join(root(), randomUUID() + '.tmp')
    try {
      await writeFile(tmp, JSON.stringify(record), { flag: 'wx', mode: 0o600 })
      await rename(tmp, join(root(), projectId + '.json'))
    } catch { await unlink(tmp).catch(() => {}); fail('保存讲解稿失败，请检查本机磁盘和目录权限。', 500) }
    return { ...summary(record), draft: clean }
  })
}

export async function trashReportProject({ projectId, revision } = {}) {
  return serial(idOf(projectId), async () => {
    const current = await readReportProject(projectId)
    if (revision !== current.revision) fail(conflict, 409)
    const backup = join(root(), 'trash')
    await checkDirectory(backup, true)
    await rename(join(root(), projectId + '.json'), join(backup, `${projectId}-${randomUUID()}.json`))
    return { projectId, trashed: true }
  })
}

/**
 * 讲解稿（长文档 HTML）的回归：
 * 文档模型与校验、原文直出、PPT 转写、AI 独立生成、项目库、导出与下载、工具命令。
 * 运行：node test/report.mjs
 */

import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SAMPLE_REPORT } from '../src/modules/report-copy.js'
import {
  BLOCK_TYPES, LIMITS, PALETTES, blankBlock, checkedReport, emptyReport, normalizeReport,
  renderReportHtml, reportFromMarkdown, reportFromSlides, reportStats,
} from '../lib/report.js'

// ---- 文档模型 -------------------------------------------------------------
assert.deepEqual(Object.keys(PALETTES).sort(), ['cinnabar', 'ink', 'teal'])
assert.equal(BLOCK_TYPES.length, 10)
assert.deepEqual(emptyReport(), { title: '', subtitle: '', chips: [], sections: [] })
for (const type of BLOCK_TYPES) assert.equal(blankBlock(type).type, type)
assert.throws(() => blankBlock('video'), /不支持的内容块类型/)

const doc = checkedReport(SAMPLE_REPORT)
assert.equal(doc.title, '端侧相册检索试点方案')
assert.equal(doc.sections.length, 4)
assert.deepEqual(doc.sections[0].blocks.map((b) => b.type), ['text', 'cards', 'callout'])
assert.equal(doc.sections[1].blocks[1].type, 'flow')
assert.equal(doc.sections[1].blocks[1].steps[3].tone, 'decision')
assert.equal(doc.sections[2].blocks[0].type, 'compare')
assert.equal(doc.sections[2].blocks[1].type, 'metrics')
assert.equal(doc.sections[3].blocks[1].rows.length, 3)

// 表格行按表头补齐；多余列丢弃。
const padded = normalizeReport({ title: 't', sections: [{ title: 's', blocks: [{ type: 'table', header: ['a', 'b'], rows: [['1'], ['1', '2', '3']] }] }] })
assert.deepEqual(padded.sections[0].blocks[0].rows, [['1', ''], ['1', '2']])

// 校验：形状、长度、空块、占位符。
assert.throws(() => normalizeReport(null), /格式不正确/)
assert.throws(() => normalizeReport({ title: 'x'.repeat(LIMITS.title + 1) }), /超过 80 字/)
assert.throws(() => normalizeReport({ sections: [{ title: 's', blocks: [{ type: 'nope' }] }] }), /不支持的内容块类型/)
assert.throws(() => normalizeReport({ sections: [{ title: 's', blocks: [{ type: 'table', header: [], rows: [] }] }] }), /至少需要一列/)
assert.throws(() => checkedReport({ title: '', sections: [] }), /还没有标题/)
assert.throws(() => checkedReport({ title: 't', sections: [] }), /至少需要一个章节/)
assert.throws(() => checkedReport({ title: 't', sections: [{ title: '', blocks: [{ type: 'text', text: 'x' }] }] }), /缺少标题/)
assert.throws(() => checkedReport({ title: 't', sections: [{ title: 's', blocks: [] }] }), /还没有内容/)
assert.throws(() => checkedReport({ title: 't', sections: [{ title: 's', blocks: [{ type: 'text', text: '有内容' }, { type: 'text', text: '' }] }] }), /空的内容块/)
assert.throws(() => checkedReport({ title: 't', sections: [{ title: 's', blocks: [{ type: 'text', text: '待补充' }] }] }), /占位符/)
// 草稿阶段允许空块，导出时才拦。
assert.equal(normalizeReport({ title: 't', sections: [{ title: 's', blocks: [{ type: 'text', text: '' }] }] }).sections.length, 1)

// ---- 渲染 -----------------------------------------------------------------
const html = renderReportHtml(doc, { palette: 'teal' })
assert.match(html, /<!DOCTYPE html>/)
assert.match(html, /class="toc"/)
assert.match(html, /class="hero-brand">端侧相册检索试点方案</)
assert.equal((html.match(/<section class="block"/g) || []).length, 4)
assert.match(html, /<a href="#s0">一、/)
assert.match(html, /<a href="#s3">四、/)
assert.match(html, /class="problem-grid"/)
assert.match(html, /class="compare"/)
assert.match(html, /class="kw-strip"/)
assert.match(html, /class="step decision"/)
assert.match(html, /<table>/)
assert.match(html, /@media print/)
assert.doesNotMatch(html, /https?:\/\//, '讲解稿不得引用外部资源')
assert.match(html, /--accent:#0b6e6e/)
assert.match(renderReportHtml(doc, { palette: 'cinnabar' }), /--accent:#9a3412/)
assert.match(renderReportHtml(doc, { palette: 'unknown' }), /--accent:#0b6e6e/)

// 用户文本一律转义；空块不渲染。
const risky = renderReportHtml({
  title: '<script>x</script>', subtitle: '"引号" & <b>',
  sections: [{ title: '标题 <img src=x>', lead: '', blocks: [{ type: 'text', text: '</p><script>inject()</script>' }, { type: 'text', text: '' }] }],
})
assert.doesNotMatch(risky, /<script>x<\/script>|<img src=x>|<\/p><script>/)
assert.equal((risky.match(/<script>/g) || []).length, 1, '只保留目录高亮脚本')
assert.match(risky, /&lt;script&gt;inject\(\)&lt;\/script&gt;/)
assert.match(risky, /&amp;/)
assert.equal((risky.match(/<p>/g) || []).length, 2, '导语 + 一段正文')

const stats = reportStats(doc)
assert.equal(stats.sections, 4)
assert.equal(stats.blocks, doc.sections.reduce((n, s) => n + s.blocks.length, 0))
assert.ok(stats.chars > 400)

// 目录与正文编号一致；标题自带序号时不重复编号。
const numbering = renderReportHtml({ title: 't', sections: [
  { title: '一、背景', blocks: [{ type: 'text', text: 'x' }] },
  { title: '2. 数据', blocks: [{ type: 'text', text: 'y' }] },
  { title: '流程', blocks: [{ type: 'text', text: 'z' }] },
] })
assert.match(numbering, /<a href="#s0">一、背景<\/a>/)
assert.match(numbering, /<a href="#s1">2\. 数据<\/a>/)
assert.match(numbering, /<a href="#s2">三、流程<\/a>/)
assert.match(numbering, /<h2>一、背景<\/h2>/)
assert.match(numbering, /<h2>三、流程<\/h2>/)

// ---- 原文直出 -------------------------------------------------------------
const post = {
  title: 'TP 构建优化方案',
  body: [
    '把临时组装升级为实体分支承接，缩短冲突排队与构建合入耗时。', '',
    '## 一、背景', '',
    'TP 构建最初用于紧急版本，现在已经是通用手段。', '',
    '### 1.1 使用面扩大', '',
    '- 版本类型变多', '- Patch 数量持续增多', '',
    '## 二、数据', '',
    '| 指标 | 7月 | 8月 |', '|---|---|---|', '| 构建数 | 4121 | 4622 |', '',
    '> 口径：总耗时大于 0 且开始时间可解析。', '',
    '```js', 'const ok = true', '```', '',
    '![流程图](flow.png)',
  ].join('\n'),
}
const fromPost = reportFromMarkdown(post)
assert.equal(fromPost.title, 'TP 构建优化方案')
assert.equal(fromPost.subtitle, '把临时组装升级为实体分支承接，缩短冲突排队与构建合入耗时。')
assert.deepEqual(fromPost.sections.map((s) => s.title), ['一、背景', '二、数据'])
assert.equal(fromPost.sections[0].lead, 'TP 构建最初用于紧急版本，现在已经是通用手段。')
assert.deepEqual(fromPost.sections[0].blocks.map((b) => b.type), ['sub', 'list'])
assert.equal(fromPost.sections[0].blocks[1].ordered, false)
assert.deepEqual(fromPost.sections[1].blocks.map((b) => b.type), ['table', 'callout', 'code', 'callout'])
assert.deepEqual(fromPost.sections[1].blocks[0].rows, [['构建数', '4121', '4622']])
assert.match(renderReportHtml(fromPost), /4121/)
// 没有标题的文章归入「正文」一章。
assert.equal(reportFromMarkdown({ title: '短文', body: '只有一段话。' }).sections[0].title, '正文')
// 一整节只有一句短段落时，这句话必须保留为内容块；不能被“导语提升”掏空后无法导出。
{
  const one = reportFromMarkdown({ title: '单句', body: '## 背景\n\n这是一句很短但唯一的正文。' })
  assert.equal(one.sections[0].lead, '')
  assert.deepEqual(one.sections[0].blocks, [{ type: 'text', text: '这是一句很短但唯一的正文。' }])
  assert.doesNotThrow(() => checkedReport(one))
}

// ---- PPT 转写 -------------------------------------------------------------
const slides = [
  { kind: 'cover', title: '让照片重新被找到', subtitle: '从记忆中的线索开始', items: [], notes: '' },
  { kind: 'compare', title: '哪些工作留在手机上？', subtitle: '先明确数据边界', items: [{ label: '端侧检索', detail: '本地建立索引' }, { label: '云端辅助', detail: '授权后处理' }], notes: '比较边界。' },
  { kind: 'metric', title: '试点结果', subtitle: '仅限样本', items: [{ label: '42%', detail: '首屏命中' }], notes: '' },
]
const bridged = reportFromSlides(slides)
assert.equal(bridged.title, '让照片重新被找到')
assert.deepEqual(bridged.sections.map((s) => s.title), ['哪些工作留在手机上？', '试点结果'])
assert.equal(bridged.sections[0].blocks[0].type, 'compare')
assert.equal(bridged.sections[0].blocks.at(-1).type, 'callout')
assert.equal(bridged.sections[1].blocks[0].type, 'metrics')

// ---- 项目库、路由、导出 ---------------------------------------------------
const dir = await mkdtemp(join(tmpdir(), 'luozhi-report-'))
process.env.LUOZHI_HOME = dir
process.env.LUOZHI_POSTS = join(dir, 'posts')
process.env.LUOZHI_CONFIG = join(dir, 'settings.json')
const originalFetch = globalThis.fetch
globalThis.fetch = async () => { throw new Error('unexpected fetch') }
try {
  const { handleRequest } = await import('../lib/api.js')
  const { saveReport } = await import('../lib/presentation.js')
  const { listReportProjects, readReportProject, saveReportProject, trashReportProject } = await import('../lib/report-projects.js')
  const { generateReport } = await import('../lib/report-writer.js')
  const { resetConfigCache } = await import('../lib/config.js')
  const { createPost } = await import('../lib/store.js')
  const { apply } = await import('../index.js')

  const host = '127.0.0.1:55121'
  const root = `http://${host}/api/luozhi`
  const call = (route, payload, headers = {}, method = payload ? 'POST' : 'GET') => handleRequest(new Request(`${root}${route}`, {
    method, headers: { host, origin: `http://${host}`, 'x-luozhi-request': '1', 'content-type': 'application/json', ...headers },
    body: payload ? JSON.stringify(payload) : undefined,
  }))

  // 项目库：保存、读取、列表、冲突、回收。
  const draft = { name: '端侧相册试点', palette: 'teal', step: 'edit', report: doc }
  const saved = await saveReportProject({ draft })
  assert.equal(saved.revision, 1)
  assert.equal(saved.total, 4)
  assert.ok(saved.chars > 400)
  const read = await readReportProject(saved.projectId)
  assert.deepEqual(read.draft.report, doc)
  assert.equal((await listReportProjects()).length, 1)
  await assert.rejects(saveReportProject({ projectId: saved.projectId, revision: 0, draft: { ...draft, name: '旧版本改动' } }), /别处修改/)
  const bumped = await saveReportProject({ projectId: saved.projectId, revision: 1, draft: { ...draft, name: '改名' } })
  assert.equal(bumped.revision, 2)
  await assert.rejects(saveReportProject({ projectId: saved.projectId, revision: 1, draft: { ...draft, name: '过期版本' } }), /别处修改/)
  await assert.rejects(saveReportProject({ projectId: '00000000-0000-4000-8000-000000000000', revision: 9, draft: { ...draft, name: '不存在' } }), /已移走或不存在/)
  // 预览即导出态：文档不完整时不允许进入预览。
  await assert.rejects(saveReportProject({ draft: { ...draft, step: 'preview', report: { title: 't', sections: [{ title: 's', blocks: [] }] } } }), /还没有内容/)
  await assert.rejects(saveReportProject({ draft: { ...draft, report: { title: 't', sections: [{ title: 's', blocks: [{ type: 'nope' }] }] } } }), /不支持的内容块类型/)

  // 路由：选项、列表、读取、越权拦截。
  const options = await (await call('/report/options')).json()
  assert.deepEqual(options, { ai: false, palettes: Object.keys(PALETTES), blocks: BLOCK_TYPES })
  assert.equal((await call('/report/projects')).status, 200)
  assert.equal((await call(`/report/project?projectId=${saved.projectId}`)).status, 200)
  assert.equal((await call('/report/project?projectId=not-a-uuid')).status, 400)
  for (const route of ['/report/outline', '/report/project', '/report/trash', '/report/export']) {
    assert.equal((await call(route, {}, { origin: 'https://other.invalid' })).status, 403)
    assert.equal((await call(route, {}, { 'x-luozhi-request': '' })).status, 403)
  }

  // 原文直出（不联网）。
  const source = await createPost({ title: post.title, markdown: post.body })
  const local = await (await call('/report/outline', { id: source.id, mode: 'local' })).json()
  assert.equal(local.mode, 'local')
  assert.deepEqual(local.report.sections.map((s) => s.title), ['一、背景', '二、数据'])
  assert.match(local.warning, /原文/)
  assert.equal((await call('/report/outline', { mode: 'local' })).status, 400, '原文直出必须给原文')
  assert.equal((await call('/report/outline', { mode: 'local', material: '   ' })).status, 400)

  // 导出与下载：单文件、离线可打开、浏览器拿不到本机路径。
  const exported = await (await call('/report/export', { report: doc, palette: 'ink' }))
  assert.equal(exported.status, 200)
  const file = await exported.json()
  assert.match(file.id, /\.report\.html$/)
  assert.equal(file.name, '端侧相册检索试点方案.html')
  assert.equal(file.total, 4)
  assert.equal(file.palette, 'ink')
  assert.equal(file.path, undefined, '浏览器导出不得暴露本机路径')
  const stored = await readFile(join(dir, 'presentations', file.id), 'utf8')
  assert.match(stored, /--accent:#2f4858/)
  assert.match(stored, /class="toc"/)
  const download = await call(`/deck/file?id=${encodeURIComponent(file.id)}`)
  assert.equal(download.status, 200)
  assert.match(download.headers.get('content-type'), /text\/html/)
  assert.match(await download.text(), /class="hero-brand"/)
  assert.equal((await call('/report/export', { report: { title: 't', sections: [] } })).status, 400)

  // AI 独立生成：假接口，校验章节数、数字纪律和占位符。
  const aiDoc = {
    title: 'TP 构建优化方案',
    subtitle: '实体分支提前承接',
    sections: [
      { title: '构建数上升，合入耗时反而下降', lead: '两个月对照。', blocks: [
        { type: 'text', text: '8 月构建数 4622，比 7 月的 4121 多，但平均耗时下降。' },
        { type: 'table', header: ['指标', '7月', '8月'], rows: [['构建数', '4121', '4622']] },
      ] },
      { title: '冲突检测不再排队到凌晨', lead: '', blocks: [{ type: 'flow', steps: [{ title: '预合入', text: '分支提前承接', tone: 'gain' }] }] },
      { title: '落地建议', lead: '', blocks: [{ type: 'list', ordered: true, items: ['先在一个项目试点', '两周后复盘'] }] },
    ],
  }
  const requests = []
  const fake = (result) => ({ fetchImpl: async (url, init) => {
    requests.push({ url, ...JSON.parse(init.body) })
    return Response.json({ choices: [{ message: { content: typeof result === 'string' ? result : JSON.stringify(result) } }] })
  } })
  await assert.rejects(generateReport({ prompt: '讲清楚 TP 方案', sections: 3 }, fake(aiDoc)), /配置.*文本模型/)
  await writeFile(process.env.LUOZHI_CONFIG, JSON.stringify({ llm: { provider: 'openai', endpoint: 'https://fake.invalid/v1', model: 'fixture-only', apiKey: 'fixture-only' } }))
  resetConfigCache()
  const ai = await generateReport({ post: { title: post.title, body: post.body }, prompt: '突出数据对比', sections: 3, purpose: '方案汇报' }, fake(aiDoc))
  assert.equal(ai.mode, 'ai')
  assert.equal(ai.report.sections.length, 3)
  assert.equal(ai.report.sections[0].blocks[1].type, 'table')
  assert.equal(requests.length, 1)
  assert.match(requests[0].messages[0].content, /长文档/)
  assert.match(requests[0].messages[0].content, /恰好 3 个章节/)
  assert.doesNotMatch(requests[0].messages[0].content, /30 字/)
  for (const bad of [2, 17, 3.5, '6']) await assert.rejects(generateReport({ prompt: 'x', sections: bad }, fake(aiDoc)), /整数/)
  for (const bad of [{ mode: 'auto' }, { density: 'dense' }, { prompt: {} }]) await assert.rejects(generateReport({ prompt: '讲清楚', sections: 3, ...bad }, fake(aiDoc)), /请选择|文本/)
  await assert.rejects(generateReport({ sections: 3 }, fake(aiDoc)), /主题|原文/)
  await assert.rejects(generateReport({ prompt: '讲清楚', sections: 4 }, fake(aiDoc)), /需要 4 个章节/)
  const missingEvidence = await generateReport({ prompt: '讲清楚', material: '先说明背景，再按步骤推进。', sections: 3 }, fake({ missing: 'evidence' }))
  assert.equal(missingEvidence.report.sections.length, 3, '模型缺少数据时回退为原文逻辑')
  const unsupportedNumber = await generateReport({ prompt: '讲清楚', sections: 3 }, fake({ ...aiDoc, sections: [{ ...aiDoc.sections[0], blocks: [{ type: 'text', text: '耗时下降 37%。' }] }, ...aiDoc.sections.slice(1)] }))
  assert.equal(unsupportedNumber.report.sections.length, 3, '没有原文数字时仍按逻辑生成')
  await assert.rejects(generateReport({ prompt: '讲清楚', sections: 3 }, fake({ ...aiDoc, sections: [{ ...aiDoc.sections[0], blocks: [{ type: 'text', text: '待补充' }] }, ...aiDoc.sections.slice(1)] })), /占位符/)
  await assert.rejects(generateReport({ prompt: '讲清楚', sections: 3 }, fake('not json')), /完整的讲解稿 JSON/)
  const failing = (status, body = 'PRIVATE_UPSTREAM_BODY') => ({ fetchImpl: async () => new Response(body, { status }) })
  await assert.rejects(generateReport({ prompt: '讲清楚', sections: 3 }, failing(404)), error => {
    assert.match(error.message, /当前文本模型不可用/)
    assert.match(error.message, /重新选择/)
    assert.doesNotMatch(error.message, /PRIVATE_UPSTREAM_BODY/, 'provider body must not leak into the error')
    return true
  })
  await assert.rejects(generateReport({ prompt: '讲清楚', sections: 3 }, failing(401)), error => {
    assert.match(error.message, /HTTP 401/)
    assert.match(error.message, /检查/)
    assert.doesNotMatch(error.message, /PRIVATE_UPSTREAM_BODY/)
    return true
  })
  await assert.rejects(generateReport({ prompt: '讲清楚', sections: 3 }, { fetchImpl: async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }) } }), /AI 生成讲解稿超时/)

  // 工具命令。
  let tool
  apply({ tools: { register: (d) => { tool = d; return () => {} } }, effect: (f) => f(), get: () => undefined }, { postsRoot: process.env.LUOZHI_POSTS })
  assert.ok(tool.parameters.properties.action.enum.includes('report'))
  const outlined = await tool.execute({ action: 'report', op: 'outline', id: source.id, sections: 3 })
  assert.ok(outlined.ok && outlined.data.report.sections.length === 2)
  const fromDeck = await tool.execute({ action: 'report', op: 'from-deck', slides })
  assert.equal(fromDeck.data.report.sections.length, 2)
  const savedTool = await tool.execute({ action: 'report', op: 'save', draft })
  assert.ok(savedTool.ok && savedTool.data.revision >= 1)
  const listed = await tool.execute({ action: 'report', op: 'list' })
  assert.match(listed.summary, /端侧相册试点|改名/)
  const exportedTool = await tool.execute({ action: 'report', op: 'export', projectId: savedTool.data.projectId })
  assert.ok(exportedTool.ok && exportedTool.data.path.endsWith('.report.html'))
  const trashed = await tool.execute({ action: 'report', op: 'trash', projectId: savedTool.data.projectId, revision: savedTool.data.revision })
  assert.ok(trashed.ok && trashed.data.trashed)
  await assert.rejects(tool.execute({ action: 'report', op: 'nope' }), /未知的讲解稿操作/)

  console.log('report passed: 文档模型、原文直出、PPT 转写、AI 独立生成、项目库、导出下载与工具命令')
} finally {
  globalThis.fetch = originalFetch
  await rm(dir, { recursive: true, force: true })
}

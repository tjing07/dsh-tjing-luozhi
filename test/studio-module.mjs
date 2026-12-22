// PPT 创作的统一入口：逐页演示与长文档讲解稿都在同一个模块里。
// 写要求页不再有「生成类型」切换器，而是在底部操作区多一个「生成 HTML」按钮：
// 直接生成 PPT 走演示，生成 HTML 用同一条要求进入讲解稿编辑器。
import assert from 'node:assert/strict'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createStudioModule } from '../src/modules/studio.js'
import { createDeckModule } from '../src/modules/deck.js'
import { createReportModule, freshReport } from '../src/modules/report.js'
import { MODULE_IDS, createAppShell } from '../src/app.js'
import { SAMPLE } from '../src/modules/deck-copy.js'
import { SAMPLE_REPORT } from '../src/modules/report-copy.js'

// 独立入口已收回：导航里只有 PPT 创作，没有一个叫「讲解稿」的模块。
assert.ok(!MODULE_IDS.includes('report'), 'no standalone briefing module in the rail')
const { MODULE_META } = createAppShell(React, {})
assert.ok(!Object.hasOwn(MODULE_META, 'report'))
assert.deepEqual(MODULE_IDS, ['home', 'write', 'deck', 'gallery', 'research', 'agents'])

const calls = []
const api = { get: (url) => { calls.push(url); return new Promise(() => {}) }, post: (url) => { calls.push(url); return new Promise(() => {}) } }
const studio = createStudioModule(React, { api })

// 默认写要求：原有演示表单不变，底部操作区只有「生成 HTML」和「直接生成 PPT」。
const slidesHtml = renderToStaticMarkup(React.createElement(studio.StudioModule, { studio: {} }))
assert.doesNotMatch(slidesHtml, /ld-output-opt/, '不再有「生成类型」切换器')
assert.doesNotMatch(slidesHtml, /生成类型/)
assert.match(slidesHtml, /直接生成 PPT/)
assert.match(slidesHtml, />生成 HTML</)
assert.doesNotMatch(slidesHtml, /生成大纲/, '「生成大纲」按钮已移除')
assert.match(slidesHtml, /我的作品/, '演示写要求页显示统一作品区')
assert.doesNotMatch(slidesHtml, /我的讲解稿/, '不再显示单独的讲解稿库入口')
assert.doesNotMatch(slidesHtml, /class="ld-command"[^>]*>[\s\S]*我的作品/, '顶部不再显示我的作品菜单')
assert.equal((slidesHtml.match(/class="ld-design"/g) || []).length, 4, '演示风格仍在')
const submit = slidesHtml.slice(slidesHtml.lastIndexOf('class="ld-submit"'))
const atHtml = submit.indexOf('生成 HTML')
const atPpt = submit.indexOf('直接生成 PPT')
assert.ok(atHtml > 0 && atHtml < atPpt, '按钮顺序：生成 HTML → 直接生成 PPT')

// 直接渲染模块也带同一个按钮。
const deckOnly = renderToStaticMarkup(React.createElement(createDeckModule(React, { api }).DeckModule))
assert.match(deckOnly, />生成 HTML</)
assert.doesNotMatch(deckOnly, /ld-output-opt/)

// 讲解稿自己的写要求（从讲解稿编辑器点「写要求」进入）仍保留，只是没有类型切换器。
const reportBrief = { ...freshReport(), step: 'brief' }
const reportBriefHtml = renderToStaticMarkup(React.createElement(studio.StudioModule, {
  studio: { kind: 'report', stores: { slides: {}, report: { session: { data: reportBrief } } } },
}))
assert.match(reportBriefHtml, /生成讲解稿/)
assert.match(reportBriefHtml, /章节数/)
assert.match(reportBriefHtml, /返回 PPT 演示/, '讲解稿里能回到 PPT 演示')
assert.doesNotMatch(reportBriefHtml, /ld-output-opt/)
assert.doesNotMatch(reportBriefHtml, /生成类型/)
const reportDirect = renderToStaticMarkup(React.createElement(createReportModule(React, { api }).ReportModule, { studio: {} }))
assert.match(reportDirect, /生成讲解稿/)

// 各自的会话队列挂在一处；带内容时直接进入对应的编辑器。
const seededDeck = renderToStaticMarkup(React.createElement(studio.StudioModule, {
  studio: { stores: { slides: { session: { data: { step: 'outline', slides: SAMPLE, design: 'landscape', active: 1, origin: 'ai', prompt: '', material: '' } } }, report: {} } },
}))
assert.match(seededDeck, /aria-label="本页标题"/)
const seededReport = renderToStaticMarkup(React.createElement(studio.StudioModule, {
  studio: { kind: 'report', stores: { slides: {}, report: { session: { data: { ...freshReport(), step: 'edit', report: SAMPLE_REPORT, palette: 'teal' } } } } },
}))
assert.match(seededReport, /aria-label="章节标题"/)
assert.match(seededReport, /返回 PPT 演示/)
// 生成 HTML 返回的已保存项目（pendingProject）直接按原 projectId/revision 打开，不再重复新建一份。
const pendingProject = {
  projectId: '11111111-1111-4111-8111-111111111111', revision: 2,
  draft: { ...freshReport(), step: 'edit', report: SAMPLE_REPORT, palette: 'teal' },
}
const pendingHtml = renderToStaticMarkup(React.createElement(studio.StudioModule, {
  studio: { kind: 'report', stores: { slides: {}, report: { pendingProject } } },
}))
assert.match(pendingHtml, /aria-label="章节标题"/)
assert.match(pendingHtml, /value="端侧相册检索试点方案"/)

// 写作页「做成 PPT」带着 source 回来时，即使上次停在讲解稿，也回到演示写要求。
const fromWrite = renderToStaticMarkup(React.createElement(studio.StudioModule, { studio: { kind: 'report', source: 'post-abc' } }))
assert.match(fromWrite, /直接生成 PPT/)
assert.match(fromWrite, />生成 HTML</)
assert.match(fromWrite, /<option value="post-abc" selected="">/)

assert.deepEqual(calls, [], '渲染写要求页不应发请求')
console.log('studio module passed: PPT 创作底部「生成 HTML」入口、无类型切换器、讲解稿编辑器仍在同一模块')

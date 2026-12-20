/**
 * 调研模块回归：组件树、三 tab 结构、调研/拆解/灵感接线（stub api 记录调用）。
 * 运行：node test/research-module.mjs
 */

import { createResearchModule, readResearchState } from '../src/modules/research.js'
import { createAppShell } from '../src/app.js'

const failures = []
function check(name, condition, detail = '') {
  if (condition) console.log(`  ok   ${name}`)
  else { failures.push(`${name} ${detail}`); console.log(`  FAIL ${name} ${detail}`) }
}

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
    if (path.startsWith('/ideas')) return Promise.resolve({ ideas: [
      { id: 'idea-1', title: '灵感一', stage: 'inbox', createdAt: '2026-12-16T10:00:00Z' },
      { id: 'idea-2', title: '灵感二', stage: 'inbox', createdAt: '2026-12-15T10:00:00Z' },
    ] })
    if (path === '/teardowns') return Promise.resolve({ teardowns: [
      { id: 'td-1', title: '拆解一', hook: { kind: '痛点提问型钩子' }, createdAt: '2026-12-14T10:00:00Z' },
    ] })
    return Promise.resolve({})
  },
  post: (path, body) => {
    calls.push(['POST', path, body])
    if (path === '/assistant') return Promise.resolve({ ok: true, outline: '## 一、背景\n\n## 二、分析' })
    if (path === '/teardowns') return Promise.resolve(body.op === 'analyze'
      ? { ok: true, teardown: { id: 'td-new', title: '新拆解', hook: { kind: '数字冲击型钩子' }, stats: { chars: 3000 }, model: [{}, {}, {}] } }
      : { ok: true, post: { id: 'p1', title: '骨架文稿' } })
    if (path === '/ideas') return Promise.resolve({ ok: true, post: { id: 'p2', title: '灵感文稿' } })
    if (path === '/post') return Promise.resolve({ ok: true, post: { id: 'p3', title: '调研笔记' } })
    return Promise.resolve({ ok: true })
  },
}

const { ResearchModule, ResearchView } = createResearchModule(React, { api })

function collect(node, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((child) => collect(child, out)); return out }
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
  if (node.props?.placeholder) out.push(String(node.props.placeholder))
  return out
}
const noop = () => {}

console.log('component tree — topic tab')
const topicTree = ResearchView({
  tab: 'topic', topic: '端侧量化', platform: 'wechat',
  outline: '## 一、背景\n\n## 二、分析',
  onTab: noop, onTopic: noop, onPlatform: noop, onOutline: noop, onSaveOutline: noop,
})
check('模块可渲染', Boolean(topicTree))
check('根布局', topicTree.props?.className === 'lz-research')
let nodes = collect(topicTree)
let classes = new Set(nodes.map((n) => n.props?.className).filter(Boolean))
check('输入区存在', classes.has('lz-research-input'))
check('结果区存在', classes.has('lz-research-result'))
let text = textOf(topicTree).join(' ')
check('三 tab 渲染', ['主题调研', '爆款拆解', '灵感收件箱'].every((label) => text.includes(label)))
check('大纲结果显示', text.includes('大纲草稿'))
check('存为文稿按钮', text.includes('存为文稿'))
check('平台选择存在', nodes.some((n) => n.props?.['aria-label'] === '目标平台'))

console.log('component tree — viral tab')
const viralTree = ResearchView({
  tab: 'viral', url: 'https://example.com/a',
  teardown: { id: 'td-1', title: '拆解一', hook: { kind: '痛点提问型钩子' }, stats: { chars: 3000 }, model: [{}, {}] },
  teardowns: [{ id: 'td-1', title: '拆解一', hook: { kind: '痛点提问型钩子' }, createdAt: '2026-12-14T10:00:00Z' }],
  onTab: noop, onUrl: noop, onAnalyze: noop, onCreatePost: noop, onTeardown: noop,
})
nodes = collect(viralTree)
text = textOf(viralTree).join(' ')
check('URL 输入存在', nodes.some((n) => n.props?.type === 'url'))
check('拆解结果显示', text.includes('拆解结果') || text.includes('痛点提问型钩子'))
check('建文稿按钮', text.includes('用骨架建文稿'))
check('拆解历史显示', text.includes('拆解历史'))

console.log('component tree — ideas tab')
const ideasTree = ResearchView({
  tab: 'ideas',
  ideas: [{ id: 'i1', title: '灵感一', stage: 'inbox', createdAt: '2026-12-16T10:00:00Z' }],
  onTab: noop, onPromote: noop,
})
text = textOf(ideasTree).join(' ')
check('灵感清单显示', text.includes('灵感一'))
check('升级按钮显示', text.includes('升级为文稿'))

console.log('component tree — video tab')
const videoTree = ResearchView({
  tab: 'video', videoUrl: 'https://youtu.be/dQw4w9WgXcQ',
  video: { platform: 'youtube', title: '视频测试', author: '频道', duration: 65, transcriptKind: 'subtitle', transcriptChars: 10, summary: '## 一句话\n要点' },
  onTab: noop, onVideoUrl: noop, onVideo: noop,
})
const videoNodes = collect(videoTree)
text = textOf(videoTree).join(' ')
check('视频 tab 渲染', text.includes('视频总结'))
check('视频链接输入', videoNodes.some((n) => n.props?.['aria-label'] === '视频链接'))
const videoUrlGo = videoNodes.find((n) => n.props?.['aria-label'] === '总结')
check('视频链接框的总结按钮是圆形箭头', Boolean(videoUrlGo) && (videoUrlGo.children || []).some((c) => c && c.type === 'svg'))
check('视频总结结果显示', text.includes('视频测试'))
check('视频结果不再有存为文稿按钮', !text.includes('存为文稿'))
check('视频来源标注', text.includes('YouTube') && text.includes('1:05'))

const videoQAView = ResearchView({
  tab: 'video', videoUrl: 'https://youtu.be/dQw4w9WgXcQ',
  video: { platform: 'youtube', title: '视频测试', author: '频道', duration: 65, transcriptKind: 'subtitle', transcriptChars: 10, summary: '## 一句话\n要点' },
  videoQuestion: '这个视频讲了什么？',
  videoQA: [{ q: '为什么要用 MCP？', a: '## 回答\n因为 MCP 统一了工具接入。' }],
  onTab: noop, onVideoUrl: noop, onVideo: noop, onVideoQuestion: noop, onAsk: noop,
})
const qaNodes = collect(videoQAView)
text = textOf(videoQAView).join(' ')
check('追问列表显示', text.includes('为什么要用 MCP？') && text.includes('因为 MCP 统一了工具接入'))
check('追问输入存在', qaNodes.some((n) => n.props?.['aria-label'] === '追问'))
const askGo = qaNodes.find((n) => n.props?.className === 'lz-research-askbar-go')
check('追问按钮是箭头（不写追问）', Boolean(askGo) && askGo.props['aria-label'] === '发送追问' && (askGo.children || []).some((c) => c && c.type === 'svg'))
check('追问条是悬浮椭圆条', qaNodes.some((n) => n.props?.className === 'lz-research-askbar'))
check('不再显示 1 个来源', !text.includes('1 个来源'))
check('追问条图标是可点的视频选项菜单', qaNodes.some((n) => n.props?.['aria-label'] === '视频选项'))

const videoPendingView = ResearchView({
  tab: 'video', videoUrl: 'https://youtu.be/dQw4w9WgXcQ',
  video: { platform: 'youtube', title: '视频测试', author: '频道', duration: 65, transcriptKind: 'subtitle', transcriptChars: 10, summary: '## 一句话\n要点' },
  videoQA: [{ q: '在等的问题', pending: true }, { q: '出错的问题', error: '追问失败：超时' }],
  onTab: noop, onVideoUrl: noop, onVideo: noop, onVideoQuestion: noop, onAsk: noop,
})
const pendingNodes = collect(videoPendingView)
text = textOf(videoPendingView).join(' ')
check('追问 pending 立即显示问题和正在思考', text.includes('在等的问题') && text.includes('正在思考'))
check('追问错误内联显示', text.includes('出错的问题') && text.includes('追问失败：超时'))
check('追问是对话气泡样式', pendingNodes.some((n) => n.props?.className === 'lz-research-qa-q') && pendingNodes.some((n) => n.props?.className === 'lz-research-qa-pending'))

console.log('state memory across remount')
const memory = new Map()
const memoryStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) }
memory.set('luozhi.research', JSON.stringify({
  tab: 'video', videoUrl: 'https://youtu.be/dQw4w9WgXcQ',
  video: { platform: 'youtube', title: '记住的视频', author: '频道', duration: 65, transcriptKind: 'subtitle', transcriptChars: 10, summary: '## 总结\n要点' },
}))
const { ResearchModule: Remembering } = createResearchModule(React, { api, storage: memoryStorage })
const remembered = Remembering({})
const rememberedNodes = collect(remembered)
check('回到上次的 tab（视频总结）', rememberedNodes.some((n) => n.props?.['aria-label'] === '视频链接'))
check('输入链接还在', rememberedNodes.some((n) => n.props?.['aria-label'] === '视频链接' && n.props?.value === 'https://youtu.be/dQw4w9WgXcQ'))
check('上次的视频结果还在', textOf(remembered).join(' ').includes('记住的视频'))
memory.set('luozhi.research', '{oops')
check('坏状态不炸', readResearchState(memoryStorage) === null)

console.log('a11y')
check('tablist 语义', collect(topicTree).some((n) => n.props?.role === 'tablist'))
check('tab aria-selected', collect(topicTree).some((n) => n.props?.role === 'tab' && 'aria-selected' in n.props))
check('状态栏 status 角色', classes.has('lz-research-status'))
check('主题输入有 aria-label', collect(topicTree).some((n) => n.props?.['aria-label'] === '调研主题'))

console.log('css tokens')
const css = topicTree.children.find((child) => child?.type === 'style')?.children?.[0] ?? ''
check('样式随树注入', css.includes('lz-research'))
check('样式只用语义 token', css.includes('var(--lz-bg)') && css.includes('var(--lz-accent)'))
check('样式无硬编码颜色', !/background:\s*#[0-9a-fA-F]/.test(css) && !/color:\s*#[0-9a-fA-F]/.test(css))
check('无障碍兜底', css.includes('prefers-reduced-transparency') && css.includes('prefers-reduced-motion'))

console.log('module initial render')
const initial = ResearchModule({})
text = textOf(initial).join(' ')
check('默认主题调研 tab', text.includes('主题调研'))

console.log('app shell integration')
const shell = createAppShell(React, { research: () => topicTree }, { initialModule: 'research' })
const shellNodes = collect(shell.AppShell({}))
check('骨架挂载调研模块', shellNodes.some((n) => n.props?.className === 'lz-research'))

console.log(failures.length ? `\n${failures.length} FAILED` : '\nall research-module checks passed')
process.exit(failures.length ? 1 : 0)

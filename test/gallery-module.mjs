/**
 * 图库模块回归：组件树、风格选择、生成/插入接线（stub api 记录调用）。
 * 运行：node test/gallery-module.mjs
 */

import { createGalleryModule, STYLE_SWATCHES } from '../src/modules/gallery.js'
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
const fakePlan = {
  style: 'editorial',
  title: '量化综述',
  styles: {
    editorial: { label: '编辑插画', desc: '克制的编辑插画' },
    'minimal-flat': { label: '极简矢量', desc: '现代极简扁平' },
    'warm-film': { label: '胶片人文', desc: '35毫米人文胶片' },
    'tech-diagram': { label: '科技等轴', desc: '等轴测立体视觉' },
  },
  slots: [
    { id: 'cover', role: 'cover', ratio: '3:2', anchorHeading: '', prompt: 'P1', caption: '文章封面' },
    { id: 'inline-1', role: 'inline', ratio: '16:9', anchorHeading: '一节', prompt: 'P2', caption: '小节配图' },
  ],
}
const api = {
  get: (path) => {
    calls.push(['GET', path])
    if (path === '/posts') return Promise.resolve({ posts: [{ id: 'note-1', title: '量化综述', status: 'draft', chars: 10, updated: 'x' }] })
    if (path.startsWith('/images/plan')) return Promise.resolve(fakePlan)
    return Promise.resolve({})
  },
  post: (path, body) => {
    calls.push(['POST', path, body])
    if (path === '/images/generate') return Promise.resolve({ ok: true, name: 'cover-editorial-x.png', path: '/a/cover.png' })
    if (path === '/images/insert') return Promise.resolve({ ok: true, body: 'new', placed: 'top', anchorHeading: '', chars: 10 })
    return Promise.resolve({ ok: true })
  },
}

const { GalleryModule, GalleryView } = createGalleryModule(React, { api })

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
  return out
}

console.log('component tree')
const tree = GalleryView({
  plan: fakePlan, postId: 'note-1', styleId: 'editorial',
  onStyle: () => {}, onGenerate: () => {}, onInsert: () => {},
  generated: { cover: { name: 'cover-editorial-x.png', path: '/a/cover.png' } },
})
check('模块可渲染', Boolean(tree))
check('两栏布局', tree.props?.className === 'lz-gallery')
const nodes = collect(tree)
const classes = new Set(nodes.map((n) => n.props?.className).filter(Boolean))
check('风格侧栏存在', classes.has('lz-gallery-side'))
check('图位网格存在', classes.has('lz-gallery-slots'))
check('状态栏存在', classes.has('lz-gallery-status'))

const text = textOf(tree).join(' ')
check('四画风渲染', ['编辑插画', '极简矢量', '胶片人文', '科技等轴'].every((label) => text.includes(label)))
check('封面与插图角色', text.includes('封面') && text.includes('插图'))
check('已生成显示插入按钮', text.includes('插入正文'))
check('未生成显示生成按钮', text.includes('生成'))
check('锚点小节显示', text.includes('「一节」'))

console.log('a11y')
check('风格按钮 aria-pressed', nodes.some((n) => n.props?.className === 'lz-gallery-style' && 'aria-pressed' in n.props))
check('图位清单 list 语义', nodes.some((n) => n.props?.role === 'list'))
check('状态栏 status 角色', nodes.some((n) => n.props?.role === 'status'))
check('风格色块 aria-hidden', nodes.every((n) => n.props?.className !== 'sw' || n.props['aria-hidden'] === true))

console.log('generated image reference')
const img = nodes.find((n) => n.type === 'img')
check('生成图走附件接口', (img?.props?.src ?? '').includes('/api/luozhi/asset?id=note-1'))
check('图片有 alt', Boolean(img?.props?.alt))

console.log('css tokens')
const css = tree.children.find((child) => child?.type === 'style')?.children?.[0] ?? ''
check('样式随树注入', css.includes('lz-gallery'))
check('样式只用语义 token', css.includes('var(--lz-bg)') && css.includes('var(--lz-accent)'))
check('样式无硬编码颜色', !/background:\s*#[0-9a-fA-F]/.test(css) && !/color:\s*#[0-9a-fA-F]/.test(css))
check('无障碍媒体查询兜底', css.includes('prefers-reduced-transparency') && css.includes('prefers-reduced-motion'))
check('响应式断点', css.includes('max-width: 900px'))

console.log('app shell integration')
const shell = createAppShell(React, { gallery: () => tree }, { initialModule: 'gallery' })
const shellNodes = collect(shell.AppShell({}))
check('骨架挂载图库模块', shellNodes.some((n) => n.props?.className === 'lz-gallery'))

console.log('module states')
const loadingTree = GalleryModule({})
const loadingText = textOf(loadingTree).join(' ')
check('无数据时显示规划中', loadingText.includes('正在规划图位') || loadingText.includes('先写一篇文章'))

console.log('style swatches')
check('四风格色卡', Object.keys(STYLE_SWATCHES).length === 4 && Object.values(STYLE_SWATCHES).every((v) => v.includes('gradient')))

console.log(failures.length ? `\n${failures.length} FAILED` : '\nall gallery-module checks passed')
process.exit(failures.length ? 1 : 0)

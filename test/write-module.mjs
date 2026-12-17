/**
 * 写作模块回归：组件树结构、列表/检查器接线、模块注册协议。
 * 桩 React（与 panels.mjs 同款），不依赖浏览器。
 * 运行：node test/write-module.mjs
 */

import assert from 'node:assert/strict'
import { createWriteModule } from '../src/modules/write.js'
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

const calls = { get: [], post: [] }
const api = {
  get: (path) => { calls.get.push(path); return Promise.resolve({ posts: [{ id: 'note-1', title: '量化综述', status: 'draft', chars: 100, updated: '2026-12-17' }] }) },
  post: (path, body) => { calls.post.push([path, body]); return Promise.resolve({ ok: true, post: { id: 'note-1', title: body.title, body: body.body } }) },
}
const storage = new Map()
const storageShim = {
  getItem: (k) => storage.get(k),
  setItem: (k, v) => storage.set(k, v),
  removeItem: (k) => storage.delete(k),
  key: (i) => [...storage.keys()][i],
  get length() { return storage.size },
}

const { WriteModule, blankNote, readDrafts } = createWriteModule(React, { api, storage: storageShim })

console.log('module shape')
check('WriteModule 是组件', typeof WriteModule === 'function')
check('blankNote 生成 draft id', blankNote().id.startsWith('draft-'))
check('readDrafts 空 storage 返回空对象', Object.keys(readDrafts(storageShim)).length === 0)

console.log('component tree')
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
  if (node.props?.title) out.push(String(node.props.title))
  if (node.props?.['aria-label']) out.push(String(node.props['aria-label']))
  return out
}

const tree = WriteModule({})
check('模块可渲染', Boolean(tree))
check('三栏布局（list/main/insp）', tree.props?.className === 'lz-write')
const nodes = collect(tree)
const classes = new Set(nodes.map((node) => node.props?.className).filter(Boolean))
check('文稿列表存在', classes.has('lz-write-list'))
check('检查器存在', classes.has('lz-write-insp'))
check('工具栏存在', classes.has('lz-write-bar'))
check('状态栏存在', classes.has('lz-write-status'))

const text = textOf(tree).join(' ')
check('列表头有计数', text.includes('文稿'))
check('AI 工具四项', ['标题工坊', '去 AI 味润色', '续写本节', '合规体检'].every((label) => text.includes(label)))
check('图位规划占位', text.includes('图位规划'))
check('新建按钮带无障碍标签', nodes.some((node) => node.props?.['aria-label'] === '新建文稿'))
check('搜索框有 role', nodes.some((node) => node.props?.role === 'search'))
check('状态栏是 status 角色', nodes.some((node) => node.props?.role === 'status'))

console.log('css tokens')
const css = tree.children.find((child) => child?.type === 'style')?.children?.[0] ?? ''
check('样式随树注入', css.includes('lz-write'))
check('样式只用语义 token', css.includes('var(--lz-bg)') && css.includes('var(--lz-accent)'))
check('样式无硬编码颜色', !/background:\s*#[0-9a-fA-F]/.test(css) && !/color:\s*#[0-9a-fA-F]/.test(css))
check('无障碍媒体查询兜底', css.includes('prefers-reduced-transparency'))
check('响应式断点', css.includes('max-width: 1100px') && css.includes('max-width: 760px'))

console.log('app shell integration')
const modules = { write: WriteModule }
const shell = createAppShell(React, modules, { storage: storageShim, initialModule: 'write' })
const shellTree = shell.AppShell({})
const shellNodes = collect(shellTree)
check('骨架挂载写作模块', shellNodes.some((node) => node.props?.className === 'lz-write'))

console.log(failures.length ? `\n${failures.length} FAILED` : '\nall write-module checks passed')
process.exit(failures.length ? 1 : 0)

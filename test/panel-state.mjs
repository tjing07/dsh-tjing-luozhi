/**
 * 面板状态测试：用会真正更新状态的迷你 React（hooks 有独立 cell、setState 触发重渲染、
 * useEffect 按依赖执行）把真实 LuozhiPanel 挂起来，模拟「点列表、打字、刷新页面」。
 *
 * test/write-module.mjs 只证明组件能渲染；这一层证明「切走再回来还停在同一篇笔记」。
 * 编辑器换成不碰 DOM 的桩，其余代码都是 src/client.js 的原文。
 * 运行：node test/panel-state.mjs
 */

import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const failures = []
function check(name, condition, detail = '') {
  if (condition) console.log(`  ok   ${name}`)
  else {
    failures.push(name)
    console.log(`  FAIL ${name} ${detail}`)
  }
}

/* ------------------------------------------------------------------ *
 * 把真实 client.js 打成可直接 import 的模块（只替换 CodeMirror 编辑器）
 * ------------------------------------------------------------------ */
const EDITOR_STUB = `
export function createMarkdownEditor() {
  return { focus() {}, destroy() {}, contentDOM: { addEventListener() {}, removeEventListener() {} } }
}
export function syncMarkdown() { return true }
`

const bundled = await build({
  // LZ_CLIENT_ENTRY 只为验证「这个测试能抓住旧 bug」时替换入口用，日常跑真实源码。
  entryPoints: [process.env.LZ_CLIENT_ENTRY ?? fileURLToPath(new URL('../src/client.js', import.meta.url))],
  bundle: true, write: false, format: 'esm', platform: 'browser', target: ['chrome120'], minify: false,
  plugins: [{
    name: 'stub-live-editor',
    setup(b) {
      b.onResolve({ filter: /live-editor\.js$/ }, () => ({ path: 'editor-stub', namespace: 'editor-stub' }))
      b.onLoad({ filter: /.*/, namespace: 'editor-stub' }, () => ({ contents: EDITOR_STUB, loader: 'js' }))
    },
  }],
})

let spec = null
globalThis.window = { __ModuleLoader__: { load(next) { spec = next } }, localStorage: null }
globalThis.document = { addEventListener() {}, removeEventListener() {} }
globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0)
globalThis.cancelAnimationFrame = () => {}
await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text, 'utf8').toString('base64')}`)
assert.equal(spec?.id, 'dsh-tjing-luozhi', 'client module registered')

/* ------------------------------------------------------------------ *
 * 迷你 React：hooks 按「组件 + 调用序号」存 cell，setState 同步重渲染
 * ------------------------------------------------------------------ */
function createRuntime() {
  const cells = new Map()      // 组件路径 -> hooks 数组
  const committed = new Map()  // 组件路径#序号 -> { deps, cleanup }
  const React = {}
  let currentPath = 'root'
  let currentHooks = []
  let cursor = 0
  let queue = []
  let counts = new Map()
  let rendering = false
  let dirty = false
  let rootType = null
  let tree = null
  let dead = false

  const sameDeps = (a, b) => Array.isArray(a) && Array.isArray(b)
    && a.length === b.length && a.every((value, index) => Object.is(value, b[index]))

  function schedule() {
    if (!dead) render()
  }

  // children 合并进 props.children（类组件 ModuleBoundary 的 render 从 this.props.children 取）。
  React.Component = class Component { constructor(props) { this.props = props; this.state = {} } }
  React.createElement = (type, props, ...children) => {
    const flat = children.flat(Infinity)
    return { type, props: { ...props, ...(flat.length ? { children: flat } : {}) }, children: flat }
  }

  React.useState = (initial) => {
    const index = cursor++
    if (!currentHooks[index]) currentHooks[index] = { value: typeof initial === 'function' ? initial() : initial }
    const cell = currentHooks[index]
    const setState = (next) => {
      const value = typeof next === 'function' ? next(cell.value) : next
      if (Object.is(value, cell.value)) return
      cell.value = value
      schedule()
    }
    return [cell.value, setState]
  }

  React.useEffect = (create, deps) => {
    const index = cursor++
    queue.push({ owner: currentPath, index, create, deps })
  }

  React.useCallback = (fn, deps) => {
    const index = cursor++
    const cell = currentHooks[index]
    if (!cell) { currentHooks[index] = { fn, deps }; return fn }
    if (deps === undefined || !sameDeps(cell.deps, deps)) { cell.fn = fn; cell.deps = deps }
    return cell.fn
  }

  React.useRef = (initial) => {
    const index = cursor++
    if (!currentHooks[index]) currentHooks[index] = { current: initial }
    return currentHooks[index]
  }

  function hostStub(tag, props) {
    return {
      tag, props, open: false, contains: () => false, closest: () => null,
      focus() {}, firstElementChild: { focus() {} },
      addEventListener() {}, removeEventListener() {},
    }
  }

  function renderComponent(type, props, path) {
    const saved = { path: currentPath, hooks: currentHooks, cursor }
    currentPath = path
    currentHooks = cells.get(path) ?? []
    cells.set(path, currentHooks)
    cursor = 0
    try { return type(props) } finally {
      currentPath = saved.path
      currentHooks = saved.hooks
      cursor = saved.cursor
    }
  }

  function renderNode(node, parentPath) {
    if (node === null || node === undefined || node === true || node === false) return null
    if (typeof node === 'string' || typeof node === 'number') return node
    if (Array.isArray(node)) return node.map((child) => renderNode(child, parentPath))
    if (typeof node.type === 'function') {
      // 类组件（ModuleBoundary）：实例化后 render 其 children。
      if (node.type.prototype && typeof node.type.prototype.render === 'function') {
        const instance = new node.type(node.props ?? {})
        return renderNode(instance.render(), parentPath)
      }
      const name = node.type.name || 'component'
      const key = `${parentPath}|${name}`
      const seen = counts.get(key) ?? 0
      counts.set(key, seen + 1)
      return renderNode(renderComponent(node.type, node.props ?? {}, `${key}#${seen}`), parentPath)
    }
    const props = node.props ?? {}
    if (props.ref && typeof props.ref === 'object') props.ref.current = hostStub(node.type, props)
    return { type: node.type, props, children: (node.children ?? []).map((child) => renderNode(child, parentPath)) }
  }

  function commit() {
    const pending = queue
    queue = []
    for (const effect of pending) {
      const key = `${effect.owner}#${effect.index}`
      const previous = committed.get(key)
      if (previous && effect.deps !== undefined && sameDeps(previous.deps, effect.deps)) continue
      if (previous?.cleanup) previous.cleanup()
      const cleanup = effect.create()
      committed.set(key, { deps: effect.deps, cleanup: typeof cleanup === 'function' ? cleanup : null })
    }
  }

  function render() {
    if (dead) return
    if (rendering) { dirty = true; return }
    rendering = true
    try {
      do {
        dirty = false
        queue = []
        counts = new Map()
        tree = renderNode({ type: rootType, props: {}, children: [] }, 'root')
        commit()
      } while (dirty)
    } finally {
      rendering = false
    }
  }

  return {
    React,
    mount(type) { rootType = type; render() },
    unmount() {
      dead = true
      for (const entry of committed.values()) if (entry.cleanup) entry.cleanup()
      committed.clear()
      cells.clear()
    },
    get tree() { return tree },
  }
}

/* ------------------------------------------------------------------ *
 * 假环境：内存 localStorage + 只回答落纸接口的 fetch
 * ------------------------------------------------------------------ */
class MemoryStorage {
  constructor(entries = {}) { this.map = new Map(Object.entries(entries)) }
  get length() { return this.map.size }
  key(index) { return [...this.map.keys()][index] ?? null }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null }
  setItem(key, value) { this.map.set(key, String(value)) }
  removeItem(key) { this.map.delete(key) }
}

const BROKEN_STORAGE = {
  get length() { throw new Error('storage blocked') },
  key() { throw new Error('storage blocked') },
  getItem() { throw new Error('storage blocked') },
  setItem() { throw new Error('storage blocked') },
  removeItem() { throw new Error('storage blocked') },
}

function createApi({ posts = [], bodies = {}, onSave } = {}) {
  const calls = []
  const list = [...posts]
  const fetcher = async (path, options = {}) => {
    const method = options.method || 'GET'
    calls.push({ method, path, body: options.body })
    const url = new URL(path, 'http://127.0.0.1')
    const route = url.pathname.replace(/^\/api\/luozhi/, '')
    const respond = (payload, status = 200) => ({ ok: status < 400, status, json: async () => payload })
    if (route === '/posts') return respond({ posts: list })
    if (route === '/settings') return respond({ settings: { postsRoot: '/tmp/posts' } })
    if (route === '/post' && method === 'GET') {
      const id = url.searchParams.get('id')
      return bodies[id] ? respond({ post: bodies[id] }) : respond({ error: `找不到 ${id}` }, 404)
    }
    if (route === '/post' && method === 'POST') {
      const input = JSON.parse(options.body)
      const saved = onSave ? onSave(input) : input
      bodies[saved.id] = saved
      if (!list.some((post) => post.id === saved.id)) list.push(saved)
      return respond({ post: saved })
    }
    return respond({ error: `unexpected ${method} ${route}` }, 500)
  }
  return { fetcher, calls, list }
}

const flush = async (rounds = 3) => {
  for (let i = 0; i < rounds; i++) await new Promise((resolve) => setTimeout(resolve, 0))
}

function createMount({ storage, fetcher }) {
  globalThis.window.localStorage = storage
  globalThis.fetch = fetcher
  const runtime = createRuntime()
const module = spec.factory((name) => {
  if (name === 'react') return runtime.React
  throw new Error(`unexpected require(${JSON.stringify(name)})`)
})
// v2 默认模块是 home；面板状态测试聚焦写作模块，挂载后切换过去。
let Panel = null
module.apply({
    slots: {
      inject: (name, run) => run(),
      register: (options, component) => {
        if (options.name === 'main' && options.key === 'luozhi') Panel = component
        return () => {}
      },
    },
    locale: { register: () => () => {}, bind: () => (key) => key },
    effect: (fn) => { const cleanup = fn(); return typeof cleanup === 'function' ? cleanup : () => {} },
  })
  assert.equal(typeof Panel, 'function', 'main panel registered')
  runtime.mount(Panel)
  // v2 默认模块是 home；面板状态测试聚焦写作模块，挂载后点「写作」切过去。
  nodes(runtime.tree).find((node) => node.type === 'button' && node.props?.['aria-label'] === '写作')?.props?.onClick?.()
  return { runtime, Panel }
}

/* ------------------------------------------------------------------ *
 * 查询辅助：树已经展开，直接按 class 找节点
 * ------------------------------------------------------------------ */
function nodes(node, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((child) => nodes(child, out)); return out }
  if (node.type) out.push(node)
  nodes(node.children, out)
  return out
}

const find = (runtime, predicate) => nodes(runtime.tree).find(predicate)
const byClass = (runtime, className) => nodes(runtime.tree).filter((node) => node.props?.className === className)
const titleOf = (runtime) => byClass(runtime, 'lz-write-title')[0]?.props?.value
const rowsOf = (runtime) => byClass(runtime, 'lz-write-item')
const activeRow = (runtime) => rowsOf(runtime).find((row) => row.props?.['data-active'] === 'true')?.props?.key
const textOf = (node, out = []) => {
  if (node === null || node === undefined || node === true || node === false) return out
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
  if (Array.isArray(node)) { node.forEach((child) => textOf(child, out)); return out }
  if (typeof node === 'object') {
    (node.children ?? []).forEach((child) => textOf(child, out))
    if (node.props?.children) textOf(node.props.children, out)
  }
  return out
}
const noticeOf = (runtime) => nodes(runtime.tree)
  .filter((node) => node.props?.role === 'status')
  .map((node) => textOf(node).join(''))
  .join(' ')
const clickButton = (runtime, title) => {
  const button = find(runtime, (node) => node.type === 'button' && node.props?.title === title)
  assert.ok(button, `button ${title} exists`)
  button.props.onClick()
}
const clickRow = (runtime, id) => {
  const row = rowsOf(runtime).find((node) => node.props?.key === id)
  assert.ok(row, `row ${id} exists`)
  row.props.onClick()
}

const note = (id, title, body = '正文') => ({ id, title, body, status: 'draft', tags: [] })

/* ------------------------------------------------------------------ *
 * 1. 首屏：上次打开的是本机草稿
 * ------------------------------------------------------------------ */
console.log('首屏恢复：本机草稿')
{
  const storage = new MemoryStorage({
    'luozhi:last-active': 'draft-keep',
    'luozhi:draft:draft-keep': JSON.stringify({ id: 'draft-keep', title: '没发出去的草稿', body: '草稿正文', tags: [] }),
  })
  const api = createApi()
  const mount = createMount({ storage, fetcher: api.fetcher })
  await flush()
  check('标题来自上次打开的草稿', titleOf(mount.runtime) === '没发出去的草稿', String(titleOf(mount.runtime)))
  check('草稿不需要再向 Host 取正文', api.calls.every((call) => !call.path.includes('/post?id=')))
  check('没有落到空白新笔记', Boolean(titleOf(mount.runtime)))
  mount.runtime.unmount()
}

/* ------------------------------------------------------------------ *
 * 2. 首屏：上次打开的是内容库笔记（用户报的「回来变成新笔记」）
 * ------------------------------------------------------------------ */
console.log('首屏恢复：内容库笔记')
{
  const storage = new MemoryStorage({ 'luozhi:last-active': 'note-2' })
  const api = createApi({
    posts: [note('note-2', '第二篇')],
    bodies: { 'note-2': note('note-2', '第二篇', '第二篇的正文') },
  })
  const mount = createMount({ storage, fetcher: api.fetcher })
  await flush()
  check('向 Host 取回了上次那篇', api.calls.some((call) => call.path.includes('/post?id=note-2')))
  check('标题是上次那篇而不是空白', titleOf(mount.runtime) === '第二篇', String(titleOf(mount.runtime)))
  check('列表里该行是选中态', activeRow(mount.runtime) === 'note-2', String(activeRow(mount.runtime)))
  check('字数是正文长度', byClass(mount.runtime, 'lz-write-bar')[0] ? textOf(byClass(mount.runtime, 'lz-write-bar')[0]).join('').includes('6 字') : false, 'bar 字数')
  mount.runtime.unmount()
}

/* ------------------------------------------------------------------ *
 * 3. 切篇：点列表要记住点了哪篇，刷新后还在那篇
 * ------------------------------------------------------------------ */
console.log('切篇与刷新')
{
  const storage = new MemoryStorage()
  const api = createApi({
    posts: [note('note-a', 'A 篇'), note('note-b', 'B 篇')],
    bodies: { 'note-a': note('note-a', 'A 篇', 'A 正文'), 'note-b': note('note-b', 'B 篇', 'B 正文') },
  })
  const mount = createMount({ storage, fetcher: api.fetcher })
  await flush()
  check('首次打开是空白新笔记', titleOf(mount.runtime) === '', String(titleOf(mount.runtime)))
  check('空白新笔记不写「上次打开」', storage.getItem('luozhi:last-active') === null, String(storage.getItem('luozhi:last-active')))

  clickRow(mount.runtime, 'note-b')
  await flush()
  check('切到 B 篇', titleOf(mount.runtime) === 'B 篇', String(titleOf(mount.runtime)))
  check('记住点的是 B 篇', storage.getItem('luozhi:last-active') === 'note-b', String(storage.getItem('luozhi:last-active')))
  check('高亮跟着走', activeRow(mount.runtime) === 'note-b', String(activeRow(mount.runtime)))
  check('v2 列表常驻可见', byClass(mount.runtime, 'lz-write-list').length === 1)
  mount.runtime.unmount()

  const reopened = createMount({ storage, fetcher: api.fetcher })
  await flush()
  check('刷新后仍是 B 篇', titleOf(reopened.runtime) === 'B 篇', String(titleOf(reopened.runtime)))
  reopened.runtime.unmount()
}

/* ------------------------------------------------------------------ *
 * 4. 新建：空白笔记不顶掉「上次打开」
 * ------------------------------------------------------------------ */
console.log('新建笔记')
{
  const storage = new MemoryStorage({ 'luozhi:last-active': 'note-2' })
  const api = createApi({ posts: [note('note-2', '第二篇')], bodies: { 'note-2': note('note-2', '第二篇', '正文') } })
  const mount = createMount({ storage, fetcher: api.fetcher })
  await flush()
  clickButton(mount.runtime, '新建')
  await flush()
  check('编辑器清空', titleOf(mount.runtime) === '', String(titleOf(mount.runtime)))
  check('空白笔记没有顶掉记忆', storage.getItem('luozhi:last-active') === 'note-2', String(storage.getItem('luozhi:last-active')))
  mount.runtime.unmount()

  const reopened = createMount({ storage, fetcher: api.fetcher })
  await flush()
  check('再回来仍是有内容的那篇', titleOf(reopened.runtime) === '第二篇', String(titleOf(reopened.runtime)))
  reopened.runtime.unmount()
}

/* ------------------------------------------------------------------ *
 * 5. 打字自动保存：草稿 id 换成内容库 id，记忆跟着换
 * ------------------------------------------------------------------ */
console.log('打字自动保存')
{
  const storage = new MemoryStorage()
  const api = createApi({
    onSave: (input) => ({ ...input, id: input.id || 'note-new', title: input.title, body: input.body }),
  })
  const mount = createMount({ storage, fetcher: api.fetcher })
  await flush()
  const titleInput = byClass(mount.runtime, 'lz-write-title')[0]
  assert.ok(titleInput, 'title input rendered')
  titleInput.props.onChange({ target: { value: '刚写的一篇' } })
  await flush()
  const draftKeys = [...storage.map.keys()].filter((key) => key.startsWith('luozhi:draft:'))
  check('打字先落在本机草稿', draftKeys.length === 1 && draftKeys[0].startsWith('luozhi:draft:draft-'), draftKeys.join(','))
  check('打字也记住这一篇', storage.getItem('luozhi:last-active') === draftKeys[0].slice('luozhi:draft:'.length),
    String(storage.getItem('luozhi:last-active')))

  await new Promise((resolve) => setTimeout(resolve, 900))
  await flush()
  check('停下后写回内容库', api.calls.some((call) => call.method === 'POST' && call.path.endsWith('/post')))
  check('记忆换成内容库 id', storage.getItem('luozhi:last-active') === 'note-new', String(storage.getItem('luozhi:last-active')))
  check('草稿键也换成内容库 id', [...storage.map.keys()].includes('luozhi:draft:note-new'), [...storage.map.keys()].join(','))
  mount.runtime.unmount()

  const reopened = createMount({ storage, fetcher: api.fetcher })
  await flush()
  check('刷新后标题还在', titleOf(reopened.runtime) === '刚写的一篇', String(titleOf(reopened.runtime)))
  reopened.runtime.unmount()
}

/* ------------------------------------------------------------------ *
 * 6. 上次那篇已经被删：安静回到空白页并清掉记忆
 * ------------------------------------------------------------------ */
console.log('上次那篇已不存在')
{
  const storage = new MemoryStorage({ 'luozhi:last-active': 'note-gone' })
  const api = createApi({ posts: [] })
  const mount = createMount({ storage, fetcher: api.fetcher })
  await flush()
  check('不弹错误横幅', byClass(mount.runtime, 'lz-write-empty').length === 0)
  check('编辑器空白而不是崩', titleOf(mount.runtime) === '', String(titleOf(mount.runtime)))
  check('清掉了失效的记忆', storage.getItem('luozhi:last-active') !== 'note-gone', String(storage.getItem('luozhi:last-active')))
  mount.runtime.unmount()
}

/* ------------------------------------------------------------------ *
 * 7. 浏览器存储不可用：面板照常可用，只是不记忆
 * ------------------------------------------------------------------ */
console.log('浏览器存储不可用')
{
  const api = createApi({ posts: [note('note-a', 'A 篇')], bodies: { 'note-a': note('note-a', 'A 篇', 'A 正文') } })
  const mount = createMount({ storage: BROKEN_STORAGE, fetcher: api.fetcher })
  await flush()
  check('面板仍然渲染出来', Boolean(byClass(mount.runtime, 'lz-write-title')[0]))
  clickRow(mount.runtime, 'note-a')
  await flush()
  check('仍然能打开笔记', titleOf(mount.runtime) === 'A 篇', String(titleOf(mount.runtime)))
  const titleInput = byClass(mount.runtime, 'lz-write-title')[0]
  titleInput.props.onChange({ target: { value: 'A 篇改过' } })
  await flush()
  check('仍然能编辑', titleOf(mount.runtime) === 'A 篇改过', String(titleOf(mount.runtime)))
  check('给出存储不可用提示', noticeOf(mount.runtime).includes('浏览器存储不可用'), noticeOf(mount.runtime))
  mount.runtime.unmount()
}

console.log('')
if (failures.length > 0) {
  console.log(`${failures.length} FAILURE(S): ${failures.join(', ')}`)
  process.exit(1)
}
console.log('panel state passed: 打开/切篇/新建/自动保存/刷新恢复（真实状态机，非浏览器视觉）')

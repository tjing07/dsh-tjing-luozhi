/**
 * Client-half contract test (v2): evaluates client.js the way the browser
 * module loader does, then drives `apply()` against a fake slot registry.
 * v2 面板是五模块工作台：断言骨架结构、模块挂载与皮肤注入协议。
 * Run with `node test/client.mjs`.
 */

const failures = []
function check(name, condition, detail = '') {
  if (condition) console.log(`  ok   ${name}`)
  else {
    failures.push(name)
    console.log(`  FAIL ${name} ${detail}`)
  }
}

// Minimal React surface the module uses.
// children 合并进 props.children（类组件 render 从 this.props.children 取）。
const React = {
  Component: class Component { constructor(props) { this.props = props; this.state = {} } },
  createElement: (type, props, ...children) => {
    const flat = children.flat()
    return { type, props: { ...props, ...(flat.length ? { children: flat } : {}) }, children: flat }
  },
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useRef: (initial) => ({ current: initial }),
}

const storageShim = new Map()
const localStorageShim = {
  getItem: (k) => storageShim.get(k),
  setItem: (k, v) => storageShim.set(k, v),
  removeItem: (k) => storageShim.delete(k),
  key: (i) => [...storageShim.keys()][i],
  get length() { return storageShim.size },
}

let captured = null
globalThis.window = {
  __ModuleLoader__: {
    load(spec) { captured = spec },
  },
  localStorage: localStorageShim,
  matchMedia: (query) => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
}

await import('../client.js')

console.log('module shape')
check('loader received a spec', captured !== null)
check('id equals package name', captured?.id === 'dsh-tjing-luozhi', String(captured?.id))
check('factory is a function', typeof captured?.factory === 'function')

const module = captured.factory((name) => {
  if (name === 'react') return React
  throw new Error(`unexpected require(${JSON.stringify(name)})`)
})

console.log('exports')
check('returns inject', Array.isArray(module.inject))
check('declares slots', module.inject.includes('slots'))
check('declares locale', module.inject.includes('locale'))
check('apply is a function', typeof module.apply === 'function')

console.log('registration')
const registered = []
const effects = []
let boundNamespace = null
const ctx = {
  slots: {
    inject(name, run) { run() },
    register(options, component) {
      registered.push({ options, component })
      return () => {}
    },
  },
  locale: {
    register(namespace, dictionaries) {
      boundNamespace = namespace
      if (!dictionaries.zh || !dictionaries.en) throw new Error('missing dictionary')
      return () => {}
    },
    bind() { return (key) => key },
  },
  effect(fn, label) {
    effects.push(label)
    return fn()
  },
}

module.apply(ctx)

check('仅注册落纸的一个侧栏入口和一个主面板', registered.length === 2, String(registered.length))
const panelEntry = registered.find((row) => row.options.name === 'sidebar.panellist' && row.options.id === 'luozhi')
const mainEntry = registered.find((row) => row.options.name === 'main' && row.options.key === 'luozhi')
check('sidebar.panellist registered', Boolean(panelEntry))
check('main registered', Boolean(mainEntry))
check('sidebar id is luozhi', panelEntry?.options.id === 'luozhi', String(panelEntry?.options.id))
check('main key matches sidebar id', mainEntry?.options.key === 'luozhi', String(mainEntry?.options.key))
check('order is a number', typeof panelEntry?.options.order === 'number')
check('label is a function', typeof panelEntry?.options.label === 'function')
check('label resolves', typeof panelEntry?.options.label() === 'string')
check('locale registered', boundNamespace === 'luozhi', String(boundNamespace))
check('effect used for locale', effects.length === 1, String(effects.length))
check('icon is a component', typeof panelEntry?.component === 'function')
check('panel is a component', typeof mainEntry?.component === 'function')

console.log('icon render')
const icon = panelEntry.component({ size: 20 })
check('icon returns svg', icon?.type === 'svg', String(icon?.type))
check('icon is stroke-based (v2 线性风格)', icon?.props?.fill === 'none' && typeof icon?.props?.stroke === 'string')
check('icon has multiple paths', Array.isArray(icon?.children) && icon.children.length >= 3)

console.log('panel wiring (v2 五模块工作台)')
function walk(node, out = [], depth = 0) {
  if (!node || typeof node !== 'object' || depth > 20) return out
  if (Array.isArray(node)) { node.forEach((n) => walk(n, out, depth + 1)); return out }
  if (typeof node.type === 'function') {
    // 类组件（ModuleBoundary）：new 后 render
    if (node.type.prototype && typeof node.type.prototype.render === 'function') {
      const instance = new node.type(node.props)
      return walk(instance.render(), out, depth + 1)
    }
    return walk(node.type(node.props), out, depth + 1)
  }
  if (node.type) out.push(node)
  walk(node.children, out, depth + 1)
  walk(node.props?.children, out, depth + 1)
  return out
}
function collectText(node, out = []) {
  if (node === null || node === undefined || node === false) return out
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
  if (Array.isArray(node)) { node.forEach((child) => collectText(child, out)); return out }
  if (typeof node !== 'object') return out
  if (typeof node.type === 'function') {
    if (node.type.prototype && typeof node.type.prototype.render === 'function') {
      const instance = new node.type(node.props)
      return collectText(instance.render(), out)
    }
    return collectText(node.type(node.props), out)
  }
  collectText(node.children, out)
  collectText(node.props?.children, out)
  if (node.props?.['aria-label']) out.push(String(node.props['aria-label']))
  if (node.props?.title) out.push(String(node.props.title))
  return out
}

const panelTree = mainEntry.component({})
const panelText = collectText(panelTree).join('\u0000')
const panelNodes = walk(panelTree)

check('骨架根节点', panelTree?.props?.className === 'lz-app', String(panelTree?.props?.className))
check('图标栏存在', panelNodes.some((n) => n.props?.className === 'lz-rail'))
check('五模块导航', ['写作', 'PPT 创作', '图库', '调研', 'Agent'].every((label) => panelText.includes(label)))
check('五模块 aria-label', ['写作', 'PPT 创作', '图库', '调研', 'Agent'].every((label) => panelNodes.some((n) => n.props?.['aria-label'] === label)))
check('设置替代调色板', panelNodes.some(n=>n.props?.['aria-label']==='设置' && n.props['aria-haspopup']==='dialog') && !panelText.includes('切换皮肤'))
check('未打开时不挂设置对话框', !panelNodes.some(n=>n.props?.className==='lz-settings'))
check('默认挂载主页', panelNodes.some((n) => n.props?.className === 'lz-home'))
check('主页含统计与入口', panelText.includes('文稿') && panelText.includes('写作') && panelText.includes('PPT 创作'))
const studio = mainEntry.component({module:'deck'})
check('PPT 创作在落纸内选中并保留模块导航', walk(studio).some(n => n.props?.['aria-label'] === 'PPT 创作' && n.props?.['aria-current'] === 'page'))
check('正式构建的 PPT 入口显示要求与示例',collectText(studio).includes('生成 HTML') && collectText(studio).includes('看一份完整示例'))
// 指定 write 时挂载写作模块
const writeTree = mainEntry.component({ module: 'write' })
check('指定 write 挂载写作模块', walk(writeTree).some((n) => n.props?.className === 'lz-write'))
check('无旧菜单残留', !panelText.includes('排版预览…') && !panelText.includes('AI 配图…'))
check('无占位残留', !panelText.includes('开发中') && !panelText.includes('未接通'))

console.log('build artifacts')
const { readFile } = await import('node:fs/promises')
const bundle = await readFile(new URL('../client.js', import.meta.url), 'utf8')
check('bundle 已构建', bundle.length > 1000, `${bundle.length} bytes`)
check('bundle 含五模块', ['lz-write', 'lz-deck', 'lz-gallery', 'lz-research', 'lz-agents'].every((token) => bundle.includes(token)))
check('bundle 含皮肤 token', bundle.includes('--lz-') || bundle.includes('applySkinTokens') || bundle.includes('lz-skin'))

console.log('')
if (failures.length > 0) {
  console.log(`${failures.length} FAILURE(S): ${failures.join(', ')}`)
  process.exit(1)
}
console.log('client contract passed (v2)')

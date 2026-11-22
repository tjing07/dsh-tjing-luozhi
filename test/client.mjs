/**
 * Client-half contract test: evaluates client.js the way the browser module
 * loader does, then drives `apply()` against a fake slot registry. This catches
 * id/slot/shape mistakes without a browser. Run with `node test/client.mjs`.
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
const React = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useRef: (initial) => ({ current: initial }),
}

let captured = null
globalThis.window = {
  __ModuleLoader__: {
    load(spec) { captured = spec },
  },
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
    bind(namespace) {
      return (key) => (namespace === 'luozhi' ? key : key)
    },
  },
  effect(fn, label) {
    effects.push(label)
    return fn()
  },
}

module.apply(ctx)

check('registered two slots', registered.length === 2, String(registered.length))
const panelEntry = registered.find((row) => row.options.name === 'sidebar.panellist')
const mainEntry = registered.find((row) => row.options.name === 'main')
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
check('icon size honoured', icon?.props?.width === 20)
check('icon viewBox is the 36-unit mark', icon?.props?.viewBox === '-2.5 -2.5 41 41', String(icon?.props?.viewBox))

// Walk the element tree so the assertions follow the drawing, not a fixed shape.
function walk(node, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((n) => walk(n, out)); return out }
  if (node.type) out.push(node)
  walk(node.children, out)
  return out
}
const nodes = walk(icon)
const docRect = nodes.find((n) => n.type === 'rect' && n.props.fill === '#666666')
const bars = nodes.filter((n) => n.type === 'rect' && n.props.fill === '#D6D6D6')
const pen = nodes.filter((n) => n.type === 'path' && n.props.fill === '#666666')
const masked = nodes.find((n) => n.type === 'g' && typeof n.props.mask === 'string')
const mask = nodes.find((n) => n.type === 'mask')
const gapPath = walk(mask?.children)[1]

check('document is a filled rect', Boolean(docRect), JSON.stringify(docRect?.props))
check('four rule bars', bars.length === 4, String(bars.length))
check('bars are light grey', bars.every((b) => b.props.fill === '#D6D6D6'))
check('pen is a filled path', pen.length === 1, String(pen.length))
check('pen matches the gap outline', Boolean(pen[0]?.props.d) && pen[0]?.props.d === gapPath?.props?.d)
check('mark is cut by a mask', Boolean(masked) && Boolean(mask))
check('mask id is referenced', masked?.props?.mask === `url(#${mask?.props?.id})`, String(masked?.props?.mask))
check('mask id is stable for icon.svg', mask?.props?.id === 'luozhi-gap', String(mask?.props?.id))

console.log('panel wiring')
// 展开函数组件后收集文本，验证菜单入口与状态行确实接到了面板上。
function expand(node, depth = 0) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return node
  if (typeof node.type !== 'function' || depth > 12) return node
  const props = { ...node.props }
  if (node.children?.length && props.children === undefined) props.children = node.children
  return expand(node.type(props), depth + 1)
}
function collectText(node, out = []) {
  node = expand(node)
  if (node === null || node === undefined || node === false) return out
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
  if (Array.isArray(node)) { node.forEach((child) => collectText(child, out)); return out }
  if (typeof node === 'object') {
    if (node.props?.children) collectText(node.props.children, out)
    if (node.props?.title) out.push(String(node.props.title))
    collectText(node.children, out)
  }
  return out
}

const panelTree = mainEntry.component({})
const panelText = collectText(panelTree).join('\u0000')
check('menu has typeset entry', panelText.includes('排版预览…'), panelText.slice(0, 80))
check('menu has images entry', panelText.includes('AI 配图…'))
check('menu has publish entry', panelText.includes('发布…'))
check('menu has delete entry', panelText.includes('删除笔记…'))
check('menu has settings entry', panelText.includes('设置…'))
check('no manual save entry', !panelText.includes('保存到内容库'), panelText.slice(0, 120))
check('no disabled placeholder left', !panelText.includes('开发中') && !panelText.includes('未接通'))
check('footer states autosave', panelText.includes('自动保存'), panelText.slice(0, 120))
check('footer has character count', panelText.includes('字'))
check('list starts collapsed', walk(panelTree).some((node) => node.props?.className === 'lz-list' && node.props?.hidden === true))

console.log('')
if (failures.length > 0) {
  console.log(`${failures.length} FAILURE(S): ${failures.join(', ')}`)
  process.exit(1)
}
console.log('client contract passed')

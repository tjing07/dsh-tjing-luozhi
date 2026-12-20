/**
 * 设计系统与应用骨架的回归：
 * token 完整性（6 皮肤 × 2 亮度 × 全字段）、皮肤解析与回落、
 * localStorage 记忆、骨架路由与图标。桩 React，不依赖浏览器。
 * 运行：node test/design.mjs
 */

import assert from 'node:assert/strict'
import { SKIN_IDS, SKINS, SKIN_TOKENS, DEFAULT_SKIN, resolveSkin, applySkinTokens, TOKEN_NAMES } from '../src/design-tokens.js'
import { createAppShell, readStoredSkin, writeStoredSkin, readStoredModule, writeStoredModule, MODULE_IDS, APP_CSS } from '../src/app.js'
import { createSettings } from '../src/preferences.js'
import { readAppearance } from '../src/appearance.js'

let passed = 0
const failures = []
function check(name, condition, detail = '') {
  if (condition) { passed += 1; console.log(`  ok   ${name}`) }
  else { failures.push(`${name} ${detail}`); console.log(`  FAIL ${name} ${detail}`) }
}

console.log('design tokens')
check('六个皮肤', SKIN_IDS.length === 6 && ['study', 'atelier', 'frameless', 'daylight', 'jade', 'warm'].every((id) => SKIN_IDS.includes(id)))
check('每个皮肤有 light 和 dark', SKIN_IDS.every((id) => SKIN_TOKENS[id].light && SKIN_TOKENS[id].dark))
check('每个 token 组字段齐全', SKIN_IDS.every((id) => ['light', 'dark'].every((mode) => {
  const keys = Object.keys(SKIN_TOKENS[id][mode]).sort()
  const base = TOKEN_NAMES.slice().sort()
  return keys.length === base.length && keys.every((key, index) => key === base[index])
})))
check('皮肤元信息完整', SKIN_IDS.every((id) => SKINS[id].label && SKINS[id].en && typeof SKINS[id].dark === 'boolean'))
check('默认皮肤合法', SKIN_IDS.includes(DEFAULT_SKIN))
check('token 是合法 CSS 值', SKIN_IDS.every((id) => Object.values(SKIN_TOKENS[id].light).every((value) => /^(#[0-9a-fA-F]{3,8}|rgba?\(|ui-serif|ui-monospace|-apple-system|"|[0-9.])/.test(String(value)))))

console.log('resolveSkin')
const jadeLight = resolveSkin('jade', 'light')
check('指定 light', jadeLight.mode === 'light' && jadeLight.skin.id === 'jade')
check('指定 dark', resolveSkin('jade', 'dark').mode === 'dark' && resolveSkin('jade', 'dark').values.bgCell === '#0e1613')
check('未知皮肤回落默认', resolveSkin('nonexistent', 'light').skin.id === DEFAULT_SKIN)
check('无 window 的 auto 回落 light', resolveSkin('jade', 'auto').mode === 'light')

console.log('applySkinTokens')
let schemeValue = ''
const fakeHost = { style: { setProperty(name, value) { if (name === 'color-scheme') schemeValue = value } }, dataset: {} }
const applied = applySkinTokens(fakeHost, 'jade', 'light')
check('注入全部 token', Object.keys(applied.values).length === TOKEN_NAMES.length)
check('返回解析结果', applied.skin.id === 'jade' && applied.mode === 'light')
check('data 标记皮肤', fakeHost.dataset.lzSkin === 'jade' && fakeHost.dataset.lzMode === 'light')
check('color-scheme 注入', schemeValue === 'light', `got ${JSON.stringify(schemeValue)}`)
check('无宿主时安全返回', applySkinTokens(null, 'jade').values === null)

console.log('skin storage')
const store = new Map()
const storage = { getItem: (k) => store.get(k), setItem: (k, v) => store.set(k, v) }
check('无记忆回落默认', readStoredSkin(storage) === DEFAULT_SKIN)
writeStoredSkin(storage, 'study')
check('记忆读写', readStoredSkin(storage) === 'study')
writeStoredSkin(storage, 'invalid-id')
check('非法皮肤不写入', readStoredSkin(storage) === 'study')
check('无 localStorage 也不抛', (() => { try { return readStoredSkin(undefined) === DEFAULT_SKIN } catch { return false } })())

console.log('app shell')
const React = {
  Component: class Component { constructor(props) { this.props = props; this.state = {} } },
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useRef: (initial) => ({ current: initial }),
}
const modules = {
  write: () => ({ type: 'div', props: { className: 'lz-module' }, children: ['写作模块'] }),
}
const { AppShell, MODULE_IDS: ROUTES } = createAppShell(React, modules, { storage, initialModule: 'write' })
const tree = AppShell({})
check('骨架可渲染', Boolean(tree))
check('六模块路由（含主页）', ROUTES.length === 6 && ['home', 'write', 'deck', 'gallery', 'research', 'agents'].every((id) => ROUTES.includes(id)))

function collect(node, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((child) => collect(child, out)); return out }
  if (node.type) out.push(node)
  collect(node.children, out)
  if (node.props?.children) collect(node.props.children, out)
  return out
}
const nodes = collect(tree)
const railButtons = nodes.filter((node) => node.props?.className === 'lz-rail-btn')
check('图标栏 7 个按钮（5 模块 + 全屏 + 设置）', railButtons.length === 7, `got ${railButtons.length}`)
check('底部进入设置对话框', railButtons.at(-1).props['aria-label']==='设置' && railButtons.at(-1).props['aria-haspopup']==='dialog')
const { Appearance } = createSettings(React)
const skinOptions = collect(Appearance({prefs:readAppearance(storage)})).filter(node => node.props?.className === 'lz-skin-opt')
check('设置内有 6 款皮肤并标记当前选择', skinOptions.length === 6 && skinOptions.filter(n=>n.props['aria-pressed']).length===1)
const icons = nodes.filter((node) => node.props?.viewBox === '0 0 24 24')
check('图标全部带无障碍属性', icons.length >= 6 && icons.every((node) => node.props['aria-hidden'] === true))
const labeled = railButtons.filter((node) => node.props['aria-label'])
check('图标按钮有 aria-label', labeled.length === 7)
check('样式引用语义 token', APP_CSS.includes('var(--lz-bg)') && APP_CSS.includes('var(--lz-accent)'))
check('样式无硬编码颜色', !/#[0-9a-fA-F]{3,8}\b/.test(APP_CSS.replace(/viewBox|svg/g, '')))
check('无障碍：reduced-motion 与 reduced-transparency', APP_CSS.includes('prefers-reduced-motion') && APP_CSS.includes('prefers-reduced-transparency'))
check('focus-visible 焦点环', APP_CSS.includes(':focus-visible'))

console.log('module memory')
const shellAt = (opts={}) => createAppShell(React, modules, { storage, ...opts }).AppShell({})
check('无记忆时回主页', shellAt().props['data-module'] === 'home')
writeStoredModule(storage, 'research')
check('记住上次停留的模块', readStoredModule(storage) === 'research' && shellAt().props['data-module'] === 'research')
check('显式 initialModule 仍优先', createAppShell(React, modules, { storage, initialModule: 'write' }).AppShell({}).props['data-module'] === 'write')
writeStoredModule(storage, 'invalid')
check('非法模块值不写入', readStoredModule(storage) === 'research')
store.set('luozhi.module', 'nope')
check('存储里是坏值就回主页', shellAt().props['data-module'] === 'home')

console.log('unknown module fallback')
const noModules = {}
const bare = createAppShell(React, noModules, { storage, initialModule: 'write' }).AppShell({})
const bareNodes = collect(bare)
check('空模块显示占位', bareNodes.some((node) => node.props?.['data-empty'] === 'true'))

console.log(failures.length ? `\n${failures.length} FAILED (${passed} passed)` : `\nall design checks passed (${passed})`)
process.exit(failures.length ? 1 : 0)

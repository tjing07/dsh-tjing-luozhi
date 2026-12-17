// 落纸 v2 应用骨架：路由（五模块）+ 布局 + 皮肤切换。
//
// 职责：
//   1. 把旧 client.js 的「keyed panel」升级为完整工作台布局：
//      图标栏 + 侧栏 + 内容区 + 检查器（写作时）。
//   2. 五大模块路由：写作 / 讲稿 / 图库 / 调研 / Agent。
//      模块组件按需挂载，其余模块由后续 M2–M5 填充，
//      本文件只提供挂载点和懒加载协议。
//   3. 皮肤：design-tokens.js 的 token 注入 + localStorage 记忆。
//
// 布局遵循 HIG 双层模型：功能层（图标栏/工具栏）玻璃，
// 内容层不透明。所有颜色引用 var(--lz-*)，无硬编码。

import { applySkinTokens, SKINS, SKIN_IDS, DEFAULT_SKIN } from './design-tokens.js'

const MODULE_IDS = ['write', 'deck', 'gallery', 'research', 'agents']
export { MODULE_IDS }
const MODULE_META = {
  write: { id: 'write', label: '写作', en: 'Write' },
  deck: { id: 'deck', label: '讲稿', en: 'Deck' },
  gallery: { id: 'gallery', label: '图库', en: 'Gallery' },
  research: { id: 'research', label: '调研', en: 'Research' },
  agents: { id: 'agents', label: 'Agent', en: 'Agents' },
}

const SKIN_STORE_KEY = 'luozhi.skin'

/** 读记忆的皮肤 id（仅浏览器环境；测试环境回落默认）。 */
export function readStoredSkin(storage) {
  try {
    const value = storage?.getItem?.(SKIN_STORE_KEY)
    return SKIN_IDS.includes(value) ? value : DEFAULT_SKIN
  } catch {
    return DEFAULT_SKIN
  }
}

/** 写记忆的皮肤 id。 */
export function writeStoredSkin(storage, skinId) {
  try {
    if (SKIN_IDS.includes(skinId)) storage?.setItem?.(SKIN_STORE_KEY, skinId)
  } catch { /* 私隐模式下失败可以接受 */ }
}

/** 应用骨架的样式：只引用语义 token。 */
export const APP_CSS = `
.lz-app{display:grid;grid-template-columns:64px 1fr;height:100%;max-height:100%;min-width:0;
  /* 宿主容器可能不传高度：多重兜底保证工作台可见（min-height 撑开 + absolute 填满） */
  min-height:420px;position:relative;
  background:var(--lz-bg);color:var(--lz-label);font-family:var(--lz-ui-font);
  font-size:14px;line-height:1.55}
.lz-app,.lz-app *{box-sizing:border-box}
.lz-rail{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 0;
  background:var(--lz-glass);backdrop-filter:blur(24px) saturate(170%);-webkit-backdrop-filter:blur(24px) saturate(170%);
  border-right:1px solid var(--lz-separator-soft);z-index:30}
.lz-rail{position:sticky;top:0;height:100%;max-height:100vh;overflow-y:auto}
.lz-rail-logo{width:38px;height:38px;border-radius:11px;display:flex;align-items:center;justify-content:center;
  background:var(--lz-accent);color:var(--lz-bg-cell);font-size:17px;font-weight:600;margin-bottom:14px;
  font-family:var(--lz-content-font)}
.lz-rail-btn{position:relative;width:44px;height:44px;border:0;border-radius:11px;background:none;cursor:pointer;
  display:flex;align-items:center;justify-content:center;color:var(--lz-label-2);transition:background .15s,color .15s}
.lz-rail-btn svg{width:20px;height:20px}
.lz-rail-btn:hover{background:var(--lz-fill-2);color:var(--lz-label)}
.lz-rail-btn[aria-current="page"]{background:var(--lz-accent-soft);color:var(--lz-accent-text)}
.lz-rail-btn[aria-current="page"]::before{content:"";position:absolute;left:-10px;top:10px;bottom:10px;
  width:3px;border-radius:3px;background:var(--lz-accent)}
.lz-rail-spacer{flex:1}
.lz-main{display:flex;flex-direction:column;min-width:0;min-height:0;position:relative;
  background:var(--lz-bg-cell)}
.lz-module{flex:1;min-height:0;display:flex;flex-direction:column;min-width:0}
.lz-module[data-empty="true"]{align-items:center;justify-content:center;gap:10px;color:var(--lz-label-3)}
.lz-module[data-empty="true"] h3{font-size:16px;font-weight:600;color:var(--lz-label-2);margin:0}
.lz-module[data-empty="true"] p{font-size:13px;margin:0;max-width:320px;text-align:center;line-height:1.8}
.lz-skin-menu{position:relative}
.lz-skin-list{position:absolute;left:54px;bottom:0;background:var(--lz-glass);
  backdrop-filter:blur(24px) saturate(170%);-webkit-backdrop-filter:blur(24px) saturate(170%);
  border:1px solid var(--lz-separator);border-radius:12px;padding:6px;min-width:170px;
  box-shadow:var(--lz-shadow);z-index:40;display:none;flex-direction:column;gap:2px}
.lz-skin-list[data-open="true"]{display:flex}
.lz-skin-opt{display:flex;align-items:baseline;gap:8px;border:0;background:none;cursor:pointer;
  padding:8px 10px;border-radius:8px;color:var(--lz-label);font:inherit;text-align:left;min-height:36px}
.lz-skin-opt:hover{background:var(--lz-fill-2)}
.lz-skin-opt[aria-pressed="true"]{background:var(--lz-accent-soft);color:var(--lz-accent-text);font-weight:600}
.lz-skin-opt small{margin-left:auto;font-size:11px;color:var(--lz-label-3);font-weight:400}
@media (prefers-reduced-motion: reduce){.lz-rail-btn,.lz-skin-opt{transition:none}}
@media (prefers-reduced-transparency: reduce){.lz-rail,.lz-skin-list{backdrop-filter:none;-webkit-backdrop-filter:none}}
:focus-visible{outline:3px solid var(--lz-accent);outline-offset:2px;border-radius:6px}
`

/** 侧栏图标：线性、1.8 描边，与文字字重匹配（HIG sf-symbols 规则）。 */
const RAIL_ICONS = {
  write: 'M6 3h8.5L19 7.5V21H6V3Z M14 3v5h5 M9.5 13h5M9.5 17h5',
  deck: 'M3 4h18v12H3z M12 16v4M8.5 20h7',
  gallery: 'M3 4h18v16H3z M3.5 17l4.8-4.5 4 3.7 3.4-3.1 4.8 4.3',
  research: 'M10.5 4.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z M20 20l-4.5-4.5 M8.5 11h4',
  agents: 'M8 8h8a4 4 0 0 1 4 4v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-3a4 4 0 0 1 4-4z M12 8V5 M9.5 4.2a2.3 2.3 0 0 1 5 0 M9 13.2h.01M15 13.2h.01',
  skins: 'M12 3l2.2 4.8 5.3.6-3.9 3.6 1 5.2L12 14.6 7.4 17.2l1-5.2L4.5 8.4l5.3-.6L12 3z',
}

function railIcon(id) {
  const view = (paths) => {
    const segments = paths.split(' M').map((d, index) => (index === 0 ? d : 'M' + d))
    return segments.map((d, index) => ({ d, key: index }))
  }
  return view(RAIL_ICONS[id] || RAIL_ICONS.write)
}

/**
 * 创建应用骨架。
 * @param {object} React - 宿主 React。
 * @param {object} modules - { write?, deck?, gallery?, research?, agents? } 组件工厂。
 * @param {object} [options] - { storage?, initialSkin?, initialModule? }。
 */
export function createAppShell(React, modules = {}, options = {}) {
  const { useState, useEffect, useRef, useCallback } = React
  const h = React.createElement

  /**
   * 模块级错误边界：任一模块渲染抛错时降级为占位卡，不再把整个面板打空白。
   * 必须继承 React.Component——裸 class 没有 React 实例挂载协议，
   * 真宿主下 render 返回值会被丢弃（面板空白的实测根因）。
   */
  class ModuleBoundary extends (React.Component ?? class {}) {
    constructor(props) {
      super(props)
      this.state = { error: null }
    }
    static getDerivedStateFromError(error) { return { error } }
    componentDidCatch(error) {
      // 只在控制台留痕，不打断宿主。
      try { console.warn('[luozhi] module render error:', error) } catch { /* 无 console 环境 */ }
    }
    render() {
      const { error } = this.state
      if (error) {
        return h('div', { className: 'lz-module', 'data-empty': 'true' },
          h('h3', null, '模块暂时无法显示'),
          h('p', null, String(error?.message ?? error)),
        )
      }
      return this.props.children
    }
  }

  /** 应用骨架组件：路由 + 布局 + 皮肤。 */
  function AppShell({ module: initialModule = options.initialModule ?? 'write' }) {
    const [module, setModule] = useState(MODULE_IDS.includes(initialModule) ? initialModule : 'write')
    const [skin, setSkin] = useState(() => readStoredSkin(options.storage))
    const [skinOpen, setSkinOpen] = useState(false)
    const rootRef = useRef(null)

    useEffect(() => {
      // token 注入挂在根元素上，作用域比 :root 窄，避免污染宿主。
      // ref 未就绪（无 DOM 的测试环境）时静默跳过，写入皮肤记忆不受影响。
      if (rootRef.current?.style?.setProperty) applySkinTokens(rootRef.current, skin)
      writeStoredSkin(options.storage, skin)
    }, [skin])

    // 系统深浅色变化时重算 token（无 matchMedia 的环境静默跳过）。
    useEffect(() => {
      const media = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)') : null
      if (!media?.addEventListener) return undefined
      const onChange = () => { if (rootRef.current?.style?.setProperty) applySkinTokens(rootRef.current, skin) }
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    }, [skin])

    const pickSkin = useCallback((id) => { setSkin(id); setSkinOpen(false) }, [])

    const Module = modules[module]
    return h('div', { ref: rootRef, className: 'lz-app', 'data-module': module },
      h('style', null, APP_CSS),
      h('nav', { className: 'lz-rail', 'aria-label': '模块导航' },
        h('div', { className: 'lz-rail-logo' }, '落'),
        MODULE_IDS.map((id) => h('button', {
          key: id, type: 'button', className: 'lz-rail-btn',
          'aria-current': module === id ? 'page' : undefined,
          'aria-label': MODULE_META[id].label, title: MODULE_META[id].label,
          onClick: () => setModule(id),
        },
          h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
            railIcon(id).map(({ d, key }) => h('path', { key, d }))),
        )),
        h('div', { className: 'lz-rail-spacer' }),
        h('div', { className: 'lz-skin-menu' },
          h('button', {
            type: 'button', className: 'lz-rail-btn', 'aria-label': '切换皮肤',
            title: '皮肤', 'aria-expanded': skinOpen, onClick: () => setSkinOpen(!skinOpen),
          },
            h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
              railIcon('skins').map(({ d, key }) => h('path', { key, d }))),
          ),
          h('div', { className: 'lz-skin-list', 'data-open': String(skinOpen), role: 'menu' },
            SKIN_IDS.map((id) => h('button', {
              key: id, type: 'button', className: 'lz-skin-opt', role: 'menuitem',
              'aria-pressed': skin === id, onClick: () => pickSkin(id),
            },
              SKINS[id].label,
              h('small', null, SKINS[id].en),
            )),
          ),
        ),
      ),
      h('main', { className: 'lz-main' },
        h(ModuleBoundary, null,
          Module
            ? h(Module, { module })
            : h('div', { className: 'lz-module', 'data-empty': 'true' },
                h('h3', null, `${MODULE_META[module].label}模块`),
                h('p', null, `${MODULE_META[module].en} 模块由后续版本填充；骨架与路由已就绪。`),
              ),
        ),
      ),
    )
  }

  return { AppShell, ModuleBoundary, MODULE_IDS, MODULE_META }
}

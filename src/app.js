// 落纸 v2 应用骨架：路由（主页 + 五模块）+ 布局 + 皮肤切换 + 全屏。
//
// 职责：
//   1. 主页：信息汇总（统计 + 最近文稿 + Agent 动态）与各模块入口。
//   2. 五大模块路由：写作 / 讲稿 / 图库 / 调研 / Agent。
//   3. 皮肤：design-tokens.js 的 token 注入 + localStorage 记忆。
//   4. 全屏：隐藏 DSH 宿主侧栏（面板容器接管全宽），再点退出。
//
// 布局遵循 HIG 双层模型：功能层（图标栏/工具栏）玻璃，
// 内容层不透明。所有颜色引用 var(--lz-*)，无硬编码。

import { applySkinTokens, SKINS, SKIN_IDS, DEFAULT_SKIN } from './design-tokens.js'

const MODULE_IDS = ['home', 'write', 'deck', 'gallery', 'research', 'agents']
export { MODULE_IDS }
const MODULE_META = {
  home: { id: 'home', label: '主页', en: 'Home' },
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

/**
 * 全屏：向宿主请求把面板容器撑满窗口（隐藏 DSH 侧栏）。
 * 实现走「布局服务优先，样式兜底」：宿主提供 ctx.layout.toggleSidebar 时调它；
 * 纯浏览器/测试环境下退化为 body class（供本地验证与真宿主无 layout 服务时兜底）。
 */
export function requestFullscreen(root, on) {
  const host = root?.ownerDocument?.body ?? (typeof document !== 'undefined' ? document.body : null)
  if (!host) return false
  try {
    host.classList.toggle('lz-focus-mode', on)
    // 面板自身也标记，供宿主样式/测试断言。
    if (root) root.dataset.focusMode = String(on)
    return true
  } catch { return false }
}

/** 应用骨架的样式：只引用语义 token。 */
export const APP_CSS = `
.lz-app{display:grid;grid-template-columns:64px 1fr;height:100%;max-height:100%;min-width:0;
  min-height:420px;position:relative;
  background:var(--lz-bg);color:var(--lz-label);font-family:var(--lz-ui-font);
  font-size:14px;line-height:1.55}
.lz-app,.lz-app *{box-sizing:border-box}
.lz-rail{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 0;
  background:var(--lz-glass);backdrop-filter:blur(24px) saturate(170%);-webkit-backdrop-filter:blur(24px) saturate(170%);
  border-right:1px solid var(--lz-separator-soft);z-index:30;
  position:sticky;top:0;height:100%;max-height:100vh;overflow-y:auto}
.lz-rail-logo{width:38px;height:38px;border-radius:11px;display:flex;align-items:center;justify-content:center;
  background:var(--lz-accent);color:var(--lz-bg-cell);font-size:17px;font-weight:600;margin-bottom:14px;
  font-family:var(--lz-content-font);cursor:pointer;border:0}
.lz-rail-logo:hover{filter:brightness(1.08)}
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
/* 全屏（聚焦模式）：面板接管整窗。宿主若提供 body 上的同名 class 语义由 requestFullscreen 维护。 */
body.lz-focus-mode .lz-app{position:fixed;inset:0;z-index:2147483000;height:100vh;max-height:100vh}
/* 皮肤浮层：fixed 挂面板根层（position/left/top 由组件内联给出，避开图标栏 overflow 裁剪）。 */
.lz-skin-list{background:var(--lz-glass);
  backdrop-filter:blur(24px) saturate(170%);-webkit-backdrop-filter:blur(24px) saturate(170%);
  border:1px solid var(--lz-separator);border-radius:12px;padding:6px;min-width:184px;
  box-shadow:var(--lz-shadow);z-index:2147483001;display:none}
.lz-skin-list[data-open="true"]{display:flex}
.lz-skin-opt{display:flex;align-items:baseline;gap:8px;border:0;background:none;cursor:pointer;
  padding:8px 10px;border-radius:8px;color:var(--lz-label);font:inherit;text-align:left;min-height:36px}
.lz-skin-opt:hover{background:var(--lz-fill-2)}
.lz-skin-opt[aria-pressed="true"]{background:var(--lz-accent-soft);color:var(--lz-accent-text);font-weight:600}
.lz-skin-opt small{margin-left:auto;font-size:11px;color:var(--lz-label-3);font-weight:400}
/* 主页样式 */
.lz-home{flex:1;min-height:0;overflow:auto;background:var(--lz-bg-cell);padding:34px 38px 44px}
.lz-home-inner{max-width:960px;margin:0 auto;display:flex;flex-direction:column;gap:20px}
.lz-home-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap}
.lz-home-hero h1{font-size:26px;font-weight:700;margin:0;letter-spacing:-.01em;font-family:var(--lz-content-font)}
.lz-home-hero p{margin:4px 0 0;font-size:13px;color:var(--lz-label-2)}
.lz-home-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.lz-home-stat{border:1px solid var(--lz-separator-soft);border-radius:12px;padding:14px 16px;background:var(--lz-bg)}
.lz-home-stat .num{font-size:24px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--lz-accent-text)}
.lz-home-stat .lbl{font-size:12px;color:var(--lz-label-2);margin-top:2px}
.lz-home-entries{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
.lz-home-entry{display:flex;align-items:center;gap:13px;border:1px solid var(--lz-separator-soft);
  border-radius:14px;padding:16px;background:var(--lz-bg);cursor:pointer;text-align:left;font:inherit;color:inherit}
.lz-home-entry:hover{border-color:var(--lz-accent);transform:translateY(-1px);transition:.15s}
.lz-home-entry .ic{width:42px;height:42px;border-radius:12px;background:var(--lz-accent-soft);
  display:flex;align-items:center;justify-content:center;font-size:19px;flex:none}
.lz-home-entry .t{font-size:15px;font-weight:600;color:var(--lz-label)}
.lz-home-entry .d{font-size:12px;color:var(--lz-label-2);margin-top:2px;line-height:1.5}
.lz-home-section-title{font-size:13px;font-weight:700;color:var(--lz-label-2);margin:6px 0 -6px}
.lz-home-note{display:flex;align-items:center;gap:11px;padding:11px 14px;border:1px solid var(--lz-separator-soft);
  border-radius:11px;background:var(--lz-bg);cursor:pointer;font:inherit;text-align:left;color:inherit;width:100%}
.lz-home-note:hover{border-color:var(--lz-separator)}
.lz-home-note .t{font-size:13.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lz-home-note .m{font-size:11px;color:var(--lz-label-3);margin-left:auto;flex:none;font-variant-numeric:tabular-nums}
.lz-home-agent{display:flex;align-items:center;gap:10px;padding:10px 14px;border:1px solid var(--lz-separator-soft);
  border-radius:11px;background:var(--lz-bg);font-size:12.5px;color:var(--lz-label-2)}
.lz-home-agent .dot{width:8px;height:8px;border-radius:50%;background:var(--lz-accent);flex:none}
@media (max-width: 900px){.lz-home-grid{grid-template-columns:repeat(2,1fr)}.lz-home-entries{grid-template-columns:1fr}}
@media (prefers-reduced-motion: reduce){.lz-rail-btn,.lz-skin-opt,.lz-home-entry{transition:none;transform:none}}
@media (prefers-reduced-transparency: reduce){.lz-rail,.lz-skin-list{backdrop-filter:none;-webkit-backdrop-filter:none}}
:focus-visible{outline:3px solid var(--lz-accent);outline-offset:2px;border-radius:6px}
`

/** 侧栏图标：线性、1.8 描边，与文字字重匹配（HIG sf-symbols 规则）。 */
const RAIL_ICONS = {
  home: 'M12 3L2 10.3V14L12 6.5L22 14V10.3Z M12 8L4 14V21.5H9.6V16H14.4V21.5H20V14Z',
  write: 'M6 3h8.5L19 7.5V21H6V3Z M14 3v5h5 M9.5 13h5M9.5 17h5',
  deck: 'M3 4h18v12H3z M12 16v4M8.5 20h7',
  gallery: 'M3 4h18v16H3z M3.5 17l4.8-4.5 4 3.7 3.4-3.1 4.8 4.3',
  research: 'M10.5 4.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z M20 20l-4.5-4.5 M8.5 11h4',
  agents: 'M8 8h8a4 4 0 0 1 4 4v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-3a4 4 0 0 1 4-4z M12 8V5 M9.5 4.2a2.3 2.3 0 0 1 5 0 M9 13.2h.01M15 13.2h.01',
  // 调色板（替换原五角星——用户误以为无功能的装饰）。
  skins: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.4-2.1-.7-1.3.2-2.6 1.7-2.6H17a4 4 0 0 0 4-4c0-5-4-9.3-9-9.3z M7.5 11.5h.01M10.5 7.5h.01M15 7.5h.01',
  expand: 'M4 9V5a1 1 0 0 1 1-1h4 M15 4h4a1 1 0 0 1 1 1v4 M20 15v4a1 1 0 0 1-1 1h-4 M9 20H5a1 1 0 0 1-1-1v-4',
  collapse: 'M9 4v4a1 1 0 0 1-1 1H4 M20 9h-4a1 1 0 0 1-1-1V4 M15 20v-4a1 1 0 0 1 1-1h4 M4 15h4a1 1 0 0 1 1 1v4',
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
 * @param {object} modules - { home?, write?, deck?, gallery?, research?, agents? } 组件工厂。
 * @param {object} [options] - { storage?, initialSkin?, initialModule?, api? }。
 */
export function createAppShell(React, modules = {}, options = {}) {
  const { useState, useEffect, useRef, useCallback } = React
  const h = React.createElement
  const { api } = options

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

  /** 主页：信息汇总 + 模块入口。 */
  function HomeView({ posts = [], agents = [], onGo, onOpen }) {
    const total = posts.length
    const drafts = posts.filter((p) => p.status === 'draft').length
    const running = agents.filter((t) => t.status === 'running').length
    const entries = [
      ['write', '✍️', '写作', '打开最近文稿继续写作，自动保存'],
      ['deck', '📊', '讲稿', '把当前文章一键生成幻灯讲稿'],
      ['gallery', '🎨', '图库', '为文章规划配图并生成'],
      ['research', '🔍', '调研', '主题调研 · 爆款拆解 · 灵感'],
      ['agents', '🛰️', 'Agent', '派发任务并追踪执行进展'],
    ]
    return h('div', { className: 'lz-home' },
      h('style', null, APP_CSS),
      h('div', { className: 'lz-home-inner' },
        h('div', { className: 'lz-home-hero' },
          h('div', null,
            h('h1', null, '落纸 · 个人工作台'),
            h('p', null, '写作 · 讲稿 · 配图 · 调研 · Agent，一屏搞定'),
          ),
        ),
        h('div', { className: 'lz-home-grid' },
          h('div', { className: 'lz-home-stat' }, h('div', { className: 'num' }, String(total)), h('div', { className: 'lbl' }, '文稿')),
          h('div', { className: 'lz-home-stat' }, h('div', { className: 'num' }, String(drafts)), h('div', { className: 'lbl' }, '草稿')),
          h('div', { className: 'lz-home-stat' }, h('div', { className: 'num' }, String(running)), h('div', { className: 'lbl' }, 'Agent 执行中')),
          h('div', { className: 'lz-home-stat' }, h('div', { className: 'num' }, '—'), h('div', { className: 'lbl' }, '今日产出')),
        ),
        h('div', { className: 'lz-home-entries' },
          entries.map(([id, emoji, title, desc]) => h('button', {
            key: id, type: 'button', className: 'lz-home-entry', onClick: () => onGo?.(id),
          },
            h('span', { className: 'ic', 'aria-hidden': true }, emoji),
            h('span', null,
              h('span', { className: 't', style: { display: 'block' } }, title),
              h('span', { className: 'd', style: { display: 'block' } }, desc),
            ),
          )),
        ),
        total ? h('div', null,
          h('div', { className: 'lz-home-section-title' }, '最近文稿'),
          posts.slice(0, 4).map((p) => h('button', {
            key: p.id, type: 'button', className: 'lz-home-note', onClick: () => onOpen?.(p),
          },
            h('span', { className: 't' }, p.title || '未命名'),
            h('span', { className: 'm' }, `${p.chars ?? ''} 字`),
          )),
        ) : null,
        running ? h('div', null,
          h('div', { className: 'lz-home-section-title' }, 'Agent 动态'),
          agents.slice(0, 3).map((t) => h('div', { key: t.id, className: 'lz-home-agent' },
            h('span', { className: 'dot', 'aria-hidden': true }),
            h('span', null, t.goal),
          )),
        ) : null,
      ),
    )
  }

  /** 应用骨架组件：路由 + 布局 + 皮肤 + 全屏。 */
  function AppShell({ module: initialModule = options.initialModule ?? 'home' }) {
    const [module, setModule] = useState(MODULE_IDS.includes(initialModule) ? initialModule : 'home')
    const [skin, setSkin] = useState(() => readStoredSkin(options.storage))
    const [skinOpen, setSkinOpen] = useState(false)
    const [focus, setFocus] = useState(false)
    const [homeData, setHomeData] = useState({ posts: [], agents: [] })
    const rootRef = useRef(null)

    // 主页数据：文稿清单 + Agent 任务。
    useEffect(() => {
      if (module !== 'home' || !api) return undefined
      let cancelled = false
      Promise.all([
        api.get('/posts').catch(() => ({ posts: [] })),
        api.get('/agents').catch(() => ({ tasks: [], roles: [] })),
      ]).then(([postsData, agentsData]) => {
        if (!cancelled) setHomeData({ posts: postsData.posts ?? [], agents: agentsData.tasks ?? [] })
      })
      return () => { cancelled = true }
    }, [module])

    useEffect(() => {
      // token 注入挂在根元素上，作用域比 :root 窄，避免污染宿主。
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

    // 全屏状态同步到 DOM。
    useEffect(() => {
      if (rootRef.current) requestFullscreen(rootRef.current, focus)
    }, [focus])

    const pickSkin = useCallback((id) => { setSkin(id); setSkinOpen(false) }, [])
    const go = useCallback((id) => setModule(MODULE_IDS.includes(id) ? id : 'home'), [])
    const skinBtnRef = useRef(null)
    // 皮肤菜单坐标：点击时按按钮位置算好再 setState（渲染即正确，不用等 effect）。
    const [skinPos, setSkinPos] = useState({ top: 8, left: 74 })

    // 点击外部关闭。
    useEffect(() => {
      if (!skinOpen) return undefined
      const close = (event) => {
        if (!event.target.closest?.('.lz-skin-list, [aria-label="切换皮肤"]')) setSkinOpen(false)
      }
      document.addEventListener('pointerdown', close, true)
      return () => document.removeEventListener('pointerdown', close, true)
    }, [skinOpen])

    const toggleSkin = useCallback(() => {
      const rect = skinBtnRef.current?.getBoundingClientRect?.()
      if (rect) {
        // 菜单高约 250px：视口下方放不下就往上弹（对齐按钮顶部），否则贴按钮右侧下弹。
        const menuHeight = 250
        const spaceBelow = window.innerHeight - rect.bottom
        const top = spaceBelow < menuHeight
          ? Math.max(8, rect.top - menuHeight + rect.height)
          : Math.max(8, rect.top - 8)
        setSkinPos({ top, left: rect.right + 10 })
      }
      setSkinOpen((open) => !open)
    }, [])
    const Module = modules[module]
    const openNote = useCallback((post) => {
      // 主页点文稿 → 写作模块（写作模块内部以 last-active 恢复；这里只负责路由）。
      go('write')
    }, [go])

    return h('div', { ref: rootRef, className: 'lz-app', 'data-module': module },
      h('style', null, APP_CSS),
      h('nav', { className: 'lz-rail', 'aria-label': '模块导航' },
        // logo 即主页按钮。
        h('button', { type: 'button', className: 'lz-rail-logo', 'aria-label': '主页', title: '主页', onClick: () => go('home') }, '落'),
        MODULE_IDS.filter((id) => id !== 'home').map((id) => h('button', {
          key: id, type: 'button', className: 'lz-rail-btn',
          'aria-current': module === id ? 'page' : undefined,
          'aria-label': MODULE_META[id].label, title: MODULE_META[id].label,
          onClick: () => setModule(id),
        },
          h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
            railIcon(id).map(({ d, key }) => h('path', { key, d }))),
        )),
        h('div', { className: 'lz-rail-spacer' }),
        // 全屏：隐藏 DSH 侧栏，面板接管整窗。
        h('button', {
          type: 'button', className: 'lz-rail-btn', 'aria-label': focus ? '退出全屏' : '全屏',
          title: focus ? '退出全屏' : '全屏（隐藏侧栏）', 'aria-pressed': String(focus),
          onClick: () => setFocus(!focus),
        },
          h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
            railIcon(focus ? 'collapse' : 'expand').map(({ d, key }) => h('path', { key, d }))),
        ),
        // 调色板：切换六种皮肤（菜单挂面板根层，见下方 fixed 浮层）。
        h('button', {
          ref: skinBtnRef,
          type: 'button', className: 'lz-rail-btn', 'aria-label': '切换皮肤',
          title: '皮肤（六种设计风格）', 'aria-expanded': skinOpen, onClick: toggleSkin,
        },
          h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
            railIcon('skins').map(({ d, key }) => h('path', { key, d }))),
        ),
      ),
      // 皮肤浮层：fixed 定位挂在面板根（不受图标栏 overflow 裁剪）。
      h('div', {
        className: 'lz-skin-list', 'data-open': String(skinOpen), role: 'menu', 'aria-label': '皮肤',
        style: skinOpen
          ? { position: 'fixed', top: `${skinPos.top}px`, left: `${skinPos.left}px`, display: 'flex', flexDirection: 'column', gap: '2px' }
          : { display: 'none' },
      },
        SKIN_IDS.map((id) => h('button', {
          key: id, type: 'button', className: 'lz-skin-opt', role: 'menuitem',
          'aria-pressed': skin === id, onClick: () => pickSkin(id),
        },
          SKINS[id].label,
          h('small', null, SKINS[id].en),
        )),
      ),
      h('main', { className: 'lz-main' },
        h(ModuleBoundary, null,
          module === 'home'
            ? h(HomeView, { ...homeData, onGo: go, onOpen: openNote })
            : Module
              ? h(Module, { module })
              : h('div', { className: 'lz-module', 'data-empty': 'true' },
                  h('h3', null, `${MODULE_META[module].label}模块`),
                  h('p', null, `${MODULE_META[module].en} 模块由后续版本填充；骨架与路由已就绪。`),
                ),
        ),
      ),
    )
  }

  return { AppShell, HomeView, ModuleBoundary, MODULE_IDS, MODULE_META }
}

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

import { applyAppearance, readAppearance, storeAppearance, readEditorWidth, editorWidth, DEFAULT_EDITOR_WIDTH, uiStyles } from './appearance.js'
import { createSettings, settingsLabel } from './preferences.js'
export { readStoredSkin, writeStoredSkin } from './appearance.js'

const MODULE_IDS = ['home', 'write', 'deck', 'gallery', 'research', 'agents']
export { MODULE_IDS }
const MODULE_KEY = 'luozhi.module'

/** 上次停留的模块：离开插件再回来时回到原处，而不是每次都回主页。 */
export function readStoredModule(storage) {
  try {
    const id = storage?.getItem(MODULE_KEY)
    if (MODULE_IDS.includes(id)) return id
  } catch { /* Private browsing. */ }
  return ''
}

export function writeStoredModule(storage, id) {
  if (!storage || !MODULE_IDS.includes(id)) return false
  try { storage.setItem(MODULE_KEY, id); return true } catch { return false }
}

const MODULE_META = {
  home: { id: 'home', label: '主页', en: 'Home' },
  write: { id: 'write', label: '写作', en: 'Write' },
  deck: { id: 'deck', label: 'PPT 创作', en: 'PPT Studio' },
  gallery: { id: 'gallery', label: '图库', en: 'Gallery' },
  research: { id: 'research', label: '调研', en: 'Research' },
  agents: { id: 'agents', label: 'Agent', en: 'Agents' },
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
export const APP_CSS = uiStyles(`
.lz-app{display:grid;grid-template-columns:64px 1fr;height:100%;max-height:100%;min-width:0;
  min-height:420px;position:relative;
  background:var(--lz-bg);color:var(--lz-label);font-family:var(--lz-ui-font);
  font-size:var(--lz-ui-size,14px);line-height:1.55}
.lz-app,.lz-app *{box-sizing:border-box}
.lz-app :where(button,select,input,textarea){font-family:inherit}
.lz-app[data-ui-font]:not([data-ui-font="theme"]) :is(.lz-home-hero h1,.lz-research-head h2,.ld-heading){font-family:var(--lz-ui-font)}
.lz-rail{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 0;
  background:var(--lz-glass);backdrop-filter:blur(24px) saturate(170%);-webkit-backdrop-filter:blur(24px) saturate(170%);
  border-right:1px solid var(--lz-separator-soft);z-index:30;
  position:sticky;top:0;height:100%;max-height:100vh;overflow-y:auto}
.lz-rail-logo{width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;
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
.lz-module[hidden]{display:none}
.lz-module[data-empty="true"]{align-items:center;justify-content:center;gap:10px;color:var(--lz-label-3)}
.lz-module[data-empty="true"] h3{font-size:16px;font-weight:600;color:var(--lz-label-2);margin:0}
.lz-module[data-empty="true"] p{font-size:13px;margin:0;max-width:320px;text-align:center;line-height:1.8}
/* 全屏（聚焦模式）：面板接管整窗。宿主若提供 body 上的同名 class 语义由 requestFullscreen 维护。 */
body.lz-focus-mode .lz-app{position:fixed;inset:0;z-index:2147483000;height:100vh;max-height:100vh}
.lz-rail-btn[aria-expanded="true"]{background:var(--lz-accent-soft);color:var(--lz-accent-text)}
/* 主页样式 */
.lz-home{flex:1;min-height:0;overflow:auto;background:var(--lz-bg-cell);padding:34px 38px 44px}
.lz-home-inner{max-width:960px;margin:0 auto;display:flex;flex-direction:column;gap:20px}
.lz-home-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap}
.lz-home-hero h1{font-size:26px;font-weight:700;margin:0;letter-spacing:-.01em;font-family:var(--lz-content-font)}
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
.lz-home-recent{display:flex;flex-direction:column;gap:4px;max-width:760px}
.lz-home-section-title{font-size:13px;font-weight:600;color:var(--lz-label-2);margin:6px 0 0}
.lz-home-note{display:flex;align-items:center;gap:16px;min-height:44px;padding:8px 4px;
  border:0;border-radius:7px;background:transparent;cursor:pointer;font:inherit;text-align:left;color:inherit;width:100%}
.lz-home-note:hover{background:var(--lz-fill-2);color:var(--lz-accent-text)}
.lz-home-note .t{min-width:0;font-size:14px;font-weight:450;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lz-home-note .m{font-size:11px;color:var(--lz-label-3);margin-left:auto;flex:none;font-variant-numeric:tabular-nums;font-weight:400}
.lz-home-agent{display:flex;align-items:center;gap:10px;padding:10px 14px;border:1px solid var(--lz-separator-soft);
  border-radius:11px;background:var(--lz-bg);font-size:12.5px;color:var(--lz-label-2)}
.lz-home-agent .dot{width:8px;height:8px;border-radius:50%;background:var(--lz-accent);flex:none}
@media (max-width: 900px){.lz-home-grid{grid-template-columns:repeat(2,1fr)}.lz-home-entries{grid-template-columns:1fr}}
@media (prefers-reduced-motion: reduce){.lz-rail-btn,.lz-skin-opt,.lz-home-entry{transition:none;transform:none}}
@media (prefers-reduced-transparency: reduce){.lz-rail{backdrop-filter:none;-webkit-backdrop-filter:none}}
.lz-app :focus-visible{outline:3px solid var(--lz-accent);outline-offset:2px;border-radius:6px}
`)

/** 侧栏图标：线性、1.8 描边，与文字字重匹配（HIG sf-symbols 规则）。 */
const RAIL_ICONS = {
  home: 'M12 3L2 10.3V14L12 6.5L22 14V10.3Z M12 8L4 14V21.5H9.6V16H14.4V21.5H20V14Z',
  write: 'M6 3h8.5L19 7.5V21H6V3Z M14 3v5h5 M9.5 13h5M9.5 17h5',
  deck: 'M3 4h18v12H3z M12 16v4M8.5 20h7',
  gallery: 'M3 4h18v16H3z M3.5 17l4.8-4.5 4 3.7 3.4-3.1 4.8 4.3',
  research: 'M10.5 3a7.5 7.5 0 1 1 0 15 7.5 7.5 0 1 1 0-15z M15.8 15.8L21 21',
  agents: 'M8 8h8a4 4 0 0 1 4 4v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-3a4 4 0 0 1 4-4z M12 8V5 M9.5 4.2a2.3 2.3 0 0 1 5 0 M9 13.2h.01M15 13.2h.01',
  settings: 'M10 2h4l.6 2.6 2 .9 2.3-1.2 2.8 4.3-2.1 1.8v3.2l2.1 1.8-2.8 4.3-2.3-1.2-2 .9L14 22h-4l-.6-2.6-2-.9-2.3 1.2-2.8-4.3 2.1-1.8v-3.2L2.3 8.6l2.8-4.3 2.3 1.2 2-.9Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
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
  const { api, translate } = options
  const { Settings } = createSettings(React, options)
  const deckName = () => translate?.('nav.deck') || MODULE_META.deck.label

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
      ['deck', '📊', deckName(), translate?.('ppt.entry') || '输入要求或参考文章，生成可编辑的 PPTX'],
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
        total ? h('div', {className:'lz-home-recent'},
          h('div', { className: 'lz-home-section-title' }, '最近文稿'),
          posts.slice(0, 4).map((p) => h('button', {
            key: p.id, type: 'button', className: 'lz-home-note', onClick: () => onOpen?.(p),
          },
            h('span', { className: 't' }, p.title || '未命名'),
            h('span', { className: 'm' }, p.chars === undefined ? '' : `${p.chars} 字`),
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
  function AppShell({ module: requestedModule }) {
    const [module, setModule] = useState(() => {
      // 显式传入的模块（测试/宿主）优先；否则回到上次停留的模块，没有才回主页。
      const wanted = requestedModule ?? options.initialModule ?? readStoredModule(options.storage)
      return MODULE_IDS.includes(wanted) ? wanted : 'home'
    })
    const [prefs,setPrefs] = useState(()=>readAppearance(options.storage))
    const [readingWidth,setReadingWidth]=useState(()=>readEditorWidth(options.storage))
    const [persisted,setPersisted] = useState(true)
    const [settingsOpen,setSettingsOpen] = useState(false)
    const [modelRevision,setModelRevision] = useState(0)
    const settingsButton = useRef(null)
    const settingsName = settingsLabel(translate,'title')
    const [focus, setFocus] = useState(false)
    const [homeData, setHomeData] = useState({ posts: [], agents: [] })
    const [postId, setPostId] = useState('')
    // Retain the active presentation queue across workbench navigation. The
    // independent local project store never writes back to the source article.
    const studio = useRef({})
    const [studioVisited, setStudioVisited] = useState(module === 'deck')
    const [studioSourceKey, setStudioSourceKey] = useState(0)
    const rootRef = useRef(null)

    // 记住停留的模块：面板卸载（离开插件）后再回来，回到原来的模块。
    useEffect(() => { writeStoredModule(options.storage, module) }, [module])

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
      const onChange = () => {
        if (rootRef.current?.style?.setProperty) applyAppearance(rootRef.current,{...prefs,editorWidth:readingWidth})
      }
      onChange()
      const media = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)') : null
      if (!media?.addEventListener) return undefined
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    }, [prefs,readingWidth])

    // 全屏状态同步到 DOM。
    useEffect(() => {
      if (rootRef.current) requestFullscreen(rootRef.current, focus)
    }, [focus])

    const changeAppearance = patch => {
      const next={...prefs,...patch}
      setPrefs(next)
      setPersisted(storeAppearance(options.storage,next))
    }
    const changeReadingWidth = (next,commit=false) => {
      const value=editorWidth(next)
      setReadingWidth(value)
      if(commit){try{options.storage.setItem('luozhi.width',String(value))}catch{/* Keep the width for this session. */}}
    }
    const resetAppearance=()=>{
      changeAppearance({skin:DEFAULT_SKIN,font:'theme',size:DEFAULT_SIZE})
      changeReadingWidth(DEFAULT_EDITOR_WIDTH,true)
    }
    const go = useCallback((id, sourceId = '') => {
      if (id === 'deck') {
        setStudioVisited(true)
        if (sourceId) {
          studio.current.source = sourceId
          setStudioSourceKey(v => v + 1)
        }
      }
      if (id === 'write') setPostId(sourceId)
      setModule(MODULE_IDS.includes(id) ? id : 'home')
    }, [])
    const Module = modules[module]
    const openNote = useCallback(post => go('write', post.id), [go])

    return h('div', { ref: rootRef, className: 'lz-app', 'data-module': module },
      h('style', null, APP_CSS),
      h('nav', { className: 'lz-rail', 'aria-label': '模块导航' },
        // logo 即主页按钮。
        h('button', { type: 'button', className: 'lz-rail-logo', 'aria-label': '主页', title: '主页', onClick: () => go('home') }, '落'),
        MODULE_IDS.filter((id) => id !== 'home').map((id) => h('button', {
          key: id, type: 'button', className: 'lz-rail-btn',
          'aria-current': module === id ? 'page' : undefined,
          'aria-label': id === 'deck' ? deckName() : MODULE_META[id].label, title: id === 'deck' ? deckName() : MODULE_META[id].label,
          onClick: () => go(id),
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
        h('button', {
          ref: settingsButton, type:'button', className:'lz-rail-btn', 'aria-label':settingsName,
          title:settingsName, 'aria-haspopup':'dialog', 'aria-expanded':settingsOpen,onClick:()=>setSettingsOpen(true),
        },
          h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
            railIcon('settings').map(({ d, key }) => h('path', { key, d }))),
        ),
      ),
      settingsOpen ? h(Settings,{prefs,change:changeAppearance,persisted,readingWidth,changeReadingWidth,onResetAppearance:resetAppearance,
        onClose:()=>{setSettingsOpen(false);settingsButton.current?.focus?.()},
        onModelSaved:kind=>{if(kind==='llm')setModelRevision(n=>n+1)},
      }) : null,
      h('main', { className: 'lz-main' },
        studioVisited && modules.deck ? h('div', { className: 'lz-module', hidden: module !== 'deck' },
          h(ModuleBoundary, { key: studioSourceKey }, h(modules.deck, { module: 'deck', postId, studio: studio.current, onGo: go, modelRevision }))) : null,
        module === 'deck' && modules.deck ? null : h(ModuleBoundary, { key: module },
          module === 'home'
            ? h(HomeView, { ...homeData, onGo: go, onOpen: openNote })
            : Module
              ? h(Module, { module, postId, studio: studio.current, onGo: go, modelRevision })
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

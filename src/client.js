import { createAppShell, readStoredSkin, writeStoredSkin } from './app.js'
import { noteRequest } from './notes.js'
import { createWriteModule } from './modules/write.js'
import { createDeckModule } from './modules/deck.js'
import { createGalleryModule } from './modules/gallery.js'
import { createResearchModule } from './modules/research.js'
import { createAgentsModule } from './modules/agents.js'

// Client half of dsh-tjing-luozhi (落纸 v2) — the unified workbench.
//
// 注册面（与 v0.5 相同，宿主无缝替换）：
//   - `sidebar.panellist` entry `luozhi` — 左侧入口。
//   - `main` keyed panel `luozhi` — 五模块工作台。
//
// v2 结构：app.js 提供图标栏路由（写作/讲稿/图库/调研/Agent）与
// design-tokens 六皮肤；五个模块各自拉取 Host 接口。
// Host 半区（工具 + HTTP 路由）不变。
window.__ModuleLoader__.load({
  // The loader id MUST equal the package name: the Host resolves the client
  // half by package name, so a stale id leaves the module unregistered.
  id: 'dsh-tjing-luozhi',
  factory(require) {
    const React = require('react')

    const NS = 'luozhi'
    const API = '/api/luozhi'

    const zh = {
      'panel.title': '落纸',
      'nav.write': '写作', 'nav.deck': '讲稿', 'nav.gallery': '图库',
      'nav.research': '调研', 'nav.agents': 'Agent',
      'skin.switch': '切换皮肤',
    }
    const en = {
      'panel.title': 'Luo Zhi',
      'nav.write': 'Write', 'nav.deck': 'Deck', 'nav.gallery': 'Gallery',
      'nav.research': 'Research', 'nav.agents': 'Agents',
      'skin.switch': 'Switch skin',
    }

    const storageOrNull = () => {
      try { return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null } catch { return null }
    }

    const api = {
      // noteRequest 带 404/401/403 的中文诊断与 error.status，
      // write 模块的「上次打开失效即清理」依赖 status === 404。
      get: (path) => noteRequest(`${API}${path}`),
      post: (path, body) => noteRequest(`${API}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-luozhi-request': '1' },
        body: JSON.stringify(body),
      }),
    }

    const write = createWriteModule(React, { api, storage: storageOrNull() })
    const deck = createDeckModule(React, { api })
    const gallery = createGalleryModule(React, { api })
    const research = createResearchModule(React, { api })
    const agents = createAgentsModule(React, { api })

    const { AppShell } = createAppShell(React, {
      write: write.WriteModule,
      deck: deck.DeckModule,
      gallery: gallery.GalleryModule,
      research: research.ResearchModule,
      agents: agents.AgentsModule,
    }, { storage: storageOrNull() })

    function PanelIcon() {
      // 落纸 glyph：与 icon.svg 同款「纸 + 笔」——实心文档 + 四条横线，
      // 一支笔斜穿右上角（用留白断开笔与纸的交界），线性描边适配侧栏字重。
      return React.createElement('svg', { viewBox: '-2.5 -2.5 41 41', width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        // 文档
        React.createElement('path', { d: 'M2 3h25v32H2V3Z' }),
        // 四条横线
        React.createElement('path', { d: 'M8 10h10M8 16h12M8 22h15M8 30h15' }),
        // 笔（右上角斜置）
        React.createElement('path', { d: 'M34.5 2.5 27 12l-2.5 3.5-5 2 1.2-3.5 2-3.5 9.3-9.5a1.8 1.8 0 0 1 2.5 1.5Z' }),
      )
    }

    let t = (key) => zh[key] ?? key
    let dictionariesRegistered = false

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        try {
          ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'luozhi: dictionaries')
          t = ctx.locale.bind(NS)
          dictionariesRegistered = true
        } catch {
          // Without the locale service the panel still works in Chinese.
        }
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'luozhi',
          order: 20,
          label: () => t('panel.title'),
        }, PanelIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'luozhi',
        }, AppShell))
      },
    }
  },
})

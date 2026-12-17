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
      // 落纸 glyph：一枚落在纸上的墨点。线性风格与侧栏文字字重匹配。
      return React.createElement('svg', { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('path', { d: 'M5 4.5h11.5L19 7v12.5H5V4.5Z' }),
        React.createElement('path', { d: 'M15 4.5V8h3.5' }),
        React.createElement('path', { d: 'M12 10.5c1.8 0 2.6 1.1 2.6 2.4 0 1.6-1.1 3.1-2.6 3.1s-2.6-1.5-2.6-3.1c0-1.3.8-2.4 2.6-2.4Z' }),
        React.createElement('path', { d: 'M9.5 16.5c.7-.9 1.6-1.5 2.5-1.5s1.8.6 2.5 1.5' }),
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

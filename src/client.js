import { createAppShell } from './app.js'
import { settingsDictionary } from './preferences.js'
import { noteRequest } from './notes.js'
import { createWriteModule } from './modules/write.js'
import { deckDictionary } from './modules/deck.js'
import { createStudioModule } from './modules/studio.js'
import { reportDictionary } from './modules/report-copy.js'
import { createGalleryModule } from './modules/gallery.js'
import { createResearchModule } from './modules/research.js'
import { createAgentsModule } from './modules/agents.js'

// Client half of dsh-tjing-luozhi (落纸 v2) — the unified workbench.
//
// 注册面（与 v0.5 相同，宿主无缝替换）：
//   - `sidebar.panellist` entry `luozhi` — 左侧入口。
//   - `main` keyed panel `luozhi` — 五模块工作台。
//
// v2 结构：app.js 提供图标栏路由（写作/PPT 创作/图库/调研/Agent）与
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
      ...deckDictionary.zh,
      ...reportDictionary.zh,
      'nav.write': '写作', 'nav.deck': 'PPT 创作', 'nav.gallery': '图库',
      'nav.research': '调研', 'nav.agents': 'Agent',
      'studio.works': '我的作品', 'studio.recent': '最近编辑', 'studio.all': '全部作品', 'studio.back': '返回创作',
      'studio.deck': 'PPT 演示', 'studio.report': '讲解稿', 'studio.loading': '正在读取作品库…', 'studio.failed': '读取作品库失败，可重试。',
      'studio.empty': '还没有作品', 'studio.emptyHint': '生成一份 PPT 或讲解稿后，会出现在这里。',
      'studio.find': '搜索作品名称', 'studio.noMatch': '没有匹配的作品', 'studio.chapters': '章',
      ...settingsDictionary.zh,
    }
    const en = {
      'panel.title': 'Luo Zhi',
      ...deckDictionary.en,
      ...reportDictionary.en,
      'nav.write': 'Write', 'nav.deck': 'PPT Studio', 'nav.gallery': 'Gallery',
      'nav.research': 'Research', 'nav.agents': 'Agents',
      'studio.works': 'My works', 'studio.recent': 'Recent', 'studio.all': 'All works', 'studio.back': 'Back to studio',
      'studio.deck': 'Slides', 'studio.report': 'Briefing', 'studio.loading': 'Loading works…', 'studio.failed': 'Could not load works. Retry.',
      'studio.empty': 'No works yet', 'studio.emptyHint': 'Your slides and briefings will appear here.',
      'studio.find': 'Search works', 'studio.noMatch': 'No matching works', 'studio.chapters': 'sections',
      ...settingsDictionary.en,
    }

    const storageOrNull = () => {
      try { return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null } catch { return null }
    }

    const api = {
      // noteRequest 带 404/401/403 的中文诊断与 error.status，
      // write 模块的「上次打开失效即清理」依赖 status === 404。
      get: (path) => noteRequest(`${API}${path}`),
      post: (path, body) => {
        const json = JSON.stringify(body)
        return noteRequest(`${API}${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-luozhi-request': '1' },
          body: json,
          // Let an in-flight small autosave finish when the tab closes.
          keepalive: (path === '/deck/project' || path === '/report/project') && new Blob([json]).size < 60000,
        })
      },
    }

    let t = (key) => zh[key] ?? key
    const translate = key => { const s = t(key); return s && s !== key ? s : zh[key] ?? key }
    const write = createWriteModule(React, { api, storage: storageOrNull(), translate })
    // PPT 创作包含两种产出：逐页演示与长文档讲解稿，生成前由用户选择。
    const studio = createStudioModule(React, { api, translate })
    const gallery = createGalleryModule(React, { api })
    const research = createResearchModule(React, { api, storage: storageOrNull() })
    const agents = createAgentsModule(React, { api })

    const { AppShell } = createAppShell(React, {
      write: write.WriteModule,
      deck: studio.StudioModule,
      gallery: gallery.GalleryModule,
      research: research.ResearchModule,
      agents: agents.AgentsModule,
    }, { storage: storageOrNull(), api, translate })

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

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        try {
          ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'luozhi: dictionaries')
          t = ctx.locale.bind(NS)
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

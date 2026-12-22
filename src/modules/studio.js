// PPT 创作 = 一个入口、两种产出。
//   slides → 逐页演示（大纲 → 版式 → PPTX / 翻页 HTML）
//   report → 长文档讲解稿（章节 → 内容块 → 单文件 HTML）
// PPT 创作的「写要求」页直接选产出：直接生成 PPT，或「生成 HTML」。
// 「生成 HTML」用同一条要求进入讲解稿（长文档）编辑器。
// 各自保留自己的会话队列，切换类型不会丢掉另一边已经保存的内容。
import { createDeckModule, deckDictionary } from './deck.js'
import { createReportModule } from './report.js'
import { DECK_CSS } from './deck-css.js'
import { resumeDraft } from './deck-session.js'

export function createStudioModule(React, { api, translate }) {
  const deck = createDeckModule(React, { api, translate })
  const report = createReportModule(React, { api, translate })
  const { useEffect, useState } = React
  const h = React.createElement
  const label = key => translate?.(`studio.${key}`) ?? ({
    works: '我的作品', recent: '最近编辑', all: '全部作品', back: '返回创作',
    deck: 'PPT 演示', report: '讲解稿', loading: '正在读取作品库…', failed: '读取作品库失败，可重试。',
    empty: '还没有作品', emptyHint: '生成一份 PPT 或讲解稿后，会出现在这里。',
    find: '搜索作品名称', noMatch: '没有匹配的作品', chapters: '章',
  }[key] || key)

  const tr = key => translate?.(`ppt.${key}`) ?? deckDictionary.zh[`ppt.${key}`]
  function StudioLibrary({ compact = false, onShowAll, onOpen, refreshKey = 0, busy, disabled, error }) {
    const [state, setState] = useState({ loading: true, failed: false, projects: [] })
    const [attempt, retry] = useState(0)
    const [target, setTarget] = useState(null)
    const [query, setQuery] = useState('')
    useEffect(() => {
      let stop = false
      setState(s => ({ ...s, loading: true, failed: false }))
      Promise.all([
        api.get('/deck/projects').then(v => (v.projects || []).map(p => ({ ...p, kind: 'slides' }))),
        api.get('/report/projects').then(v => (v.projects || []).map(p => ({ ...p, kind: 'report' }))),
      ]).then(([decks, reports]) => {
        if (stop) return
        setState({ loading: false, failed: false, projects: [...decks, ...reports].sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || ''))) })
      }).catch(() => { if (!stop) setState(s => ({ ...s, loading: false, failed: true })) })
      return () => { stop = true }
    }, [refreshKey, attempt])
    const projects = compact ? state.projects.slice(0, 3) : state.projects.filter(p => p.title.toLowerCase().includes(query.trim().toLowerCase()))
    const button = (text, onClick) => h('button', { type: 'button', className: 'ld-link', onClick, disabled: busy || disabled }, text)
    return h('section', { className: compact ? 'ld-recent' : 'ld-projects' },
      h('div', { className: 'ld-line ld-between' }, h('h2', null, label('works')),
        compact ? button(label('all'), onShowAll) : h('input', { type: 'search', value: query, placeholder: label('find'), 'aria-label': label('find'), onChange: e => setQuery(e.target.value) })),
      error ? h('div', { className: 'ld-msg ld-error', role: 'alert' }, error) : null,
      state.failed ? h('div', { className: 'ld-msg', role: 'alert' }, label('failed'), button(tr('retry'), () => retry(v => v + 1))) :
        state.loading ? h('p', { className: 'ld-small', role: 'status' }, label('loading')) :
          !projects.length ? h('div', { className: 'ld-empty' }, h('h3', null, label(query.trim() ? 'noMatch' : 'empty')), query.trim() ? null : h('p', null, label('emptyHint'))) : null,
      target ? h('div', { className: 'ld-msg ld-line', role: 'alert' }, h('strong', null, target.title), tr('trashConfirm'),
        button(tr('cancel'), () => setTarget(null)), button(tr('trash'), () => { onOpen(target, 'trash'); setTarget(null) })) : null,
      h('div', { className: 'ld-project-grid' }, projects.map(p => {
        const when = p.updated ? new Date(p.updated).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
        const type = label(p.kind === 'report' ? 'report' : 'deck')
        const total = p.total ? `${p.total} ${p.kind === 'report' ? label('chapters') : tr('page')}` : tr('draftOnly')
        return h('article', { key: `${p.kind}:${p.projectId}` },
          h('button', { type: 'button', className: 'ld-project-card', onClick: () => onOpen(p), disabled: state.loading || busy || disabled, 'aria-label': `${tr('open')} · ${p.title} · ${type}` },
            h('span', { className: 'ld-style-art' }, p.cover ? h(deck.Art, { slide: p.cover, design: p.design, total: p.total, decorative: true }) : h('span', { className: 'ld-paper' }, type)),
            h('strong', null, p.title), h('span', { className: 'ld-small' }, [type, total, when].filter(Boolean).join(' · '))),
          !compact ? h('div', { className: 'ld-line' }, button(tr('duplicate'), () => onOpen(p, 'copy')), button(tr('trash'), () => setTarget(p))) : null)
      })))
  }

  function StudioModule(props = {}) {
    const studio = props.studio || {}
    // 从写作页「做成 PPT」来时，无论上次停在哪种类型，都切到演示写要求。
    const [kind, setKind] = useState(() => (studio.source ? 'slides' : studio.kind === 'report' ? 'report' : 'slides'))
    // 两种类型的会话各占一格，都挂在 AppShell 的 studio ref 上，切换模块再回来仍在。
    const stores = studio.stores || (studio.stores = { slides: {}, report: {} })
    const deckStore = stores.slides, reportStore = stores.report
    const [libraryOpen, setLibraryOpen] = useState(false)
    const [libraryVersion, setLibraryVersion] = useState(0)
    const [editorKey, setEditorKey] = useState(0)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const lock = React.useRef(false)
    // 写作页「做成 PPT」按原路径把 source 交给演示会话。
    if (studio.source) { deckStore.source = studio.source; studio.source = ''; studio.kind = 'slides' }

    const switchKind = (next, seed, pendingProject) => {
      if (next === kind && !seed && !pendingProject) return
      const target = next === 'report' ? reportStore : deckStore
      if (seed || pendingProject) {
        target.session = null
        target.seed = seed || null
        target.pendingProject = pendingProject || null
        setEditorKey(v => v + 1)
      }
      studio.kind = next
      setKind(next)
      setLibraryOpen(false)
    }

    const run = async (work, failure) => {
      if (lock.current) return
      lock.current = true
      setBusy(true)
      setError('')
      try {
        await work()
      } catch (e) { setError(e?.message || failure) }
      finally { lock.current = false; setBusy(false) }
    }
    const flush = async store => {
      if (store.session?.flush && !await store.session.flush()) throw new Error(store.session.error?.message || tr('failed'))
    }
    const showLibrary = () => run(async () => { await flush(stores[kind]); setLibraryOpen(true) }, label('failed'))
    const openProject = (entry, op) => run(async () => {
      const target = stores[entry.kind]
      await flush(stores[kind])
      if (target !== stores[kind]) await flush(target)
      const route = entry.kind === 'report' ? '/report' : '/deck'
      if (op === 'trash') {
        await api.post(`${route}/trash`, { projectId: entry.projectId, revision: entry.revision })
        if (target.session?.projectId === entry.projectId) target.session = null
        setLibraryVersion(v => v + 1)
        return
      }
      let { project } = await api.get(`${route}/project?projectId=${encodeURIComponent(entry.projectId)}`)
      const draft = entry.kind === 'report' ? resumeDraft(project.draft, d => d?.report?.sections?.length > 0, 'edit') : resumeDraft(project.draft)
      if (op === 'copy') ({ project } = await api.post(`${route}/project`, { draft: { ...draft, name: `${project.title.slice(0, 80)} · ${tr('copy')}` } }))
      else {
        const current = target.session
        const result = current?.projectId === project.projectId && current.revision === project.revision ? current.data.result : null
        project = { ...project, draft: { ...draft, ...(result ? { result } : {}) } }
      }
      switchKind(entry.kind, null, project)
    }, label('failed'))
    const list = { onOpen: openProject, refreshKey: libraryVersion, busy, error }
    const recentNode = (disabled, revision) => h(StudioLibrary, { ...list, refreshKey: revision, error: '', compact: true, onShowAll: showLibrary, disabled })
    if (libraryOpen) return h('div', { className: 'lz-deck', 'data-step': 'library' }, h('style', null, DECK_CSS),
      h('div', { className: 'ld-bar' }, h('div', { className: 'ld-mark' }, tr('title')),
        h('button', { type: 'button', className: 'ld-link', disabled: busy, onClick: () => { setError(''); setLibraryOpen(false) } }, label('back'))),
      h('div', { className: 'ld-scroll' }, h(StudioLibrary, list)))

    const shared = { ...props, key: editorKey, onOpenLibrary: showLibrary, recentNode, libraryLabel: label('works'), hideLibrary: true, libraryBusy: busy, libraryError: error }

    if (kind === 'report') {
      return h(report.ReportModule, { ...shared, studio: reportStore, onBackToSlides: () => { setError(''); switchKind('slides') } })
    }
    return h(deck.DeckModule, {
      ...shared,
      studio: deckStore,
      onSeedReport: (seed, pendingProject) => switchKind('report', seed, pendingProject),
    })
  }

  return { StudioModule }
}

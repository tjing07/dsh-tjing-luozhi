// 落纸 v2 讲稿模块：胶片流 + 预览画布 + 主题切换。
//
// 数据来自 Host 的 GET /api/luozhi/deck（planDeck 大纲 + 逐页 HTML），
// 保存走 POST /api/luozhi/deck/save（整份文档写 variants/deck.html）。
// 幻灯是派生视图：唯一事实源仍是 post.md，改文章后重新生成即可。
// 主题复用 render.js 八套（墨/雾/纸/玉/靛/朱/紫/琥珀）。

export const DECK_THEMES = [
  { id: 'ink', label: '墨' },
  { id: 'mist', label: '雾' },
  { id: 'paper', label: '纸' },
  { id: 'jade', label: '玉' },
  { id: 'indigo', label: '靛蓝' },
  { id: 'vermilion', label: '朱红' },
  { id: 'violet', label: '紫罗兰' },
  { id: 'amber', label: '琥珀' },
]

export const DECK_CSS = `
.lz-deck{flex:1;min-height:0;display:grid;grid-template-columns:200px minmax(0,1fr) 264px;min-width:0}
.lz-deck-strip{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--lz-separator-soft);background:var(--lz-bg)}
.lz-deck-strip-head{display:flex;align-items:baseline;gap:8px;padding:16px 14px 8px}
.lz-deck-strip-head b{font-size:15px;font-weight:700}
.lz-deck-strip-head .n{font-size:11px;color:var(--lz-label-3);font-variant-numeric:tabular-nums}
.lz-deck-film{flex:1;min-height:0;overflow:auto;padding:0 10px 10px}
.lz-deck-card{position:relative;width:100%;display:flex;gap:9px;align-items:center;border:1px solid var(--lz-separator-soft);border-radius:11px;padding:8px;cursor:pointer;margin-bottom:8px;background:var(--lz-bg-cell)}
.lz-deck-card:hover{border-color:var(--lz-separator)}
.lz-deck-card[data-active="true"]{border-color:var(--lz-accent);background:var(--lz-accent-soft)}
.lz-deck-card .no{width:22px;height:22px;border-radius:6px;background:var(--lz-fill-2);display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--lz-label-2);flex:none;font-variant-numeric:tabular-nums}
.lz-deck-card[data-active="true"] .no{background:var(--lz-accent);color:var(--lz-bg-cell)}
.lz-deck-card .tt{font-size:12px;font-weight:600;color:var(--lz-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lz-deck-card .kd{font-size:10px;color:var(--lz-label-3);margin-top:1px}
.lz-deck-strip-foot{padding:10px 14px;border-top:1px solid var(--lz-separator-soft)}
.lz-deck-stage{display:flex;flex-direction:column;min-width:0;min-height:0;position:relative;background:var(--lz-bg-sunken)}
.lz-deck-bar{flex:0 0 52px;display:flex;align-items:center;gap:8px;padding:0 18px;position:absolute;top:0;left:0;right:0;z-index:5;
  background:var(--lz-glass);backdrop-filter:blur(24px) saturate(170%);-webkit-backdrop-filter:blur(24px) saturate(170%);
  border-bottom:1px solid var(--lz-separator-soft)}
.lz-deck-bar .crumb{font-size:14px;font-weight:700;color:var(--lz-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:34%}
.lz-deck-bar .sp{flex:1}
.lz-deck-bar select{border:1px solid var(--lz-separator);border-radius:9px;background:var(--lz-bg-cell);color:var(--lz-label);font:inherit;font-size:12.5px;padding:6px 10px;min-height:34px}
.lz-deck-canvas{flex:1;min-height:0;overflow:auto;padding:60px 24px 40px;display:flex;align-items:center;justify-content:center}
.lz-deck-canvas .frame{width:min(100%,880px);border-radius:8px;overflow:hidden;box-shadow:0 16px 48px rgba(0,0,0,.28);transform:scale(var(--deck-scale,1));transform-origin:top center}
.lz-deck-canvas .frame iframe{width:960px;height:540px;border:0;display:block;transform-origin:top left;transform:scale(calc(var(--deck-frame,0.9)))}
.lz-deck-insp{overflow:auto;border-left:1px solid var(--lz-separator-soft);padding:16px;background:var(--lz-bg)}
.lz-deck-insp h4{font-size:13px;font-weight:700;margin:0 0 12px;color:var(--lz-label)}
.lz-deck-themes{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:20px}
.lz-deck-theme{border:1px solid var(--lz-separator);border-radius:10px;padding:8px 0;text-align:center;font-size:12px;cursor:pointer;background:var(--lz-bg-cell);color:var(--lz-label-2)}
.lz-deck-theme:hover{border-color:var(--lz-separator);color:var(--lz-label)}
.lz-deck-theme[data-active="true"]{border-color:var(--lz-accent);background:var(--lz-accent-soft);color:var(--lz-accent-text);font-weight:600}
.lz-deck-insp .sec{font-size:12px;color:var(--lz-label-2);padding:0 2px 8px;letter-spacing:.03em}
.lz-deck-list{background:var(--lz-bg-cell);border-radius:12px;overflow:hidden;margin-bottom:20px;border:1px solid var(--lz-separator-soft)}
.lz-deck-row{position:relative;display:flex;align-items:center;gap:11px;min-height:44px;padding:9px 13px;border:0;background:none;width:100%;text-align:left;font:inherit;cursor:pointer}
.lz-deck-row + .lz-deck-row::before{content:"";position:absolute;top:0;left:13px;right:0;height:1px;background:var(--lz-separator-soft)}
.lz-deck-row:hover{background:var(--lz-fill-2)}
.lz-deck-row .tx{font-size:13.5px;font-weight:600;color:var(--lz-label)}
.lz-deck-row .sub{font-size:11px;color:var(--lz-label-2);margin-top:1px}
.lz-deck-row .chev{margin-left:auto;color:var(--lz-label-3);font-size:13px}
.lz-deck-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:var(--lz-label-3);padding:24px;text-align:center}
.lz-deck-empty h3{font-size:15px;font-weight:600;color:var(--lz-label-2);margin:0}
.lz-deck-empty p{font-size:12.5px;margin:0;line-height:1.8;max-width:320px}
.lz-deck-status{flex:0 0 30px;display:flex;align-items:center;gap:14px;padding:0 18px;position:absolute;bottom:0;left:0;right:0;z-index:5;
  background:var(--lz-glass);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);
  border-top:1px solid var(--lz-separator-soft);font-size:11px;color:var(--lz-label-2)}
.lz-deck-status .r{margin-left:auto}
@media (prefers-reduced-transparency: reduce){.lz-deck-bar,.lz-deck-status{backdrop-filter:none;-webkit-backdrop-filter:none;background:var(--lz-bg-cell)}}
@media (max-width: 1100px){.lz-deck{grid-template-columns:180px minmax(0,1fr)}.lz-deck-insp{display:none}}
@media (max-width: 760px){.lz-deck{grid-template-columns:minmax(0,1fr)}.lz-deck-strip{display:none}}
`

/** 幻灯类型的中文标签。 */
const KIND_LABELS = {
  title: '封面', section: '章节', subsection: '小节', bullets: '要点',
  quote: '引言', image: '图片', code: '代码', table: '表格', closing: '结束',
}

/**
 * 讲稿模块工厂。
 * @param {object} React - 宿主 React。
 * @param {object} deps - { api: { get, post } }。
 */
export function createDeckModule(React, deps) {
  const { useState, useEffect, useCallback, useRef } = React
  const h = React.createElement
  const { api } = deps

  /** 已加载数据的视图：DeckModule 负责拉数据，DeckView 只管渲染（可独立测试）。 */
  function DeckView({ deck, active = 0, theme = 'ink', notice = '', saving = false, posts = [], postId = '', onActive, onTheme, onSave, onPost }) {
    const slides = deck?.slides ?? []
    const current = slides[active]
    const kindLabel = KIND_LABELS[current?.kind] ?? current?.kind ?? ''
    const setActive = (index) => onActive?.(index)
    const currentPost = posts.find((p) => p.id === postId)

    return h('div', { className: 'lz-deck' },
      h('style', null, DECK_CSS),
      // 胶片流
      h('aside', { className: 'lz-deck-strip', 'aria-label': '幻灯列表' },
        h('div', { className: 'lz-deck-strip-head' },
          h('b', null, '幻灯'), h('span', { className: 'n' }, String(slides.length)),
          posts.length ? h('select', {
            value: postId, onChange: (e) => onPost?.(e.target.value),
            style: { border: '1px solid var(--lz-separator-soft)', borderRadius: 8, background: 'var(--lz-bg)', color: 'var(--lz-label)', fontSize: 11.5, padding: '4px 6px', maxWidth: 150, marginLeft: 'auto' },
            'aria-label': '切换文章',
            title: currentPost?.title ?? '切换文章',
          },
            posts.map((p) => h('option', { key: p.id, value: p.id }, p.title || '未命名')),
          ) : null,
        ),
        h('div', { className: 'lz-deck-film', role: 'listbox', 'aria-label': '幻灯' },
          slides.map((slide, index) => h('button', {
            key: index, type: 'button', className: 'lz-deck-card', role: 'option',
            'aria-selected': String(index === active), 'data-active': String(index === active),
            onClick: () => setActive(index),
          },
            h('span', { className: 'no' }, String(index + 1)),
            h('span', null,
              h('span', { className: 'tt', style: { display: 'block' } }, slide.title || slide.quote?.slice(0, 20) || slide.code?.split('\n')[0] || '…'),
              h('span', { className: 'kd', style: { display: 'block' } }, KIND_LABELS[slide.kind] ?? slide.kind),
            ),
          )),
        ),
        h('div', { className: 'lz-deck-strip-foot' },
          h('button', {
            className: 'lz-btn lz-btn--prominent', type: 'button', style: { width: '100%' }, onClick: onSave, disabled: saving,
          }, saving ? '导出中…' : '导出讲稿 HTML'),
        ),
      ),
      // 预览画布：iframe srcdoc 承载逐页 HTML（样式内联，安全隔离）
      h('div', { className: 'lz-deck-stage' },
        h('div', { className: 'lz-deck-bar' },
          h('span', { className: 'crumb' }, deck.meta?.title || '讲稿'),
          h('span', { style: { fontSize: '11px', color: 'var(--lz-label-3)', whiteSpace: 'nowrap' } }, '左侧选页 · 右侧换主题 · 下方导出 HTML'),
          h('span', { className: 'sp' }),
          h('button', {
            className: 'lz-btn lz-btn--tinted', type: 'button',
          onClick: () => setActive(Math.max(0, active - 1)), disabled: active === 0,
          }, '‹ 上一页'),
          h('span', { style: { fontSize: '12px', color: 'var(--lz-label-2)', fontVariantNumeric: 'tabular-nums' } }, `${active + 1} / ${slides.length}`),
          h('button', {
            className: 'lz-btn lz-btn--tinted', type: 'button',
            onClick: () => setActive(Math.min(slides.length - 1, active + 1)), disabled: active >= slides.length - 1,
          }, '下一页 ›'),
        ),
        h('div', { className: 'lz-deck-canvas' },
          h('div', { className: 'frame' },
            h('iframe', {
              title: `幻灯 ${active + 1}`,
              srcDoc: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;overflow:hidden}</style></head><body>${deck.html?.[active] ?? ''}</body></html>`,
              sandbox: 'allow-same-origin',
            }),
          ),
        ),
        h('div', { className: 'lz-deck-status', role: 'status' },
          h('span', null, notice || kindLabel),
          h('span', { className: 'r' }, '16:9 · 960×540'),
        ),
      ),
      // 检查器：主题 + 幻灯信息
      h('aside', { className: 'lz-deck-insp', 'aria-label': '讲稿检查器' },
        h('h4', null, '检查器'),
        h('div', { className: 'sec' }, '主题'),
        h('div', { className: 'lz-deck-themes', role: 'group', 'aria-label': '讲稿主题' },
          DECK_THEMES.map(({ id, label }) => h('button', {
            key: id, type: 'button', className: 'lz-deck-theme', 'aria-pressed': String(theme === id),
            'data-active': String(theme === id), onClick: () => onTheme?.(id),
          }, label)),
        ),
        h('div', { className: 'sec' }, '本页'),
        h('div', { className: 'lz-deck-list' },
          h('div', { className: 'lz-deck-row' },
            h('span', null, h('span', { className: 'tx' }, kindLabel), h('br'), h('span', { className: 'sub' }, `第 ${active + 1} 页，共 ${slides.length} 页`)),
            h('span', { className: 'chev' }, '›'),
          ),
          h('button', { className: 'lz-deck-row', type: 'button', onClick: onSave },
            h('span', null, h('span', { className: 'tx' }, '导出 HTML'), h('br'), h('span', { className: 'sub' }, '写进 variants/deck.html')),
            h('span', { className: 'chev' }, '›'),
          ),
        ),
        h('div', { className: 'sec' }, '构成'),
        h('div', { className: 'lz-deck-list' },
          Object.entries(deck.meta?.byKind ?? {}).map(([kind, count]) => h('div', {
            key: kind, className: 'lz-deck-row', style: { cursor: 'default' },
          },
            h('span', null, h('span', { className: 'tx' }, KIND_LABELS[kind] ?? kind), h('br'), h('span', { className: 'sub' }, '幻灯类型')),
            h('span', { className: 'chev', style: { color: 'var(--lz-label-2)', fontVariantNumeric: 'tabular-nums' } }, String(count)),
          )),
        ),
      ),
    )
  }

  /** 数据加载壳：拉 /posts 与 /deck，状态就绪后交给 DeckView。 */
  function DeckModule({ post: initialPost }) {
    const [posts, setPosts] = useState([])
    const [postId, setPostId] = useState(initialPost?.id ?? '')
    const [theme, setTheme] = useState('ink')
    const [deck, setDeck] = useState(null)
    const [active, setActive] = useState(0)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [saving, setSaving] = useState(false)
    const alive = useRef(true)

    useEffect(() => {
      alive.current = true
      return () => { alive.current = false }
    }, [])

    useEffect(() => {
      api.get('/posts').then((data) => {
        if (alive.current) {
          setPosts((data.posts || []).slice(0, 30))
          if (!postId && data.posts?.length) setPostId(data.posts[0].id)
        }
      }).catch((caught) => { if (alive.current) setError(String(caught?.message ?? caught)) })
    }, [])

    useEffect(() => {
      if (!postId) return undefined
      let cancelled = false
      setError('')
      api.get(`/deck?id=${encodeURIComponent(postId)}&theme=${encodeURIComponent(theme)}`).then((data) => {
        if (!cancelled && alive.current) { setDeck(data); setActive(0) }
      }).catch((caught) => {
        if (!cancelled && alive.current) setError(String(caught?.message ?? caught))
      })
      return () => { cancelled = true }
    }, [postId, theme])

    const saveDeck = useCallback(async () => {
      if (!postId) return
      setSaving(true)
      setNotice('')
      try {
        const result = await api.post('/deck/save', { id: postId, theme, slideNumber: true })
        if (alive.current) setNotice(`已导出 ${result.total} 页 → ${result.path}`)
      } catch (caught) {
        if (alive.current) setNotice(`导出失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setSaving(false)
      }
    }, [postId, theme])

    if (error) {
      return h('div', { className: 'lz-deck-empty' },
        h('style', null, DECK_CSS),
        h('h3', null, '讲稿读取失败'),
        h('p', null, error),
        h('button', {
          type: 'button', className: 'lz-btn lz-btn--tinted', onClick: () => setError(''),
        }, '重试'),
      )
    }
    if (!deck) {
      return h('div', { className: 'lz-deck-empty' },
        h('style', null, DECK_CSS),
        h('h3', null, '正在生成讲稿…'),
        h('p', null, postId ? '从 Markdown 结构推导幻灯大纲' : '先写一篇文章，再来生成讲稿'),
        posts.length ? h('div', { style: { marginTop: 18, display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center' } },
          h('span', { style: { fontSize: 12, color: 'var(--lz-label-3)' } }, '选择文章：'),
          h('select', {
            value: postId, onChange: (e) => setPostId(e.target.value),
            style: { border: '1px solid var(--lz-separator)', borderRadius: 9, background: 'var(--lz-bg-cell)', color: 'var(--lz-label)', padding: '7px 10px', fontSize: 13 },
            'aria-label': '选择要生成讲稿的文章',
          },
            posts.map((p) => h('option', { key: p.id, value: p.id }, `${p.title}（${p.chars ?? '?'} 字）`)),
          ),
        ) : null,
      )
    }
    return h(DeckView, {
      deck, active, theme, notice, saving, posts, postId,
      onActive: setActive, onTheme: setTheme, onSave: saveDeck, onPost: setPostId,
    })
  }

  return { DeckModule, DeckView, DECK_THEMES, KIND_LABELS }
}

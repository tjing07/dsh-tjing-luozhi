// 落纸 v2 图库模块：图位规划 + 风格选择 + 生成 + 入库浏览。
//
// 数据与能力全部来自 Host 现成接口（lib/images.js）：
//   GET  /images/plan?id=&style=  → planImages 大纲（封面 + 带锚点小节插图）
//   GET  /asset?id=&name=         → 图片字节（引用时用 <img src>)
//   POST /images/generate         → 生图（提示词来自图位规划）
//   POST /images/cover            → 离线 SVG 封面
//   POST /images/insert           → 把已落盘图片写回正文
// 风格四选（editorial / minimal-flat / warm-film / tech-diagram）与
// VISUAL_STYLES 一致；图位规划随风格即时重算。

import { uiStyles } from '../appearance.js'

export const GALLERY_CSS = uiStyles(`
.lz-gallery{flex:1;min-height:0;display:grid;grid-template-columns:280px minmax(0,1fr);min-width:0}
.lz-gallery-side{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--lz-separator-soft);background:var(--lz-bg)}
.lz-gallery-side-head{padding:16px 16px 10px}
.lz-gallery-side-head b{font-size:15px;font-weight:700}
.lz-gallery-side-head .n{font-size:11px;color:var(--lz-label-3);margin-left:8px}
.lz-gallery-postlist{flex:1;min-height:0;overflow:auto;padding:0 10px 10px}
.lz-gallery-post{width:100%;border:0;background:none;text-align:left;font:inherit;padding:9px 12px;border-radius:11px;cursor:pointer;margin-bottom:2px}
.lz-gallery-post:hover{background:var(--lz-fill-2)}
.lz-gallery-post[data-active="true"]{background:var(--lz-accent-soft)}
.lz-gallery-post .t{font-size:13px;font-weight:600;color:var(--lz-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lz-gallery-post[data-active="true"] .t{color:var(--lz-accent-text)}
.lz-gallery-styles{padding:12px 14px;border-top:1px solid var(--lz-separator-soft)}
.lz-gallery-styles .lbl{font-size:11px;color:var(--lz-label-2);letter-spacing:.03em;margin-bottom:8px}
.lz-gallery-style{position:relative;display:flex;gap:10px;align-items:flex-start;width:100%;border:1px solid var(--lz-separator);border-radius:11px;padding:9px 11px;margin-bottom:7px;cursor:pointer;background:var(--lz-bg-cell);text-align:left;font:inherit}
.lz-gallery-style:hover{border-color:var(--lz-separator)}
.lz-gallery-style[data-active="true"]{border-color:var(--lz-accent);background:var(--lz-accent-soft)}
.lz-gallery-style .sw{width:34px;height:34px;border-radius:8px;flex:none;background:var(--lz-fill-2)}
.lz-gallery-style .tx{font-size:12.5px;font-weight:600;color:var(--lz-label)}
.lz-gallery-style .ds{font-size:10.5px;color:var(--lz-label-2);margin-top:2px;line-height:1.5}
.lz-gallery-main{display:flex;flex-direction:column;min-width:0;min-height:0;position:relative;background:var(--lz-bg-cell)}
.lz-gallery-bar{flex:0 0 52px;display:flex;align-items:center;gap:10px;padding:0 18px;position:absolute;top:0;left:0;right:0;z-index:5;
  background:var(--lz-glass);backdrop-filter:blur(24px) saturate(170%);-webkit-backdrop-filter:blur(24px) saturate(170%);
  border-bottom:1px solid var(--lz-separator-soft)}
.lz-gallery-bar .crumb{font-size:14px;font-weight:700;color:var(--lz-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:40%}
.lz-gallery-bar .sp{flex:1}
.lz-gallery-scroll{flex:1;min-height:0;overflow:auto;padding:64px 26px 30px}
.lz-gallery-slots{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px}
.lz-gallery-slot{border:1px solid var(--lz-separator-soft);border-radius:13px;overflow:hidden;background:var(--lz-bg);display:flex;flex-direction:column}
.lz-gallery-slot[data-role="cover"]{grid-column:span 2}
.lz-gallery-slot .ph{position:relative;height:150px;background:var(--lz-bg-sunken);display:flex;align-items:center;justify-content:center;color:var(--lz-label-3);font-size:11px;font-variant-numeric:tabular-nums}
.lz-gallery-slot[data-role="cover"] .ph{height:190px}
.lz-gallery-slot .ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.lz-gallery-slot .ph .badge{position:absolute;top:10px;left:10px;font-size:10px;padding:2px 9px;border-radius:99px;background:var(--lz-glass);color:var(--lz-label);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.lz-gallery-slot .bd{padding:11px 13px}
.lz-gallery-slot .rt{font-size:12.5px;font-weight:600;color:var(--lz-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lz-gallery-slot .rm{font-size:10.5px;color:var(--lz-label-2);margin-top:2px;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.lz-gallery-slot .ops{display:flex;gap:7px;margin-top:9px}
.lz-gallery-slot .ops .lz-btn{min-height:30px;padding:0 12px;font-size:12px}
.lz-gallery-status{flex:0 0 30px;display:flex;align-items:center;gap:14px;padding:0 18px;position:absolute;bottom:0;left:0;right:0;z-index:5;
  background:var(--lz-glass);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);
  border-top:1px solid var(--lz-separator-soft);font-size:11px;color:var(--lz-label-2)}
.lz-gallery-status .r{margin-left:auto}
.lz-gallery-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:var(--lz-label-3);padding:24px;text-align:center}
.lz-gallery-empty h3{font-size:15px;font-weight:600;color:var(--lz-label-2);margin:0}
.lz-gallery-empty p{font-size:12.5px;margin:0;line-height:1.8;max-width:320px}
.lz-gallery-busy{width:22px;height:22px;border:2.5px solid var(--lz-fill);border-top-color:var(--lz-accent);border-radius:50%;animation:lz-spin 1s linear infinite}
@keyframes lz-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){.lz-gallery-busy{animation-duration:2s}}
@media (prefers-reduced-transparency: reduce){.lz-gallery-bar,.lz-gallery-status{backdrop-filter:none;-webkit-backdrop-filter:none;background:var(--lz-bg-cell)}}
@media (max-width: 900px){.lz-gallery{grid-template-columns:minmax(0,1fr)}.lz-gallery-side{display:none}.lz-gallery-slot[data-role="cover"]{grid-column:span 1}}
`)

/** 风格色卡（展示用小色块，取自各风格描述的主观印象色）。 */
export const STYLE_SWATCHES = {
  editorial: 'linear-gradient(135deg,#b8c5d1,#4a5568)',
  'minimal-flat': 'linear-gradient(135deg,#f0f2f5,#9aa3b8)',
  'warm-film': 'linear-gradient(135deg,#e8d5b5,#8a6a4a)',
  'tech-diagram': 'linear-gradient(135deg,#c9e4f0,#3a6b85)',
}

/**
 * 图库模块工厂。
 * @param {object} React - 宿主 React。
 * @param {object} deps - { api: { get, post } }。
 */
export function createGalleryModule(React, deps) {
  const { useState, useEffect, useCallback, useRef } = React
  const h = React.createElement
  const { api } = deps

  /** 已加载数据的视图（可独立测试）。 */
  function GalleryView({ plan, postId, styleId, notice = '', busy = '', onStyle, onGenerate, onInsert, generated = {} }) {
    const slots = plan?.slots ?? []
    const styleLabel = plan?.style ?? styleId
    return h('div', { className: 'lz-gallery' },
      h('style', null, GALLERY_CSS),
      h('aside', { className: 'lz-gallery-side', 'aria-label': '图片风格' },
        h('div', { className: 'lz-gallery-side-head' },
          h('b', null, '图库'), h('span', { className: 'n' }, `${slots.length} 个图位`),
        ),
        h('div', { className: 'lz-gallery-postlist', role: 'list', 'aria-label': '图位清单' },
          slots.map((slot) => h('button', {
            key: slot.id, type: 'button', className: 'lz-gallery-post', role: 'listitem',
            'aria-pressed': String(generated[slot.id] !== undefined),
          },
            h('span', { className: 't' }, `${slot.role === 'cover' ? '封面' : '插图'} · ${slot.anchorHeading || '3:2'}`),
          )),
        ),
        h('div', { className: 'lz-gallery-styles' },
          h('div', { className: 'lbl' }, '全文配图画风'),
          Object.entries(plan?.styles ?? {}).map(([id, meta]) => h('button', {
            key: id, type: 'button', className: 'lz-gallery-style',
            'data-active': String(id === styleLabel), 'aria-pressed': String(id === styleLabel),
            onClick: () => onStyle?.(id),
          },
            h('span', { className: 'sw', style: { background: STYLE_SWATCHES[id] ?? 'var(--lz-fill-2)' }, 'aria-hidden': true }),
            h('span', null,
              h('span', { className: 'tx', style: { display: 'block' } }, meta.label),
              h('span', { className: 'ds', style: { display: 'block' } }, meta.desc),
            ),
          )),
        ),
      ),
      h('div', { className: 'lz-gallery-main' },
        h('div', { className: 'lz-gallery-bar' },
          h('span', { className: 'crumb' }, plan?.title ?? '图库'),
          h('span', { className: 'sp' }),
          busy ? h('span', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '.86em', color: 'var(--lz-label-2)' } },
            h('span', { className: 'lz-gallery-busy', 'aria-hidden': true }), busy) : null,
        ),
        h('div', { className: 'lz-gallery-scroll' },
          h('div', { className: 'lz-gallery-slots' },
            slots.map((slot) => {
              const img = generated[slot.id]
              return h('div', { key: slot.id, className: 'lz-gallery-slot', 'data-role': slot.role },
                h('div', { className: 'ph' },
                  img
                    ? h('img', { src: `/api/luozhi/asset?id=${encodeURIComponent(postId)}&name=${encodeURIComponent(img.name)}`, alt: slot.caption })
                    : h('span', null, slot.ratio),
                  h('span', { className: 'badge' }, slot.role === 'cover' ? '封面' : '插图'),
                ),
                h('div', { className: 'bd' },
                  h('div', { className: 'rt' }, slot.anchorHeading ? `「${slot.anchorHeading}」` : '文章封面'),
                  h('div', { className: 'rm' }, slot.caption),
                  h('div', { className: 'ops' },
                    img
                      ? h('button', { className: 'lz-btn lz-btn--tinted', type: 'button', onClick: () => onInsert?.(slot) }, '插入正文')
                      : h('button', { className: 'lz-btn lz-btn--prominent', type: 'button', disabled: Boolean(busy), onClick: () => onGenerate?.(slot) }, '生成'),
                  ),
                ),
              )
            }),
          ),
        ),
        h('div', { className: 'lz-gallery-status', role: 'status' },
          h('span', null, notice || `${slots.length} 个图位 · ${styleLabel} 画风`),
          h('span', { className: 'r' }, '本地附件 · assets/'),
        ),
      ),
    )
  }

  /** 数据加载壳。 */
  function GalleryModule({ post: initialPost }) {
    const [posts, setPosts] = useState([])
    const [postId, setPostId] = useState(initialPost?.id ?? '')
    const [styleId, setStyleId] = useState('')
    const [plan, setPlan] = useState(null)
    const [generated, setGenerated] = useState({})
    const [busy, setBusy] = useState('')
    const [notice, setNotice] = useState('')
    const [error, setError] = useState('')
    const alive = useRef(true)

    useEffect(() => {
      alive.current = true
      return () => { alive.current = false }
    }, [])

    useEffect(() => {
      api.get('/posts').then((data) => {
        if (alive.current) {
          const list = (data.posts || []).slice(0, 30)
          setPosts(list)
          if (!postId && list.length) setPostId(list[0].id)
        }
      }).catch((caught) => { if (alive.current) setError(String(caught?.message ?? caught)) })
    }, [])

    useEffect(() => {
      if (!postId) return undefined
      let cancelled = false
      setError('')
      const query = styleId ? `&style=${encodeURIComponent(styleId)}` : ''
      api.get(`/images/plan?id=${encodeURIComponent(postId)}${query}`).then((data) => {
        if (!cancelled && alive.current) setPlan({ ...data, title: data.title })
      }).catch((caught) => {
        if (!cancelled && alive.current) setError(String(caught?.message ?? caught))
      })
      return () => { cancelled = true }
    }, [postId, styleId])

    const generate = useCallback(async (slot) => {
      if (!postId || !slot) return
      setBusy(`生成「${slot.anchorHeading || '封面'}」…`)
      setNotice('')
      try {
        const result = await api.post('/images/generate', {
          id: postId, prompt: slot.prompt, slot: slot.id, size: slot.role === 'cover' ? '1536x1024' : '1792x1024',
        })
        if (alive.current) {
          setGenerated((current) => ({ ...current, [slot.id]: { name: result.name, path: result.path } }))
          setNotice(`已生成 ${result.name}`)
        }
      } catch (caught) {
        if (alive.current) setNotice(`生成失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [postId])

    const insert = useCallback(async (slot) => {
      if (!postId || !slot) return
      const img = generated[slot.id]
      if (!img) return
      setBusy('插入正文…')
      try {
        const result = await api.post('/images/insert', {
          id: postId, name: img.name,
          anchorHeading: slot.role === 'inline' ? slot.anchorHeading : '',
          position: slot.role === 'cover' ? 'top' : '',
        })
        if (alive.current) setNotice(
          result.placed === 'top' ? '封面已插入正文开头'
            : result.placed === 'anchor' ? `插图已插入「${result.anchorHeading}」小节`
              : '图片已插入正文末尾')
      } catch (caught) {
        if (alive.current) setNotice(`插入失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [postId, generated])

    if (error) {
      return h('div', { className: 'lz-gallery-empty' },
        h('style', null, GALLERY_CSS),
        h('h3', null, '图库读取失败'),
        h('p', null, error),
      )
    }
    if (!plan) {
      return h('div', { className: 'lz-gallery-empty' },
        h('style', null, GALLERY_CSS),
        h('h3', null, '正在规划图位…'),
        h('p', null, postId ? '按标题、小节与画风推导封面与插图位' : '先写一篇文章，再来配图'),
      )
    }
    return h(GalleryView, {
      plan, postId, styleId, notice, busy, generated,
      onStyle: setStyleId, onGenerate: generate, onInsert: insert,
    })
  }

  return { GalleryModule, GalleryView, STYLE_SWATCHES }
}

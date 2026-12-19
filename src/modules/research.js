// 落纸 v2 调研模块：问题输入 → 调研产出 → 沉淀为文稿。
//
// 数据与能力来自 Host 现成接口：
//   POST /assistant  op=outline   → 大纲扩写（可带 platform）
//   POST /teardowns  op=analyze   → 爆款拆解（URL 或全文粘贴）
//         op=create-post → 拆解骨架一键生成新文稿
//   GET  /teardowns               → 拆解历史
//   GET  /ideas                   → 灵感库（inbox/planned/drafted）
//   POST /ideas      op=promote   → 灵感升级为文稿
// 调研产出不是凭空生成：要么拆解真实爆款沉淀结构骨架，要么围绕
// 主题扩写大纲，两条路都落到 posts/ 内容库，与写作模块无缝衔接。

import { uiStyles } from '../appearance.js'

export const RESEARCH_CSS = uiStyles(`
.lz-research{flex:1;min-height:0;display:flex;flex-direction:column;min-width:0;position:relative;background:var(--lz-bg)}
.lz-research-hero{margin:0 auto;width:100%;max-width:760px;padding:44px 32px 8px}
.lz-research-hero h2{font-size:22px;font-weight:700;color:var(--lz-label);margin:0 0 6px;font-family:var(--lz-content-font)}
.lz-research-hero p{font-size:13px;color:var(--lz-label-2);margin:0}
.lz-research-tabs{display:flex;gap:2px;margin:18px auto 0;width:100%;max-width:760px;padding:0 32px}
.lz-research-tab{border:0;background:none;font:inherit;font-size:13px;color:var(--lz-label-2);padding:8px 15px;border-radius:9px;cursor:pointer}
.lz-research-tab:hover{background:var(--lz-fill-2);color:var(--lz-label)}
.lz-research-tab[aria-selected="true"]{background:var(--lz-accent-soft);color:var(--lz-accent-text);font-weight:600}
.lz-research-body{flex:1;min-height:0;overflow:auto;padding:20px 32px 40px}
.lz-research-inner{max-width:760px;margin:0 auto}
.lz-research-input{display:flex;gap:10px;margin-bottom:14px}
.lz-research-input textarea{
  flex:1;min-height:88px;resize:vertical;border:1px solid var(--lz-separator);border-radius:12px;
  background:var(--lz-bg-cell);color:var(--lz-label);font:inherit;font-size:14px;line-height:1.7;padding:14px 16px;
}
.lz-research-input textarea:focus{outline:2px solid var(--lz-accent);outline-offset:0}
.lz-research-input .col{display:flex;flex-direction:column;gap:8px}
.lz-research-input select{border:1px solid var(--lz-separator);border-radius:10px;background:var(--lz-bg-cell);color:var(--lz-label);font:inherit;font-size:12.5px;padding:8px 10px}
.lz-research-url{display:flex;gap:10px;margin-bottom:14px}
.lz-research-url input{
  flex:1;min-height:44px;border:1px solid var(--lz-separator);border-radius:12px;
  background:var(--lz-bg-cell);color:var(--lz-label);font:inherit;font-size:13.5px;padding:0 16px;
}
.lz-research-url input:focus{outline:2px solid var(--lz-accent);outline-offset:0}
.lz-research-result{border:1px solid var(--lz-separator-soft);border-radius:14px;background:var(--lz-bg-cell);padding:20px 22px;margin-top:16px}
.lz-research-result h3{font-size:16px;font-weight:700;color:var(--lz-label);margin:0 0 4px}
.lz-research-result .meta{font-size:11.5px;color:var(--lz-label-2);margin-bottom:14px}
.lz-research-result .outline{font-size:14px;line-height:1.9;color:var(--lz-label);white-space:pre-wrap}
.lz-research-result .outline strong{color:var(--lz-accent-text)}
.lz-research-result .actions{display:flex;gap:8px;margin-top:16px;flex-wrap:wrap}
.lz-research-hist{margin-top:26px}
.lz-research-hist .lbl{font-size:12px;color:var(--lz-label-2);letter-spacing:.03em;margin-bottom:10px}
.lz-research-item{display:flex;align-items:center;gap:12px;padding:11px 14px;border:1px solid var(--lz-separator-soft);border-radius:12px;margin-bottom:8px;background:var(--lz-bg-cell);cursor:pointer}
.lz-research-item:hover{border-color:var(--lz-separator)}
.lz-research-item .fi{width:32px;height:32px;border-radius:9px;background:var(--lz-accent-soft);display:flex;align-items:center;justify-content:center;font-size:14px;flex:none}
.lz-research-item .tx{font-size:13.5px;font-weight:600;color:var(--lz-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lz-research-item .sub{font-size:11px;color:var(--lz-label-2);margin-top:2px}
.lz-research-item .ops{margin-left:auto;display:flex;gap:6px}
.lz-research-item .ops .lz-btn{min-height:30px;padding:0 11px;font-size:12px}
.lz-research-status{flex:0 0 30px;display:flex;align-items:center;gap:14px;padding:0 18px;position:absolute;bottom:0;left:0;right:0;z-index:5;
  background:var(--lz-glass);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);
  border-top:1px solid var(--lz-separator-soft);font-size:11px;color:var(--lz-label-2)}
.lz-research-status .r{margin-left:auto}
.lz-research-busy{width:20px;height:20px;border:2.5px solid var(--lz-fill);border-top-color:var(--lz-accent);border-radius:50%;animation:lz-rspin 1s linear infinite;flex:none}
@keyframes lz-rspin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){.lz-research-busy{animation-duration:2s}}
@media (prefers-reduced-transparency: reduce){.lz-research-status{backdrop-filter:none;-webkit-backdrop-filter:none;background:var(--lz-bg-cell)}}
@media (max-width: 760px){.lz-research-hero,.lz-research-tabs,.lz-research-body{padding-left:18px;padding-right:18px}}
`)

/**
 * 调研模块工厂。
 * @param {object} React - 宿主 React。
 * @param {object} deps - { api: { get, post } }。
 */
export function createResearchModule(React, deps) {
  const { useState, useEffect, useCallback, useRef } = React
  const h = React.createElement
  const { api } = deps

  /** 视图：三个 tab（主题调研 / 爆款拆解 / 灵感收件箱）。 */
  function ResearchView({
    tab = 'topic', topic = '', url = '', platform = 'wechat',
    outline = '', teardown = null, ideas = [], teardowns = [],
    busy = '', notice = '',
    onTab, onTopic, onUrl, onPlatform, onOutline, onTeardown, onSaveOutline, onAnalyze, onCreatePost, onPromote,
  }) {
    return h('div', { className: 'lz-research' },
      h('style', null, RESEARCH_CSS),
      h('div', { className: 'lz-research-hero' },
        h('h2', null, '调研'),
        h('p', null, '围绕一个主题展开：拆解真实爆款沉淀结构，或让墨围绕主题写大纲，产出直接进内容库'),
      ),
      h('div', { className: 'lz-research-tabs', role: 'tablist', 'aria-label': '调研方式' },
        [['topic', '主题调研'], ['viral', '爆款拆解'], ['ideas', '灵感收件箱']].map(([id, label]) => h('button', {
          key: id, type: 'button', className: 'lz-research-tab', role: 'tab',
          'aria-selected': String(tab === id), onClick: () => onTab?.(id),
        }, label)),
      ),
      h('div', { className: 'lz-research-body' },
        h('div', { className: 'lz-research-inner' },
          tab === 'topic' ? h('div', null,
            h('div', { className: 'lz-research-input' },
              h('textarea', {
                'aria-label': '调研主题', placeholder: '输入调研主题，例如「端侧大模型量化：4bit 权重 vs 激活量化的进展」',
                value: topic, onChange: (event) => onTopic?.(event.target.value),
              }),
              h('div', { className: 'col' },
                h('select', { 'aria-label': '目标平台', value: platform, onChange: (event) => onPlatform?.(event.target.value) },
                  h('option', { value: 'wechat' }, '公众号'),
                  h('option', { value: 'xiaohongshu' }, '小红书'),
                  h('option', { value: 'blog' }, '博客'),
                ),
                h('button', {
                  className: 'lz-btn lz-btn--prominent', type: 'button',
                  disabled: Boolean(busy) || !topic.trim(), onClick: onOutline,
                }, busy ? busy : '开始调研'),
              ),
            ),
            outline ? h('div', { className: 'lz-research-result' },
              h('h3', null, '大纲草稿'),
              h('div', { className: 'meta' }, `围绕「${topic.trim().slice(0, 40)}」· ${platform}`),
              h('div', { className: 'outline' }, outline),
              h('div', { className: 'actions' },
                h('button', { className: 'lz-btn lz-btn--prominent', type: 'button', onClick: onSaveOutline }, '存为文稿'),
              ),
            ) : null,
          ) : null,
          tab === 'viral' ? h('div', null,
            h('div', { className: 'lz-research-url' },
              h('input', {
                type: 'url', 'aria-label': '爆款文章链接', placeholder: '粘贴爆款文章链接（https://…）',
                value: url, onChange: (event) => onUrl?.(event.target.value),
              }),
              h('button', {
                className: 'lz-btn lz-btn--prominent', type: 'button',
                disabled: Boolean(busy) || !url.trim(), onClick: onAnalyze,
              }, busy ? busy : '拆解'),
            ),
            teardown ? h('div', { className: 'lz-research-result' },
              h('h3', null, teardown.title || '拆解结果'),
              h('div', { className: 'meta' }, [
                teardown.hook?.kind, teardown.stats ? `${teardown.stats.chars ?? '?'} 字` : '',
                teardown.model ? `骨架 ${teardown.model.length} 节` : '',
              ].filter(Boolean).join(' · ')),
              h('div', { className: 'actions' },
                h('button', { className: 'lz-btn lz-btn--prominent', type: 'button', onClick: onCreatePost }, '用骨架建文稿'),
              ),
            ) : null,
            (teardowns || []).length ? h('div', { className: 'lz-research-hist' },
              h('div', { className: 'lbl' }, '拆解历史'),
              teardowns.map((item) => h('div', {
                key: item.id, className: 'lz-research-item', onClick: () => onTeardown?.(item),
              },
                h('span', { className: 'fi' }, '🔍'),
                h('span', null,
                   h('span', { className: 'tx', style: { display: 'block' } }, item.title || '未命名拆解'),
                   h('span', { className: 'sub', style: { display: 'block' } }, `${item.hook?.kind ?? ''} · ${item.createdAt?.slice(0, 10) ?? ''}`),
                ),
              )),
            ) : null,
          ) : null,
          tab === 'ideas' ? h('div', null,
            (ideas || []).length ? h('div', { className: 'lz-research-hist' },
              h('div', { className: 'lbl' }, `收件箱 · ${ideas.length} 条`),
              ideas.map((idea) => h('div', { key: idea.id, className: 'lz-research-item' },
                h('span', { className: 'fi' }, '💡'),
                h('span', null,
                  h('span', { className: 'tx', style: { display: 'block' } }, idea.title || idea.text?.slice(0, 30) || '灵感'),
                  h('span', { className: 'sub', style: { display: 'block' } }, `${idea.stage ?? 'inbox'} · ${idea.createdAt?.slice(0, 10) ?? ''}`),
                ),
                h('span', { className: 'ops' },
                  h('button', {
                    className: 'lz-btn lz-btn--tinted', type: 'button', onClick: () => onPromote?.(idea),
                  }, '升级为文稿'),
                ),
              )),
            ) : h('div', { className: 'lz-research-result' },
              h('h3', null, '收件箱是空的'),
              h('div', { className: 'meta' }, '写作时随手记下的灵感会出现在这里；也可以直接粘贴链接剪藏。'),
            ),
          ) : null,
        ),
      ),
      h('div', { className: 'lz-research-status', role: 'status' },
        busy ? h('span', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, h('span', { className: 'lz-research-busy', 'aria-hidden': true }), busy) : h('span', null, notice),
        h('span', { className: 'r' }, '产出落内容库 · posts/'),
      ),
    )
  }

  /** 数据加载壳。 */
  function ResearchModule() {
    const [tab, setTab] = useState('topic')
    const [topic, setTopic] = useState('')
    const [url, setUrl] = useState('')
    const [platform, setPlatform] = useState('wechat')
    const [outline, setOutline] = useState('')
    const [teardown, setTeardown] = useState(null)
    const [ideas, setIdeas] = useState([])
    const [teardowns, setTeardowns] = useState([])
    const [busy, setBusy] = useState('')
    const [notice, setNotice] = useState('')
    const alive = useRef(true)

    useEffect(() => {
      alive.current = true
      return () => { alive.current = false }
    }, [])

    // 灵感与拆解历史按需拉取（切到对应 tab 时）。
    useEffect(() => {
      if (tab === 'ideas') {
        api.get('/ideas?stage=inbox').then((data) => {
          if (alive.current) setIdeas(data.ideas || [])
        }).catch(() => {})
      }
      if (tab === 'viral') {
        api.get('/teardowns').then((data) => {
          if (alive.current) setTeardowns((data.teardowns || []).slice(0, 12))
        }).catch(() => {})
      }
    }, [tab])

    const runOutline = useCallback(async () => {
      const question = topic.trim()
      if (!question) return
      setBusy('调研中…')
      setNotice('')
      try {
        const result = await api.post('/assistant', { op: 'outline', topic: question, platform })
        if (alive.current) {
          setOutline(result.outline || result.markdown || '')
          setNotice('大纲已生成')
        }
      } catch (caught) {
        if (alive.current) setNotice(`调研失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [topic, platform])

    const saveOutline = useCallback(async () => {
      if (!outline.trim()) return
      setBusy('保存中…')
      try {
        const result = await api.post('/post', {
          title: topic.trim().slice(0, 60) || '调研笔记',
          body: outline,
          tags: ['调研'],
        })
        if (alive.current) setNotice(`已存为文稿：${result.post?.title ?? ''}`)
      } catch (caught) {
        if (alive.current) setNotice(`保存失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [topic, outline])

    const runAnalyze = useCallback(async () => {
      const link = url.trim()
      if (!link) return
      setBusy('拆解中…')
      setNotice('')
      try {
        const result = await api.post('/teardowns', { op: 'analyze', url: link, save: true })
        if (alive.current) {
          setTeardown(result.teardown)
          setNotice('拆解完成')
          const data = await api.get('/teardowns')
          if (alive.current) setTeardowns((data.teardowns || []).slice(0, 12))
        }
      } catch (caught) {
        if (alive.current) setNotice(`拆解失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [url])

    const createPostFrom = useCallback(async (target) => {
      const id = target?.id ?? teardown?.id
      if (!id) return
      setBusy('建稿中…')
      try {
        const result = await api.post('/teardowns', { op: 'create-post', id })
        if (alive.current) setNotice(`已创建文稿：${result.post?.title ?? ''}`)
      } catch (caught) {
        if (alive.current) setNotice(`建稿失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [teardown])

    const promoteIdea = useCallback(async (idea) => {
      if (!idea?.id) return
      setBusy('升级中…')
      try {
        const result = await api.post('/ideas', { op: 'promote', id: idea.id })
        if (alive.current) {
          setNotice(`已升级为文稿：${result.post?.title ?? ''}`)
          const data = await api.get('/ideas?stage=inbox')
          if (alive.current) setIdeas(data.ideas || [])
        }
      } catch (caught) {
        if (alive.current) setNotice(`升级失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [])

    return h(ResearchView, {
      tab, topic, url, platform, outline, teardown, ideas, teardowns, busy, notice,
      onTab: setTab, onTopic: setTopic, onUrl: setUrl, onPlatform: setPlatform,
      onOutline: runOutline, onSaveOutline: saveOutline,
      onAnalyze: runAnalyze, onTeardown: setTeardown,
      onCreatePost: createPostFrom, onPromote: promoteIdea,
    })
  }

  return { ResearchModule, ResearchView }
}

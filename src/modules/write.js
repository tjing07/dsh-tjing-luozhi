// 落纸 v2 写作模块：文稿列表 + 编辑画布 + 检查器。
//
// 从旧 client.js 迁移的核心资产（已验证的行为）：
//   - 输入即保存：改动停 800ms 写盘，队列串行，换 id 不重挂编辑器
//     （否则光标跳回开头）。
//   - 「上次打开」恢复：切走回来停在原处，内容库笔记补一次取正文。
//   - 删除保护：先备份浏览器草稿再删，磁盘移回收站，失败保留原文。
//   - ⌘S/Ctrl+S 立即保存；配图插入后正文同步回编辑器。
//
// 新增（v2 设计）：
//   - 三栏布局：文稿列表 / 编辑画布 / 检查器（图位规划 + AI 工具）。
//   - 全部颜色走 var(--lz-*) 设计 token。
//   - 模块可独立测试：createWriteModule(React, { api, storage })。

import { createMarkdownEditor, syncMarkdown } from '../live-editor.js'
import { uiStyles } from '../appearance.js'
import {
  backupDraft, clearLastActive, readLastActive, rememberActiveNote,
  removeDraft, isLibraryNote, noteRequest,
} from '../notes.js'

const API = '/api/luozhi'
const SAVE_DEBOUNCE_MS = 800

export const WRITE_CSS = uiStyles(`
.lz-write{flex:1;min-height:0;display:grid;grid-template-columns:236px minmax(0,1fr) 296px;min-width:0}
.lz-write-list{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--lz-separator-soft);background:var(--lz-bg)}
.lz-write-list-head{display:flex;align-items:baseline;gap:8px;padding:16px 16px 8px}
.lz-write-list-head b{font-size:15px;font-weight:700}
.lz-write-list-head .n{font-size:11px;color:var(--lz-label-3);font-variant-numeric:tabular-nums}
.lz-write-list-head button{margin-left:auto;width:44px;height:44px;margin:-10px -8px 0 0;border:0;border-radius:10px;background:none;color:var(--lz-accent-text);cursor:pointer;display:flex;align-items:center;justify-content:center}
.lz-write-list-head button svg{width:19px;height:19px}
.lz-write-search{display:flex;align-items:center;gap:8px;height:34px;margin:4px 12px 10px;padding:0 12px;background:var(--lz-bg-cell);border:1px solid var(--lz-separator-soft);border-radius:9px;color:var(--lz-label-3);font-size:12.5px}
.lz-write-items{flex:1;min-height:0;overflow:auto;padding:0 10px 10px}
.lz-write-item{width:100%;border:0;background:none;text-align:left;font:inherit;padding:10px 12px;border-radius:11px;cursor:pointer;margin-bottom:2px;display:block}
.lz-write-item:hover{background:var(--lz-fill-2)}
.lz-write-item[data-active="true"]{background:var(--lz-accent-soft)}
.lz-write-item .t{font-size:13.5px;font-weight:600;color:var(--lz-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lz-write-item[data-active="true"] .t{color:var(--lz-accent-text)}
.lz-write-item .m{display:flex;gap:8px;align-items:center;margin-top:3px;font-size:11px;color:var(--lz-label-2)}
.lz-write-item .chip{font-size:10px;padding:1px 8px;border-radius:99px;background:var(--lz-fill-2);color:var(--lz-label-2)}
.lz-write-foot{padding:12px 16px;border-top:1px solid var(--lz-separator-soft);font-size:11px;color:var(--lz-label-2);line-height:1.8}
.lz-write-foot b{color:var(--lz-label);font-weight:600;font-variant-numeric:tabular-nums}
.lz-write-main{display:flex;flex-direction:column;min-width:0;min-height:0;position:relative;background:var(--lz-bg-cell);container:lzwrite/inline-size}
.lz-write-bar{height:52px;display:flex;align-items:center;gap:10px;padding:0 18px;position:absolute;top:0;left:0;right:0;z-index:5;
  background:var(--lz-glass);backdrop-filter:blur(24px) saturate(170%);-webkit-backdrop-filter:blur(24px) saturate(170%);
  border-bottom:1px solid var(--lz-separator-soft)}
.lz-write-bar .crumb{min-width:0;font-size:14px;font-weight:700;color:var(--lz-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:40%}
.lz-write-bar button,.lz-write-bar .d{white-space:nowrap;flex:none}
.lz-write-bar .d{font-size:11.5px;color:var(--lz-label-2);font-variant-numeric:tabular-nums}
.lz-write-bar .sp{flex:1}
@container lzwrite (max-width:440px){
  .lz-write-bar{gap:5px;padding-inline:8px}
  .lz-write-bar .d{display:none}
  .lz-write-bar .lz-btn{padding-inline:8px}
}
@container lzwrite (max-width:300px){.lz-write-bar .crumb{display:none}.lz-write-bar{overflow-x:auto}}
.lz-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:0 15px;border:0;border-radius:10px;font-weight:600;font-size:13.5px;line-height:1.2;cursor:pointer;font-family:inherit;color:var(--lz-label)}
.lz-btn--tinted{background:var(--lz-fill-2);color:var(--lz-accent-text)}
.lz-btn--tinted:hover{background:var(--lz-fill)}
.lz-btn--prominent{background:var(--lz-accent);color:var(--lz-bg-cell)}
.lz-btn--prominent:hover{filter:brightness(1.06)}
.lz-btn:active{transform:scale(.98)}
.lz-write-scroll{flex:1;min-height:0;overflow:auto;padding-top:52px}
.lz-write-page{width:min(calc(var(--lz-editor-width,700px) + 88px),calc(100% - 24px));margin-inline:auto;padding:48px 44px 110px}
.lz-write-title{display:block;width:100%;margin:0 0 8px;border:0;outline:none;background:transparent;color:var(--lz-label);
  font-family:var(--lz-content-font);font-size:var(--lz-title-size,30px);font-weight:600;line-height:1.5;letter-spacing:-.01em}
.lz-write-title::placeholder{color:var(--lz-label-3);opacity:.6}
.lz-write-meta{font-size:11.5px;color:var(--lz-label-2);font-variant-numeric:tabular-nums;margin-bottom:36px;
  padding-bottom:14px;border-bottom:1px solid var(--lz-separator-soft)}
.lz-write-body{min-height:56vh;color:var(--lz-label);font-family:var(--lz-content-font);font-size:var(--lz-content-size);line-height:var(--lz-line-height)}
.lz-write-body :is(.cm-editor,.cm-scroller,.cm-content){outline:none}
.lz-write-status{flex:0 0 30px;display:flex;align-items:center;gap:14px;padding:0 18px;position:absolute;bottom:0;left:0;right:0;z-index:5;
  background:var(--lz-glass);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);
  border-top:1px solid var(--lz-separator-soft);font-size:11px;color:var(--lz-label-2)}
.lz-write-status .r{margin-left:auto}
.lz-write-status[data-warning="true"]{color:var(--lz-accent-text)}
.lz-write-insp{overflow:auto;border-left:1px solid var(--lz-separator-soft);padding:16px;background:var(--lz-bg)}
.lz-write-insp h4{font-size:13px;font-weight:700;margin:0 0 12px;color:var(--lz-label)}
.lz-insp-sec{font-size:12px;color:var(--lz-label-2);padding:14px 14px 7px;letter-spacing:.03em}
.lz-insp-list{background:var(--lz-bg-cell);border-radius:12px;overflow:hidden;margin-bottom:20px;border:1px solid var(--lz-separator-soft)}
.lz-insp-row{position:relative;display:flex;align-items:center;gap:11px;min-height:44px;padding:9px 13px;border:0;background:none;width:100%;text-align:left;font:inherit;cursor:pointer}
.lz-insp-row + .lz-insp-row::before{content:"";position:absolute;top:0;left:13px;right:0;height:1px;background:var(--lz-separator-soft)}
.lz-insp-row:hover{background:var(--lz-fill-2)}
.lz-insp-row .ic{width:29px;height:29px;border-radius:8px;background:var(--lz-accent-soft);display:flex;align-items:center;justify-content:center;flex:none;font-size:14px}
.lz-insp-row .tx{font-size:13.5px;font-weight:600;color:var(--lz-label)}
.lz-insp-row .sub{font-size:11px;color:var(--lz-label-2);margin-top:1px}
.lz-insp-row .chev{margin-left:auto;color:var(--lz-label-3);font-size:13px}
.lz-write-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:var(--lz-label-3)}
@media (prefers-reduced-transparency: reduce){.lz-write-bar,.lz-write-status{backdrop-filter:none;-webkit-backdrop-filter:none;background:var(--lz-bg-cell)}}
@media (max-width: 1100px){.lz-write{grid-template-columns:210px minmax(0,1fr)}.lz-write-insp{display:none}}
@media (max-width: 760px){.lz-write{grid-template-columns:minmax(0,1fr)}.lz-write-list{display:none}}
`)

function blankNote() {
  return { id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title: '', body: '', tags: [], platforms: [], status: 'draft' }
}

function readDrafts(storage) {
  const drafts = {}
  try {
    for (let i = 0; storage && i < storage.length; i++) {
      const key = storage.key(i)
      if (!key?.startsWith('luozhi:draft:')) continue
      try {
        const note = JSON.parse(storage.getItem(key))
        if (typeof note?.id === 'string' && typeof note?.body === 'string') drafts[note.id] = note
      } catch { /* 畸形草稿保持原样不动。 */ }
    }
  } catch { /* 存储不可用：内存继续写。 */ }
  return drafts
}

/**
 * 写作模块工厂。
 * @param {object} React - 宿主 React。
 * @param {object} deps - { api: { get, post }, storage: localStorage | null }。
 */
export function createWriteModule(React, deps) {
  const { useState, useEffect, useCallback, useRef } = React
  const h = React.createElement
  const { api, storage } = deps

  const storageOrNull = () => storage ?? null

  /** 删除确认对话框：原生 dialog，焦点默认落在「取消」。 */
  function DeleteDialog({ target, busy, error, onCancel, onConfirm }) {
    const dialogRef = useRef(null)
    const labelId = `lz-delete-title-${target.note.id}`
    const helpId = `lz-delete-help-${target.note.id}`
    useEffect(() => {
      const dialog = dialogRef.current
      dialog?.showModal?.()
      return () => dialog?.close?.()
    }, [])
    return h('dialog', {
      ref: dialogRef, 'aria-labelledby': labelId, 'aria-describedby': helpId,
      onCancel: (event) => { event.preventDefault(); if (!busy) onCancel() },
      style: { border: '1px solid var(--lz-separator)', borderRadius: '14px', padding: '22px', width: 'min(400px, 90%)', background: 'var(--lz-bg-cell)', color: 'var(--lz-label)', font: 'inherit' },
    },
      h('h3', { id: labelId, style: { margin: '0 0 12px', fontSize: '1.08em' } }, '删除这篇笔记？'),
      h('p', { style: { margin: '0 0 6px', fontSize: '.93em' } }, target.note.title || target.note.body?.split('\n')[0]?.slice(0, 60) || '未命名笔记'),
      h('p', { id: helpId, style: { margin: '0 0 12px', fontSize: '.86em', color: 'var(--lz-label-2)' } }, target.libraryNote
        ? '内容库原文、附件与当前浏览器草稿将移到本机回收备份，不会永久销毁。'
        : '这篇本机草稿将移到当前浏览器的回收备份，不会永久销毁。'),
      error ? h('p', { role: 'alert', style: { margin: '0 0 12px', fontSize: '.86em', color: 'var(--lz-error-text)' } }, error) : null,
      h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } },
        h('button', { className: 'lz-btn', type: 'button', disabled: busy, autoFocus: true, onClick: onCancel }, '取消'),
        h('button', { className: 'lz-btn lz-btn--prominent', type: 'button', disabled: busy, onClick: onConfirm }, busy ? '正在移入备份…' : '删除笔记'),
      ),
    )
  }

  /** 编辑器：换笔记重挂（key 计数器），自动保存换 id 不重挂。 */
  function Editor({ post, onChange, notice, saving, onSave, onDelete, canDelete, onDeck }) {
    const bodyRef = useRef(null)
    const viewRef = useRef(null)
    const currentPost = useRef(post)
    const changeRef = useRef(onChange)
    const syncing = useRef(false)
    currentPost.current = post
    changeRef.current = onChange

    useEffect(() => {
      const view = createMarkdownEditor(bodyRef.current, currentPost.current.body, (body) => {
        if (!syncing.current) changeRef.current({ ...currentPost.current, body })
      }, 'ink', {ink:'var(--lz-label)',accent:'var(--lz-content-accent)',codeBg:'var(--lz-fill-2)',codeInk:'var(--lz-label)',preBg:'var(--lz-fill-2)',preInk:'var(--lz-label)',quoteBg:'var(--lz-fill-2)',quoteInk:'var(--lz-label-2)'})
      viewRef.current = view
      view.focus()
      return () => { viewRef.current = null; view.destroy() }
    }, [])

    // 外部正文变化（配图插入/读回）：同步进编辑器，保留光标。
    useEffect(() => {
      const view = viewRef.current
      if (!view) return
      let frame
      const apply = () => {
        syncing.current = true
        try { return syncMarkdown(view, currentPost.current.body) }
        finally { syncing.current = false }
      }
      const afterComposition = () => { frame = requestAnimationFrame(apply) }
      if (apply()) return undefined
      view.contentDOM.addEventListener('compositionend', afterComposition)
      return () => {
        view.contentDOM.removeEventListener('compositionend', afterComposition)
        if (frame !== undefined) cancelAnimationFrame(frame)
      }
    }, [post.body])

    const update = (patch) => onChange({ ...post, ...patch })
    const warning = Boolean(notice) && notice !== '已移到本机回收备份'

    return h('div', {
      className: 'lz-write-main',
      onKeyDown: (event) => {
        if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 's') {
          event.preventDefault()
          onSave?.()
        }
      },
    },
      h('div', { className: 'lz-write-bar' },
        h('span', { className: 'crumb' }, post.title || '未命名'),
        h('span', { className: 'd' }, `${[...post.body].length} 字`),
        h('span', { className: 'sp' }),
        h('button', {
          className: 'lz-btn', type: 'button', 'aria-label': '删除笔记', title: '删除笔记',
          disabled: !canDelete, onClick: onDelete,
          style: { color: 'var(--lz-label-2)' },
        }, '删除'),
        h('button', { className: 'lz-btn lz-btn--tinted', type: 'button', onClick: onSave, disabled: saving }, saving ? '保存中…' : '保存'),
        h('button', { className: 'lz-btn lz-btn--prominent', type: 'button', onClick: onDeck, disabled: saving }, deps.translate?.('ppt.convert') || '生成 PPT'),
      ),
      h('div', { className: 'lz-write-scroll' },
        h('div', { className: 'lz-write-page' },
          h('input', {
            className: 'lz-write-title', 'aria-label': '标题', placeholder: '未命名', value: post.title,
            onChange: (event) => update({ title: event.target.value }),
            onKeyDown: (event) => {
              if (event.key === 'Enter' && !event.nativeEvent?.isComposing && event.keyCode !== 229) {
                event.preventDefault()
                viewRef.current?.focus()
              }
            },
          }),
          h('div', { className: 'lz-write-meta' }, post.id.startsWith('draft-') ? '新草稿' : `已入库 · ${post.id}`),
          h('div', { ref: bodyRef, className: 'lz-write-body', 'aria-label': '正文' }),
        ),
      ),
      h('div', { className: 'lz-write-status', 'data-warning': String(warning), role: 'status', title: '输入后自动保存；Ctrl+S 立即保存' },
        h('span', null, notice || (saving ? '正在保存…' : '')),
        h('span', { className: 'r' }, '落纸 · 本地'),
      ),
    )
  }

  function WriteModule({ postId, onGo } = {}) {
    const [posts, setPosts] = useState([])
    const [drafts, setDrafts] = useState(() => readDrafts(storageOrNull()))
    const [editorPost, setEditorPost] = useState(() => {
      const lastId = postId || readLastActive(storageOrNull())
      if (!lastId) return blankNote()
      return readDrafts(storageOrNull())[lastId] || blankNote()
    })
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [saving, setSaving] = useState(false)
    const [editorKey, setEditorKey] = useState(0)
    const [query, setQuery] = useState('')

    const removedIds = useRef(new Set())
    const volatileDrafts = useRef(new Set())
    const storageWarning = '浏览器存储不可用，记录仅保留在当前页面；请勿关闭。'
    const openSequence = useRef(0)
    const alive = useRef(true)
    const dirty = useRef(false)
    const lastSaved = useRef('')
    const savedIds = useRef(new Map())
    const saveQueue = useRef(Promise.resolve())
    const saveTimer = useRef(undefined)
    const editorRef = useRef(editorPost)
    editorRef.current = editorPost

    useEffect(() => {
      alive.current = true
      return () => { alive.current = false; openSequence.current += 1 }
    }, [])

    // 打开哪篇记哪篇：切走回来停在原处。
    useEffect(() => { rememberActiveNote(storageOrNull(), editorRef.current) }, [editorPost.id])

    const loadPosts = useCallback(async () => {
      try {
        const data = await api.get('/posts')
        if (alive.current) {
          setPosts((data.posts || []).filter((post) => !removedIds.current.has(post.id)))
          setError('')
        }
      } catch (caught) {
        if (alive.current) setError(String(caught?.message ?? caught))
      }
    }, [])
    useEffect(() => { loadPosts() }, [loadPosts])

    // 首屏恢复了「上次打开」是内容库笔记时补一次取正文。
    useEffect(() => {
      const lastId = postId || readLastActive(storageOrNull())
      if (!lastId || (!postId && lastId.startsWith('draft-'))) return
      const sequence = ++openSequence.current
      api.get(`/post?id=${encodeURIComponent(lastId)}`).then((data) => {
        if (!alive.current || sequence !== openSequence.current || dirty.current) return
        if (data?.post?.id !== lastId) return
        setEditorPost({ ...data.post, libraryNote: true })
      }).catch((caught) => {
        if (!alive.current || sequence !== openSequence.current) return
        if (caught?.status === 404) clearLastActive(storageOrNull())
      })
    }, [])

    const change = (next) => {
      openSequence.current += 1
      dirty.current = true
      setEditorPost(next)
      setDrafts((current) => ({ ...current, [next.id]: next }))
      rememberActiveNote(storageOrNull(), next)
      try {
        const s = storageOrNull()
        if (!s) throw new Error('浏览器存储不可用')
        s.setItem(`luozhi:draft:${next.id}`, JSON.stringify(next))
        volatileDrafts.current.delete(next.id)
        setNotice('')
      } catch {
        volatileDrafts.current.add(next.id)
        setNotice(storageWarning)
      }
    }

    // 输入即保存：停下 800ms 写盘；串行队列；换 id 不重挂编辑器。
    const saveToLibrary = useCallback(() => {
      const run = async () => {
        const target = editorRef.current
        const isDraft = target.id.startsWith('draft-') && !target.libraryNote
        const id = isDraft ? (savedIds.current.get(target.id) || '') : target.id
        if (removedIds.current.has(id || target.id)) return null
        const signature = `${id || target.id}\u0000${target.title}\u0000${target.body}`
        if (lastSaved.current === signature) { dirty.current = false; return target }
        if (!id && !target.title.trim() && !target.body.trim()) return null
        setSaving(true)
        try {
          const result = await api.post('/post', { id, title: target.title, body: target.body, tags: target.tags || [] })
          if (!alive.current) return null
          const saved = result.post
          if (isDraft) savedIds.current.set(target.id, saved.id)
          lastSaved.current = `${saved.id}\u0000${saved.title}\u0000${target.body}`
          const latest = editorRef.current
          const editing = latest.id === target.id && (latest.body !== target.body || latest.title !== target.title)
          dirty.current = editing
          const version = { ...(editing ? latest : target), id: saved.id, title: editing ? latest.title : saved.title, libraryNote: true }
          setDrafts((current) => {
            const next = { ...current }
            delete next[target.id]
            next[saved.id] = version
            try {
              const s = storageOrNull()
              if (s) {
                s.removeItem(`luozhi:draft:${target.id}`)
                s.setItem(`luozhi:draft:${saved.id}`, JSON.stringify(next[saved.id]))
              }
            } catch { /* 存储不可用时磁盘版本仍在。 */ }
            return next
          })
          setEditorPost((current) => (current.id === target.id
            ? { ...current, id: saved.id, title: current.title === target.title ? saved.title : current.title, libraryNote: true }
            : current))
          setNotice((current) => (current === storageWarning ? current : ''))
          await loadPosts()
          return saved
        } catch (caught) {
          if (alive.current) setNotice(`保存失败：${String(caught?.message ?? caught)}`)
          return null
        } finally {
          if (alive.current) setSaving(false)
        }
      }
      const next = saveQueue.current.then(run, run)
      saveQueue.current = next.then(() => {}, () => {})
      return next
    }, [loadPosts])

    const cancelPending = () => {
      if (saveTimer.current === undefined) return
      clearTimeout(saveTimer.current)
      saveTimer.current = undefined
    }

    useEffect(() => {
      if (!dirty.current) return undefined
      const timer = setTimeout(() => { saveTimer.current = undefined; saveToLibrary() }, SAVE_DEBOUNCE_MS)
      saveTimer.current = timer
      return () => {
        clearTimeout(timer)
        if (saveTimer.current === timer) saveTimer.current = undefined
      }
    }, [editorPost.id, editorPost.title, editorPost.body, saveToLibrary])

    const flush = useCallback(async () => {
      if (!dirty.current) return null
      return saveToLibrary()
    }, [saveToLibrary])

    // Never silently fall back to another article when a save fails.
    const startDeck = async () => {
      const target = editorRef.current
      if (!target.title.trim() && !target.body.trim()) return onGo?.('deck')
      const sequence = openSequence.current
      cancelPending()
      const saved = dirty.current || !isLibraryNote(target, posts) ? await saveToLibrary() : target
      if (!saved || !alive.current || sequence !== openSequence.current || dirty.current) return
      onGo?.('deck', saved.id)
    }

    // 换笔记才重挂编辑器；自动保存换 id 不重挂（光标保持）。
    const showNote = (note) => { setEditorKey((current) => current + 1); setEditorPost(note) }
    const openPost = async (post) => {
      await flush()
      const sequence = ++openSequence.current
      dirty.current = false
      setNotice(volatileDrafts.current.has(post.id) ? storageWarning : '')
      try {
        const data = await api.get(`/post?id=${encodeURIComponent(post.id)}`)
        if (alive.current && sequence === openSequence.current) showNote({ ...data.post, libraryNote: true })
      } catch (caught) {
        if (alive.current && sequence === openSequence.current) setError(String(caught?.message ?? caught))
      }
    }
    const newPost = async () => {
      await flush()
      openSequence.current += 1
      dirty.current = false
      showNote(blankNote())
      setNotice('')
    }

    // 删除：先备份浏览器草稿，磁盘笔记移回收站，确认失败时原文保留。
    const [deleteTarget, setDeleteTarget] = useState(null)
    const [deleteBusy, setDeleteBusy] = useState(false)
    const [deleteError, setDeleteError] = useState('')
    const deleteInFlight = useRef(false)
    const requestDelete = () => {
      setDeleteError('')
      setDeleteTarget({ note: editorPost, libraryNote: !removedIds.current.has(editorPost.id) && isLibraryNote(editorPost, posts) })
    }
    const confirmDelete = async () => {
      if (!deleteTarget || deleteInFlight.current) return
      deleteInFlight.current = true
      setDeleteBusy(true)
      setDeleteError('')
      openSequence.current += 1
      // 先停掉待写的自动保存，避免删除之后又被写回一篇。
      dirty.current = false
      cancelPending()
      await saveQueue.current
      const { note, libraryNote } = deleteTarget
      let diskMoved = false
      try {
        const s = storageOrNull()
        backupDraft(s, note)
        if (libraryNote) {
          const result = await api.post('/trash', { id: note.id })
          if (result.ok !== true || result.id !== note.id || result.trashed !== true)
            throw new Error('删除接口未确认笔记已移入备份；保留本机草稿。')
          diskMoved = true
          removedIds.current.add(note.id)
          if (alive.current) setPosts((current) => current.filter((post) => post.id !== note.id))
        }
        removeDraft(s, note.id)
        // 删掉的就是「上次打开」的那篇：别让它下次开机再被恢复出来。
        if (readLastActive(s) === note.id) clearLastActive(s)
        if (!alive.current) return
        setDrafts((current) => { const next = { ...current }; delete next[note.id]; return next })
        volatileDrafts.current.delete(note.id)
        showNote(blankNote())
        setNotice('已移到本机回收备份')
        setDeleteTarget(null)
        setError('')
      } catch (caught) {
        if (!alive.current) return
        if (diskMoved) {
          setDeleteTarget({ note: { ...note, libraryNote: false }, libraryNote: false })
          setDeleteError('内容库笔记已移入备份，但浏览器草稿未能移除；当前内容仍保留，可重试删除本机草稿。')
        } else setDeleteError(String(caught?.message ?? caught))
      } finally {
        deleteInFlight.current = false
        if (alive.current) setDeleteBusy(false)
      }
    }

    // 检查器：图位规划 + AI 工具（M3 接入真实数据前先静态占位）。
    const rows = new Map(posts.map((post) => [post.id, post]))
    Object.values(drafts).forEach((post) => rows.set(post.id, post))
    const visible = [...rows.values()].filter((post) => {
      if (!query.trim()) return true
      const q = query.trim().toLowerCase()
      return (post.title || '').toLowerCase().includes(q)
    })

    return h('div', { className: 'lz-write' },
      h('style', null, WRITE_CSS),
      h('aside', { className: 'lz-write-list', 'aria-label': '文稿列表' },
        h('div', { className: 'lz-write-list-head' },
          h('b', null, '文稿'), h('span', { className: 'n' }, String(visible.length)),
          h('button', { type: 'button', 'aria-label': '新建文稿', title: '新建', onClick: newPost },
            h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', 'aria-hidden': true },
              h('path', { d: 'M12 5v14M5 12h14' })),
          ),
        ),
        h('div', { className: 'lz-write-search', role: 'search' }, '搜索文稿…'),
        h('div', { className: 'lz-write-items' },
          visible.map((post) => h('button', {
            key: post.id, type: 'button', className: 'lz-write-item',
            'data-active': String(post.id === editorPost.id), onClick: () => openPost(post),
          },
            h('span', { className: 't' }, post.title || post.body?.split('\n')[0]?.slice(0, 28) || '未命名'),
            h('span', { className: 'm' },
              h('span', { className: 'chip' }, post.id.startsWith('draft-') ? '草稿' : (post.status === 'published' ? '已发布' : '进行中')),
              `${post.chars ?? [...(post.body || '')].length} 字`,
            ),
          )),
        ),
        h('div', { className: 'lz-write-foot' },
          h('div', null, '本地内容库 · 自动保存'),
          h('div', null, '文稿 ', h('b', null, String(rows.size))),
        ),
      ),
      error ? h('div', { role: 'alert', style: { flex: '1', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--lz-label-2)', padding: '24px' } },
        error,
        h('button', { className: 'lz-btn lz-btn--tinted', type: 'button', onClick: loadPosts }, '重试'),
      ) : h(Editor, {
        key: editorKey, post: editorPost, onChange: change, notice, saving, onSave: saveToLibrary, onDelete: requestDelete, onDeck: startDeck,
        canDelete: Boolean(editorPost.title || editorPost.body || rows.has(editorPost.id)),
      }),
      deleteTarget ? h(DeleteDialog, { target: deleteTarget, busy: deleteBusy, error: deleteError,
        onCancel: () => { if (!deleteInFlight.current) setDeleteTarget(null) }, onConfirm: confirmDelete }) : null,
      h('aside', { className: 'lz-write-insp', 'aria-label': '写作检查器' },
        h('h4', null, '检查器'),
        h('div', { className: 'lz-insp-sec' }, 'AI 工具'),
        h('div', { className: 'lz-insp-list' },
          [['🏷️', '标题工坊', '5 个候选标题'], ['✨', '去 AI 味润色', '逐段对照修改'], ['🧭', '续写本节', '从光标处继续'], ['🧹', '合规体检', '发布前风险词检查']].map(([em, tx, sub]) =>
            h('button', { key: tx, type: 'button', className: 'lz-insp-row', onClick: () => setNotice(`${tx}（M3 接入）`) },
              h('span', { className: 'ic' }, em),
              h('span', null, h('span', { className: 'tx' }, tx), h('br'), h('span', { className: 'sub' }, sub)),
              h('span', { className: 'chev' }, '›'),
            ),
          ),
        ),
        h('div', { className: 'lz-insp-sec' }, '图位规划'),
        h('div', { className: 'lz-insp-list' },
          h('div', { className: 'lz-insp-row' }, h('span', { className: 'ic' }, '🖼️'),
            h('span', null, h('span', { className: 'tx' }, '读取正文后规划'), h('br'), h('span', { className: 'sub' }, 'M3 接入 planImages'))),
        ),
      ),
    )
  }

  return { WriteModule, blankNote, readDrafts }
}

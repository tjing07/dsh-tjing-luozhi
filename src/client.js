import { createMarkdownEditor, syncMarkdown } from './live-editor.js'
import { backupDraft, clearLastActive, readLastActive, rememberActiveNote, removeDraft, isLibraryNote, noteRequest } from './notes.js'
import { createPanels, PANELS_CSS } from './panels.js'
// Client half of dsh-tjing-luozhi (落纸) — the sidebar entry and its panel.
//
// Registered surfaces:
//   - `sidebar.panellist` entry `luozhi` — the left-sidebar 落纸 glyph.
//   - `main` keyed panel `luozhi` — the single-column writing workbench.
//
// A single Markdown note with in-place live preview; no platform tabs or preview switch.
// Editor changes are local browser drafts; Host tools own the disk library.
window.__ModuleLoader__.load({
  // The loader id MUST equal the package name: the Host resolves the client
  // half by package name, so a stale id leaves the module unregistered.
  id: 'dsh-tjing-luozhi',
  factory(require) {
    const React = require('react')
    const { useState, useEffect, useCallback, useRef } = React
    const h = React.createElement

    const NS = 'luozhi'
    const API = '/api/luozhi'

    /* ------------------------------------------------------------------ *
     * Locale (namespace `luozhi`)
     * ------------------------------------------------------------------ */
    const zh = {
      'panel.title': '落纸',
      'panel.refresh': '刷新',
      'panel.empty.title': '内容库还是空的',
      'panel.empty.hint': '在对话里说「用落纸新建一篇」，写好的内容会出现在这里。',
      'panel.error': '读取失败：{message}',
      'panel.retry': '重试',
      'panel.pick': '从左侧选一篇内容',
      'panel.pick.hint': '选中后进入单栏写作台；预览与发布时再选择平台。',
      'editor.new': '新建',
      'editor.save': '保存记录',
      'editor.saved': '已保存',
      'editor.title': '标题',
      'editor.body': '写点什么…',
      'editor.tags': '标签（逗号分隔）',
      'editor.preview': '排版',
      'editor.publish': '发布',
      'editor.back': '返回编辑',
      'editor.noPlatforms': '请至少选择一个平台',
      'editor.choosePreview': '选择要预览的平台',
      'editor.choosePublish': '选择要派生/发布的平台',
      'editor.confirm': '确认',
      'editor.cancel': '取消',
      'editor.derive': '派生版本',
      'editor.masterOnly': '记录',
      'editor.dirty': '未保存',
      'editor.platform.wechat': '公众号',
      'editor.platform.xiaohongshu': '小红书',
      'editor.platform.x': 'X',
      'editor.platform.douyin': '抖音',
      'meta.chars': '{n} 字',
      'meta.issues': '{n} 处超限',
      'meta.ok': '合规',
      'copy': '复制',
      'copied': '已复制',
      'delivery.api': '官方 API',
      'delivery.export': '导出包裹',
      'delivery.file': '写入文件',
      'status.draft': '草稿',
      'status.ready': '可发',
      'status.published': '已发',
      'library': '内容库',
      'count': '{n} 篇',
    }

    const en = {
      'panel.title': 'Luo Zhi',
      'panel.refresh': 'Refresh',
      'panel.empty.title': 'The library is empty',
      'panel.empty.hint': 'Ask for a new post in the conversation; it shows up here.',
      'panel.error': 'Could not read: {message}',
      'panel.retry': 'Retry',
      'panel.pick': 'Pick a post on the left',
      'panel.pick.hint': 'Open the single-column writing desk; choose platforms only for preview and publish.',
      'editor.new': 'New post',
      'editor.save': 'Save note',
      'editor.saved': 'Saved',
      'editor.title': 'Title',
      'editor.body': 'Write something…',
      'editor.tags': 'Tags, comma separated',
      'editor.preview': 'Preview',
      'editor.publish': 'Publish',
      'editor.back': 'Back to library',
      'editor.noPlatforms': 'Choose at least one platform',
      'editor.choosePreview': 'Choose platforms to preview',
      'editor.choosePublish': 'Choose platforms to derive/publish',
      'editor.confirm': 'Confirm',
      'editor.cancel': 'Cancel',
      'editor.derive': 'Derive variants',
      'editor.masterOnly': 'Note',
      'editor.dirty': 'Unsaved',
      'editor.platform.wechat': 'WeChat',
      'editor.platform.xiaohongshu': 'Xiaohongshu',
      'editor.platform.x': 'X',
      'editor.platform.douyin': 'Douyin',
      'meta.chars': '{n} chars',
      'meta.issues': '{n} over limit',
      'meta.ok': 'within limits',
      'copy': 'Copy',
      'copied': 'Copied',
      'delivery.api': 'Official API',
      'delivery.export': 'Export bundle',
      'delivery.file': 'Write file',
      'status.draft': 'Draft',
      'status.ready': 'Ready',
      'status.published': 'Published',
      'library': 'Library',
      'count': '{n} posts',
    }

    let t = (key) => zh[key] ?? key

    /* ------------------------------------------------------------------ *
     * Sidebar glyph — the user's own mark: a solid document with four rule
     * lines and a pen across the top-right corner. Vector redraw of the
     * supplied bitmap, same geometry as icon.svg (1:1 with the source,
     * offset by (30, 16)), so both stay in step.
     * ------------------------------------------------------------------ */
    const GAP_ID = 'luozhi-gap'
    const PEN_D =
      'M32.3 0.7Q35.5 2.2 35.5 4.9L27 13.4 25 16 18.4 18.7 19.4 15 21 12Z'

    function PanelIcon({ size = 18 }) {
      return h('svg', {
        viewBox: '-2.5 -2.5 41 41', width: size, height: size,
        'aria-hidden': true, focusable: 'false',
      },
        h('defs', null,
          h('mask', {
            id: GAP_ID, maskUnits: 'userSpaceOnUse',
            x: -8, y: -8, width: 52, height: 52,
          },
            h('rect', { x: -8, y: -8, width: 52, height: 52, fill: '#fff' }),
            h('path', {
              d: PEN_D, fill: '#000', stroke: '#000',
              strokeWidth: 4.4, strokeLinejoin: 'round',
            }),
          ),
        ),
        h('g', { mask: `url(#${GAP_ID})` },
          h('rect', { x: 0, y: 0.75, width: 28.25, height: 34.5, fill: '#666666' }),
          h('rect', { x: 6, y: 8, width: 10, height: 2, fill: '#D6D6D6' }),
          h('rect', { x: 6, y: 14, width: 12, height: 2, fill: '#D6D6D6' }),
          h('rect', { x: 6, y: 20, width: 15, height: 2, fill: '#D6D6D6' }),
          h('rect', { x: 6, y: 28, width: 15, height: 2, fill: '#D6D6D6' }),
        ),
        h('path', { d: PEN_D, fill: '#666666' }),
      )
    }

    /* ------------------------------------------------------------------ *
     * Styles — theme-adaptive: text inherits, surfaces are mixed from
     * currentColor, so light and dark both work without token lookups.
     * ------------------------------------------------------------------ */
    const CSS = `
.lz-root{display:flex;height:100%;min-height:0;min-width:0;color:inherit;background:inherit;font-family:inherit;font-size:13px;line-height:1.6;position:relative;overflow:hidden}
.lz-root *{box-sizing:border-box}
.lz-workspace{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0}
.lz-list{width:224px;flex:0 0 224px;min-width:0;border-right:1px solid color-mix(in srgb,currentColor 8%,transparent);background:color-mix(in srgb,currentColor 2%,transparent);display:flex;flex-direction:column}
.lz-list[hidden]{display:none}
.lz-list-head{height:46px;padding:0 18px;display:flex;align-items:center;font-size:12px;opacity:.5}
.lz-list-body{overflow:auto;padding:2px 8px 16px}
.lz-item{display:block;width:100%;border:0;background:transparent;color:inherit;font:inherit;text-align:left;padding:7px 10px;border-radius:5px;cursor:pointer;margin:1px 0;opacity:.7}
.lz-item:hover,.lz-item[data-active="true"]{background:color-mix(in srgb,currentColor 6%,transparent);opacity:1}
.lz-item-title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}
.lz-note-bar{height:46px;flex:0 0 46px;display:flex;align-items:center;gap:10px;padding:0 14px;user-select:none}
.lz-bar-spacer{flex:1}
.lz-delete-dialog{max-width:min(420px,calc(100vw - 40px));width:420px;padding:24px;border:1px solid color-mix(in srgb,currentColor 12%,transparent);border-radius:8px;background:var(--background,Canvas);color:var(--foreground,CanvasText);box-shadow:0 12px 40px #00000020}
.lz-delete-dialog::backdrop{background:#00000030}
.lz-delete-dialog h3{margin:0 0 14px;font-size:17px}.lz-delete-dialog p{font-size:13px;line-height:1.7;overflow-wrap:anywhere}.lz-delete-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:24px}.lz-delete-dialog button:disabled{opacity:.4;cursor:wait}
.lz-icon{border:0;background:transparent;color:inherit;opacity:.5;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:6px;border-radius:5px;cursor:pointer;flex-shrink:0;list-style:none}
.lz-icon:hover,.lz-icon[aria-expanded="true"]{background:color-mix(in srgb,currentColor 6%,transparent);opacity:.9}
.lz-icon svg{display:block;width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.lz-icon::-webkit-details-marker{display:none}
.lz-root button:focus-visible,.lz-root summary:focus-visible{outline:2px solid color-mix(in srgb,currentColor 45%,transparent);outline-offset:2px}
.lz-note-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-gutter:stable}
.lz-note-page{width:100%;max-width:756px;margin:0 auto;padding:clamp(32px,7vh,76px) 42px 100px}
.lz-editor-title,.lz-textarea{display:block;width:100%;margin:0;border:0!important;border-radius:0!important;box-shadow:none!important;outline:none;background:transparent!important;color:inherit;appearance:none;font-family:inherit}
.lz-editor-title{font-size:32px;font-weight:650;line-height:1.35;letter-spacing:-.6px;padding:0 0 22px;height:auto}
.lz-editor-title::placeholder{color:inherit;opacity:.3}
.lz-textarea{font-size:16px;font-weight:400;line-height:1.85;letter-spacing:.1px;padding:0;min-height:48vh;resize:none;overflow:hidden;tab-size:4;caret-color:currentColor}
.lz-textarea::placeholder{color:inherit;opacity:.28}
.lz-note-status{height:26px;flex:0 0 26px;display:flex;align-items:center;justify-content:flex-end;gap:16px;padding:0 22px;font-size:11px;color:inherit;opacity:.38}
.lz-note-status[data-warning="true"]{opacity:.85}
.lz-note-menu{position:relative;flex-shrink:0}
.lz-menu-items{position:absolute;right:0;top:35px;width:172px;padding:5px;background:var(--background,Canvas);color:var(--foreground,CanvasText);border:1px solid color-mix(in srgb,currentColor 12%,transparent);border-radius:7px;box-shadow:0 6px 20px #00000018;z-index:5}
.lz-menu-items button{display:block;text-align:left;border:0;border-radius:4px;padding:7px 10px;width:100%;font:inherit;background:transparent;color:inherit;cursor:pointer}
.lz-menu-items button:disabled{opacity:.38;cursor:default}.lz-menu-items button:not(:disabled):hover{background:color-mix(in srgb,currentColor 6%,transparent)}
.lz-note-error{padding:8px 22px;font-size:12px;flex:0 0 auto}
.lz-btn{border:1px solid color-mix(in srgb,currentColor 14%,transparent);background:transparent;color:inherit;font:inherit;padding:5px 10px;border-radius:5px;cursor:pointer}
.lz-btn:hover{background:color-mix(in srgb,currentColor 5%,transparent)}
.lz-count{font-size:12px;opacity:.5}
.lz-preview-back,.lz-preview-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:24px}
.lz-title{font-size:24px;margin:0}.lz-chip{font-size:12px;opacity:.55}
.lz-editor{width:100%;max-width:756px;margin:0 auto;padding:32px 42px}
.lz-live-paper{color:inherit;line-height:1.85;font-size:16px;overflow-wrap:anywhere}
.lz-live-paper h1,.lz-live-paper h2,.lz-live-paper h3{line-height:1.35;margin:20px 0 14px}
.lz-live-paper p{margin:0 0 16px}.lz-live-paper ul,.lz-live-paper ol{padding-left:24px}
.lz-live-paper blockquote{border-left:2px solid color-mix(in srgb,currentColor 20%,transparent);margin:16px 0;padding:0 18px;opacity:.7}
.lz-live-paper pre{background:color-mix(in srgb,currentColor 4%,transparent);padding:16px;overflow:auto;border-radius:4px}
.lz-live-paper code{font-family:ui-monospace,Consolas,monospace;font-size:.9em}
.lz-live-paper img{max-width:100%}.lz-live-paper a{color:inherit;text-decoration:underline}.lz-live-empty{opacity:.35}
.lz-modal-backdrop{position:absolute;inset:0;background:#00000030;display:flex;align-items:center;justify-content:center;padding:20px;z-index:10}
.lz-modal{background:var(--background,Canvas);color:var(--foreground,CanvasText);border:1px solid color-mix(in srgb,currentColor 12%,transparent);border-radius:9px;width:min(420px,100%);padding:24px}
.lz-modal h3{margin:0 0 16px;font-size:16px}.lz-modal p:empty{display:none}
.lz-checks{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:22px}
.lz-check{display:flex;align-items:center;gap:8px;padding:10px;border:1px solid color-mix(in srgb,currentColor 10%,transparent);border-radius:5px;cursor:pointer;background:transparent;color:inherit;font:inherit}
.lz-check[data-on="true"]{background:color-mix(in srgb,currentColor 6%,transparent);border-color:color-mix(in srgb,currentColor 35%,transparent)}
.lz-modal-actions{display:flex;justify-content:flex-end;gap:8px}
@media(max-width:640px){.lz-note-page{padding:32px 24px 80px}.lz-editor-title{font-size:28px}.lz-list{position:absolute;inset:46px auto 26px 0;z-index:4;width:min(224px,80%);background:var(--background,Canvas);box-shadow:4px 0 16px #00000010}.lz-editor{padding:24px}}
` + PANELS_CSS

    /* ------------------------------------------------------------------ *
     * Data access
     * ------------------------------------------------------------------ */
    const getJson = (path) => noteRequest(path)
    // 浏览器存储可能整体不可用（隐私模式、被策略禁用）：取用一律走这里，失败返回 null。
    const storageOrNull = () => {
      try { return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null } catch { return null }
    }
    const api = {
      get: (path) => noteRequest(`${API}${path}`),
      post: (path, body) => noteRequest(`${API}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-luozhi-request': '1' },
        body: JSON.stringify(body),
      }),
    }
    const panels = createPanels(React, api)

    /* ------------------------------------------------------------------ *
     * Pieces
     * ------------------------------------------------------------------ */
    function NoteGlyph({ kind }) {
      const paths = {
        list: ['M3 4h18v16H3z', 'M9 4v16'],
        new: ['M12 4v16', 'M4 12h16'],
        more: [],
      }
      return h('svg', { viewBox: '0 0 24 24', 'aria-hidden': true },
        ...(paths[kind] || []).map((d) => h('path', { key: d, d })),
        kind === 'more' ? [5,12,19].map((cx) => h('circle', { key: cx, cx, cy: 12, r: 1, fill: 'currentColor', stroke: 'none' })) : null,
      )
    }

    function DeleteDialog({ target, busy, error, onCancel, onConfirm }) {
      const dialogRef = useRef(null)
      const labelId = `lz-delete-title-${target.note.id}`
      const helpId = `lz-delete-help-${target.note.id}`
      useEffect(() => {
        const dialog = dialogRef.current
        dialog.showModal()
        return () => dialog.close()
      }, [])
      return h('dialog', { ref: dialogRef, className: 'lz-delete-dialog', 'aria-labelledby': labelId, 'aria-describedby': helpId,
        onCancel: (event) => { event.preventDefault(); if (!busy) onCancel() } },
        h('h3', { id: labelId }, '删除这篇笔记？'),
        h('p', null, target.note.title || target.note.body?.split('\n')[0].slice(0, 60) || '未命名笔记'),
        h('p', { id: helpId }, target.libraryNote
          ? '内容库原文、附件与当前浏览器草稿将移到本机回收备份，不会永久销毁。'
          : '这篇本机草稿将移到当前浏览器的回收备份，不会永久销毁。'),
        error ? h('p', { role: 'alert' }, error) : null,
        h('div', { className: 'lz-delete-actions' },
          h('button', { className: 'lz-btn', type: 'button', disabled: busy, autoFocus: true, onClick: onCancel }, '取消'),
          h('button', { className: 'lz-btn', type: 'button', disabled: busy, onClick: onConfirm }, busy ? '正在移入备份…' : '删除笔记'),
        ),
      )
    }

    function Editor({ post, onChange, notice, listOpen, onToggleList, onNew, onDelete, onSettings, onTypeset, onImages, onPublish, onSave, saving, canDelete, menuRef }) {
      const bodyRef = useRef(null)
      const viewRef = useRef(null)
      const currentPost = useRef(post)
      const changeRef = useRef(onChange)
      currentPost.current = post
      changeRef.current = onChange
      useEffect(() => {
        const view = createMarkdownEditor(bodyRef.current, currentPost.current.body, (body) => {
          if (!syncing.current) changeRef.current({ ...currentPost.current, body })
        })
        viewRef.current = view
        view.focus()
        return () => { viewRef.current = null; view.destroy() }
      }, [])
      const syncing = useRef(false)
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
        if (apply()) return
        view.contentDOM.addEventListener('compositionend', afterComposition)
        return () => {
          view.contentDOM.removeEventListener('compositionend', afterComposition)
          if (frame !== undefined) cancelAnimationFrame(frame)
        }
      }, [post.body])
      const update = (patch) => onChange({ ...post, ...patch })
      const warning = notice && notice !== '已移到本机回收备份'
      return h('div', {
        className: 'lz-workspace',
        onKeyDown: (event) => {
          if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 's') {
            event.preventDefault()
            onSave?.()
          }
        },
      },
        h('header', { className: 'lz-note-bar' },
          h('button', { className: 'lz-icon', type: 'button', title: '文章列表', 'aria-label': '文章列表', 'aria-expanded': Boolean(listOpen), onClick: onToggleList }, h(NoteGlyph, { kind: 'list' })),
          h('span', { className: 'lz-bar-spacer', 'aria-hidden': true }),
          h('button', { className: 'lz-icon', type: 'button', title: '新建笔记', 'aria-label': '新建', onClick: onNew }, h(NoteGlyph, { kind: 'new' })),
          h('details', { ref: menuRef, className: 'lz-note-menu', onKeyDown: (e) => { if (e.key === 'Escape') { e.currentTarget.open = false; e.currentTarget.firstElementChild?.focus() } } },
            h('summary', { className: 'lz-icon', title: '更多操作', 'aria-label': '更多操作' }, h(NoteGlyph, { kind: 'more' })),
            h('div', { className: 'lz-menu-items' },
              h('button', { type: 'button', onClick: (event) => { const menu = event.currentTarget.closest('details'); menu.open = false; menu.firstElementChild?.focus(); onTypeset() } }, '排版预览…'),
              h('button', { type: 'button', onClick: (event) => { const menu = event.currentTarget.closest('details'); menu.open = false; menu.firstElementChild?.focus(); onImages() } }, 'AI 配图…'),
              h('button', { type: 'button', onClick: (event) => { const menu = event.currentTarget.closest('details'); menu.open = false; menu.firstElementChild?.focus(); onPublish() } }, '发布…'),
              h('button', { type: 'button', disabled: !canDelete, onClick: (event) => { const menu = event.currentTarget.closest('details'); menu.open = false; menu.firstElementChild?.focus(); onDelete() } }, '删除笔记…'),
              h('button', { type: 'button', onClick: (event) => { const menu = event.currentTarget.closest('details'); menu.open = false; menu.firstElementChild?.focus(); onSettings() } }, '设置…'),
            ),
          ),
        ),
        h('div', { className: 'lz-note-scroll' },
          h('div', { className: 'lz-note-page' },
            h('input', { className: 'lz-editor-title', 'aria-label': '标题', placeholder: '未命名', value: post.title,
              onChange: (e) => update({ title: e.target.value }),
              onKeyDown: (e) => { if(e.key === 'Enter' && !e.nativeEvent?.isComposing && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); viewRef.current?.focus() } } }),
             h('div', { ref: bodyRef, className: 'lz-markdown-editor', 'data-mode': 'live-preview' }),
          ),
        ),
        h('footer', { className: 'lz-note-status', 'data-warning': String(Boolean(warning)), role: 'status', title: '输入后自动保存；Ctrl+S 可立即保存' },
          h('span', null, notice || (saving ? '正在保存…' : '')),
          h('span', null, `${[...post.body].length} 字`),
        ),
      )
    }

    function blankNote() {
      return { id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title: '', body: '', tags: [], platforms: [], status: 'draft' }
    }

    function readDrafts() {
      const drafts = {}
      try {
        const storage = storageOrNull()
        for (let i = 0; storage && i < storage.length; i++) {
          const key = storage.key(i)
          if (!key?.startsWith('luozhi:draft:')) continue
          try {
            const note = JSON.parse(storage.getItem(key))
            if (typeof note?.id === 'string' && typeof note?.body === 'string') drafts[note.id] = note
          } catch { /* Leave malformed drafts untouched. */ }
        }
      } catch { /* Storage can be unavailable. Keep writing in memory. */ }
      return drafts
    }

    function LuozhiPanel() {
      const [listOpen, setListOpen] = useState(false)
      const [posts, setPosts] = useState([])
      const [drafts, setDrafts] = useState(readDrafts)
      // 首屏先看「上次打开」：本机草稿能同步恢复，内容库笔记随后向 Host 取正文。
      const [editorPost, setEditorPost] = useState(() => {
        const lastId = readLastActive(storageOrNull())
        if (!lastId) return blankNote()
        return readDrafts()[lastId] || blankNote()
      })
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [deleteTarget, setDeleteTarget] = useState(null)
      const [deleteBusy, setDeleteBusy] = useState(false)
      const [deleteError, setDeleteError] = useState('')
      const [settings, setSettings] = useState(null)
      const [sheet, setSheet] = useState('')
      const [saving, setSaving] = useState(false)
      const [editorKey, setEditorKey] = useState(0)
      const removedIds = useRef(new Set())
      const deleteInFlight = useRef(false)
      const volatileDrafts = useRef(new Set())
      const storageWarning = '浏览器存储不可用，记录仅保留在当前页面；请勿关闭。'
      const openSequence = useRef(0)
      const alive = useRef(true)

      // 打开哪篇就记住哪篇：切走侧栏、刷新页面回来都停在原处，而不是回到空白「新笔记」。
      useEffect(() => {
        rememberActiveNote(storageOrNull(), editorRef.current)
      }, [editorPost.id])
      useEffect(() => {
        alive.current = true
        return () => { alive.current = false; openSequence.current++ }
      }, [])
      const loadPosts = useCallback(async () => {
        try {
          const data = await getJson(`${API}/posts`)
          if (alive.current) { setPosts((data.posts || []).filter((post) => !removedIds.current.has(post.id))); setError('') }
        } catch (caught) {
          if (alive.current) setError(String(caught?.message ?? caught))
        }
      }, [])
      useEffect(() => { loadPosts() }, [loadPosts])
      useEffect(() => {
        getJson(`${API}/settings`).then((data) => {
          if (alive.current) setSettings(data.settings)
        }).catch(() => {})
      }, [])

      const menuOutsideRef = useRef(null)
      useEffect(() => {
        const closeMenu = (event) => {
          const menu = menuOutsideRef.current
          if (menu?.open && !menu.contains(event.target)) menu.open = false
        }
        document.addEventListener('pointerdown', closeMenu, true)
        return () => document.removeEventListener('pointerdown', closeMenu, true)
      }, [])

      const change = (next) => {
        openSequence.current++
        dirty.current = true
        setEditorPost(next)
        setDrafts((current) => ({ ...current, [next.id]: next }))
        // 边写边记：同一篇里继续打字时 id 不变，靠这里把「上次打开」更新到最新状态。
        rememberActiveNote(storageOrNull(), next)
        try {
          const storage = storageOrNull()
          if (!storage) throw new Error('浏览器存储不可用')
          storage.setItem(`luozhi:draft:${next.id}`, JSON.stringify(next))
          volatileDrafts.current.delete(next.id)
          setNotice('')
        } catch {
          volatileDrafts.current.add(next.id)
          setNotice(storageWarning)
        }
      }

      // 输入即保存：改动停下 800ms 写回内容库；新笔记第一次保存会把草稿换成内容库 id。
      const editorRef = useRef(editorPost)
      editorRef.current = editorPost
      const dirty = useRef(false)
      const lastSaved = useRef('')
      const savedIds = useRef(new Map())
      const saveQueue = useRef(Promise.resolve())
      const saveToLibrary = useCallback(() => {
        const run = async () => {
          const target = editorRef.current
          const isDraft = target.id.startsWith('draft-')
          const id = isDraft ? (savedIds.current.get(target.id) || '') : target.id
          if (removedIds.current.has(id || target.id)) return null
          const signature = `${id || target.id}\u0000${target.title}\u0000${target.body}`
          if (lastSaved.current === signature) return null
          if (!id && !target.title.trim() && !target.body.trim()) return null
          setSaving(true)
          try {
            const result = await api.post('/post', { id, title: target.title, body: target.body, tags: target.tags || [] })
            if (!alive.current) return null
            const saved = result.post
            if (isDraft) savedIds.current.set(target.id, saved.id)
            lastSaved.current = `${saved.id}\u0000${saved.title}\u0000${target.body}`
            dirty.current = false
            setDrafts((current) => {
              const next = { ...current }
              delete next[target.id]
              next[saved.id] = { ...target, id: saved.id, title: saved.title, libraryNote: true }
              try {
                const storage = storageOrNull()
                if (!storage) throw new Error('浏览器存储不可用')
                storage.removeItem(`luozhi:draft:${target.id}`)
                storage.setItem(`luozhi:draft:${saved.id}`, JSON.stringify(next[saved.id]))
              } catch { /* 浏览器存储不可用时仍保留磁盘版本。 */ }
              return next
            })
            setEditorPost((current) => (current.id === target.id
              ? { ...current, id: saved.id, title: saved.title, libraryNote: true }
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

      // 停下来就写盘；只有用户真的改过才写，避免打开旧笔记时静默覆盖磁盘版本。
      const saveTimer = useRef(undefined)
      const cancelPending = () => {
        if (saveTimer.current === undefined) return
        clearTimeout(saveTimer.current)
        saveTimer.current = undefined
      }
      useEffect(() => {
        if (!dirty.current) return
        const timer = setTimeout(() => { saveTimer.current = undefined; saveToLibrary() }, 800)
        saveTimer.current = timer
        return () => { clearTimeout(timer); if (saveTimer.current === timer) saveTimer.current = undefined }
      }, [editorPost.id, editorPost.title, editorPost.body, saveToLibrary])

      // 排版、配图、发布都基于磁盘上的笔记文件，打开面板前先把当前内容落盘。
      const flush = useCallback(async () => {
        if (!dirty.current) return null
        return saveToLibrary()
      }, [saveToLibrary])

      // 配图落盘之后由后端按落点写回正文，再把新正文同步进编辑器，用户立刻能看到图。
      const insertImage = async (name, anchorHeading = '', position = '', afterParagraph = 0) => {
        const note = editorRef.current
        if (note.id.startsWith('draft-')) return false
        try {
          const result = await api.post('/images/insert', { id: note.id, name, anchorHeading, position, afterParagraph })
          if (result?.ok !== true || typeof result.body !== 'string') throw new Error(result?.error || '插入失败')
          change({ ...editorRef.current, body: result.body })
          setNotice(result.placed === 'top' ? '配图已插入正文开头'
            : result.placed === 'paragraph' ? `配图已插入第 ${result.afterParagraph} 段之后`
              : result.placed === 'anchor' ? `配图已插入「${result.anchorHeading}」小节`
                : '配图已插入正文末尾')
          return true
        } catch (caught) {
          setNotice(`插入配图失败：${String(caught?.message ?? caught)}`)
          return false
        }
      }
      // 换一篇笔记时才重挂编辑器；自动保存只改 id，不能重挂，否则会丢光标。
      const showNote = (note) => { setEditorKey((current) => current + 1); setEditorPost(note) }
      const openPost = async (post) => {
        await flush()
        const sequence = ++openSequence.current
        dirty.current = false
        setNotice(volatileDrafts.current.has(post.id) ? storageWarning : '')
        try {
          const data = await getJson(`${API}/post?id=${encodeURIComponent(post.id)}`)
          if (alive.current && sequence === openSequence.current) showNote({ ...data.post, libraryNote: true })
        } catch (caught) {
          if (alive.current && sequence === openSequence.current) setError(String(caught?.message ?? caught))
        }
      }
      const newPost = async () => {
        await flush()
        openSequence.current++
        dirty.current = false
        showNote(blankNote())
        setListOpen(false)
        setNotice('')
      }
      // 首屏只同步恢复了本机草稿；上次打开的是内容库笔记时，这里补一次取正文，
      // 否则回到面板会落到空白「新笔记」页（用户报的「回来就变新笔记」就是这个）。
      useEffect(() => {
        const storage = storageOrNull()
        const lastId = readLastActive(storage)
        if (!lastId || lastId.startsWith('draft-')) return
        const sequence = ++openSequence.current
        getJson(`${API}/post?id=${encodeURIComponent(lastId)}`).then((data) => {
          if (!alive.current || sequence !== openSequence.current || dirty.current) return
          if (data?.post?.id !== lastId) return
          // 不重挂编辑器：正文由编辑器自己的 body 同步处理，省一次闪烁。
          setEditorPost({ ...data.post, libraryNote: true })
        }).catch((caught) => {
          if (!alive.current || sequence !== openSequence.current) return
          // 上次那篇已经不在了：别再记着它，安静回到空白页而不是弹错误。
          if (caught?.status === 404) clearLastActive(storage)
        })
      }, [])
      const requestDelete = () => {
        setDeleteError('')
        setDeleteTarget({ note: editorPost, libraryNote: !removedIds.current.has(editorPost.id) && isLibraryNote(editorPost, posts) })
      }
      const confirmDelete = async () => {
        if (!deleteTarget || deleteInFlight.current) return
        deleteInFlight.current = true
        setDeleteBusy(true)
        setDeleteError('')
        openSequence.current++
        // 先停掉待写的自动保存，避免删除之后又被写回一篇。
        dirty.current = false
        cancelPending()
        await saveQueue.current
        const { note, libraryNote } = deleteTarget
        let diskMoved = false
        try {
          const storage = storageOrNull()
          backupDraft(storage, note)
          if (libraryNote) {
            const result = await noteRequest(`${API}/trash`, {
              method: 'POST', headers: { 'content-type': 'application/json', 'x-luozhi-request': '1' },
              body: JSON.stringify({ id: note.id }),
            })
            if (result.ok !== true || result.id !== note.id || result.trashed !== true)
              throw new Error('删除接口未确认笔记已移入备份；保留本机草稿。')
            diskMoved = true
            removedIds.current.add(note.id)
            if (alive.current) setPosts((current) => current.filter((post) => post.id !== note.id))
          }
          removeDraft(storage, note.id)
          // 删掉的就是「上次打开」的那篇：别让它下次开机再被恢复出来。
          if (readLastActive(storage) === note.id) clearLastActive(storage)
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
      const rows = new Map(posts.map((post) => [post.id, post]))
      Object.values(drafts).forEach((post) => rows.set(post.id, post))
      const openSheet = async (name) => {
        const saved = await flush()
        if (!saved && dirty.current) return
        const note = saved || editorRef.current
        if (note.id.startsWith('draft-')) {
          setNotice('先写点内容，排版、配图和发布都基于正文。')
          return
        }
        setSheet(name)
      }
      const sheetProps = { note: editorPost, onClose: () => setSheet('') }
      return h('div', { className: 'lz-root' },
        h('style', null, CSS),
        h('aside', { className: 'lz-list', 'aria-label': '文章列表', hidden: !listOpen },
          h('div', { className: 'lz-list-head' },
            h('span', { className: 'lz-list-title' }, '笔记'),
          ),
          h('div', { className: 'lz-list-body' },
            [...rows.values()].map((post) => h('button', {
              key: post.id, type: 'button', className: 'lz-item',
              'data-active': String(post.id === editorPost.id), onClick: () => openPost(post),
            }, h('span', { className: 'lz-item-title' }, post.title || post.body?.split('\n')[0].slice(0, 28) || '未命名记录'))),
          ),
        ),
        h('main', { className: 'lz-workspace' },
          error ? h('div', { role: 'alert', className: 'lz-note-error' }, error,
            h('button', { className: 'lz-btn', type: 'button', onClick: loadPosts }, t('panel.retry'))) : null,
          h(Editor, {
            key: editorKey, post: editorPost, onChange: change,
            notice, saving, listOpen, onToggleList: () => setListOpen(!listOpen), onNew: newPost,
            menuRef: menuOutsideRef,
            onDelete: requestDelete,
            onSettings: () => setSheet('settings'),
            onTypeset: () => openSheet('typeset'),
            onImages: () => openSheet('images'),
            onPublish: () => openSheet('publish'),
            onSave: saveToLibrary,
            canDelete: Boolean(editorPost.title || editorPost.body || rows.has(editorPost.id)),
          }),
          deleteTarget ? h(DeleteDialog, { target: deleteTarget, busy: deleteBusy, error: deleteError,
            onCancel: () => { if (!deleteInFlight.current) setDeleteTarget(null) }, onConfirm: confirmDelete }) : null,
          sheet === 'typeset' ? h(panels.TypesetPanel, sheetProps) : null,
          sheet === 'images' ? h(panels.ImagesPanel, { ...sheetProps, onInsertImage: insertImage }) : null,
          sheet === 'publish' ? h(panels.PublishPanel, { ...sheetProps, settings }) : null,
          sheet === 'settings' ? h(panels.SettingsPanel, {
            settings,
            onClose: () => setSheet(''),
            onSaved: (next) => setSettings(next),
          }) : null,
        ),
      )
    }

    /* ------------------------------------------------------------------ *
     * Registration
     * ------------------------------------------------------------------ */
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
        }, LuozhiPanel))
      },
    }
  },
})






import { EditorState, RangeSetBuilder, StateField, Transaction } from '@codemirror/state'
import { EditorView, Decoration, ViewPlugin, WidgetType, keymap, placeholder, drawSelection } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown, markdownKeymap } from '@codemirror/lang-markdown'
import { syntaxTree, syntaxHighlighting, HighlightStyle } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { GFM } from '@lezer/markdown'
import { tablePreview, tableTheme } from './live-tables.js'

/**
 * 编辑器「实时排版」的主题色，与 Host 侧 lib/render.js 的 THEMES.ink 保持一致。
 * 写作台本身就是所见即所得：标题、引用、代码、链接都用这套颜色，而不是中性的 currentColor。
 * 默认 ink；将来切主题时把对应主题的色值传进来即可。
 */
export const EDITOR_THEMES = {
  ink: {
    accent: '#6E8CA6',
    soft: '#EEF3F7',
    quoteBg: '#EEF3F7',
    quoteInk: '#4A5568',
    codeBg: '#EEF3F7',
    codeInk: '#4A6B85',
    preBg: '#F7F8FA',
    preInk: '#33404D',
    h2Border: '#6E8CA6',
    body: '#3A4250',
    ink: '#1B2430',
  },
}

/** 默认主题，未知主题兜底回 ink。 */
export const DEFAULT_EDITOR_THEME = 'ink'

/** 取一套编辑器主题色，未知 id 回退 ink。 */
export function editorThemeColors(id) {
  return EDITOR_THEMES[id] || EDITOR_THEMES.ink
}

class TextMarker extends WidgetType {
  constructor(text) { super(); this.text = text }
  eq(other) { return this.text === other.text }
  toDOM(view) {
    const span = view.dom.ownerDocument.createElement('span')
    span.textContent = this.text
    span.setAttribute('aria-hidden', 'true')
    return span
  }
  ignoreEvent() { return false }
}

/**
 * 只放行三种图片来源：本机附件接口、http(s)、以及同源相对路径。
 * `javascript:`、`data:` 之类一律不渲染，正文永远只是文本。
 */
export function renderableImageSrc(src) {
  const raw = String(src ?? '').trim()
  if (raw === '') return ''
  if (raw.startsWith('/api/luozhi/asset')) return raw
  if (/^https?:\/\//i.test(raw)) return raw
  if (/^\/(?!\/)[^\s]*$/.test(raw)) return raw
  return ''
}

/** 解析一行 Markdown 图片语法；解析不出来就返回 null。 */
export function parseImageMarkdown(source) {
  const match = /^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)$/.exec(String(source ?? '').trim())
  if (!match) return null
  const src = renderableImageSrc(match[2])
  if (src === '') return null
  return { alt: match[1], src }
}

/** 正文里的图片在编辑态直接显示成图片；光标移上去仍会露出原始 Markdown。 */
class ImageWidget extends WidgetType {
  constructor(src, alt, block = false) { super(); this.src = src; this.alt = alt; this.block = block }
  eq(other) { return this.src === other.src && this.alt === other.alt && this.block === other.block }
  toDOM(view) {
    const doc = view.dom.ownerDocument
    const img = doc.createElement('img')
    img.setAttribute('src', this.src)
    img.setAttribute('alt', this.alt)
    img.setAttribute('loading', 'lazy')
    img.setAttribute('draggable', 'false')
    // 独占一行的图片用块级容器，段落里的图片只能是内联容器。
    const host = doc.createElement(this.block ? 'figure' : 'span')
    host.className = this.block ? 'lz-md-image' : 'lz-md-image lz-md-image-inline'
    // 图片高度要等加载完才知道，加载后必须重新测量，否则块级布局会按 0 高计算。
    img.addEventListener('load', () => view.requestMeasure())
    img.addEventListener('error', () => {
      host.dataset.failed = 'true'
      const note = doc.createElement('span')
      note.className = 'lz-md-image-failed'
      note.textContent = this.alt ? `图片加载失败：${this.alt}` : '图片加载失败'
      img.replaceWith(note)
      view.requestMeasure()
    })
    host.appendChild(img)
    if (this.block && this.alt) {
      const caption = doc.createElement('figcaption')
      caption.textContent = this.alt
      host.appendChild(caption)
    }
    return host
  }
  ignoreEvent() { return false }
}

/**
 * 图片位模型：`block` 表示图片独占一行。
 * 块级替换必须由 StateField 提供（见下方 imageField），内联替换才可以来自 ViewPlugin。
 */
export function imageModels(state) {
  const models = []
  syntaxTree(state).iterate({ enter(node) {
    if (node.name !== 'Image') return
    const parsed = parseImageMarkdown(state.doc.sliceString(node.from, node.to))
    if (parsed) {
      const line = state.doc.lineAt(node.from)
      models.push({ ...parsed, from: line.from, to: line.to, block: line.text.trim() === state.doc.sliceString(node.from, node.to).trim() })
    }
    return false
  } })
  return models
}

const lineTouched = (state, from, to) => state.selection.ranges.some((range) =>
  state.doc.lineAt(range.from).from <= to && state.doc.lineAt(range.to).to >= from)

/** 独占一行的图片：块级替换，只能交给 StateField。 */
export function blockImageDecorations(state) {
  return Decoration.set(imageModels(state)
    .filter((model) => model.block && !lineTouched(state, model.from, model.to))
    .map((model) => Decoration.replace({ widget: new ImageWidget(model.src, model.alt, true), block: true }).range(model.from, model.to)), true)
}

// CodeMirror 的硬约束：块级装饰不能来自插件，只能来自 StateField，
// 否则渲染时直接抛 RangeError("Block decorations may not be specified via plugins")。
const imageField = StateField.define({
  create: blockImageDecorations,
  update(value, transaction) {
    return transaction.docChanged || transaction.selection || syntaxTree(transaction.startState) !== syntaxTree(transaction.state)
      ? blockImageDecorations(transaction.state) : value
  },
  provide: (field) => EditorView.decorations.from(field),
})

export const imagePreview = imageField

// Only syntax, never document content, is hidden. Moving the caret to a line
// reveals its original Markdown. Selection ranges also reveal every touched line.
export function liveRanges(state, bounds = { from: 0, to: state.doc.length }) {
  const active = (from, to) => state.selection.ranges.some((r) =>
    state.doc.lineAt(r.from).from <= to && state.doc.lineAt(r.to).to >= from)
  const ranges = []
  const add = (from, to, value) => { if (to > from) ranges.push({ from, to, value }) }
  const hide = (from, to) => {
    // Inline replacements only: never cross line breaks (IME / vertical movement).
    if (!active(from, to) && state.doc.lineAt(from).number === state.doc.lineAt(to).number)
      add(from, to, Decoration.replace({}))
  }
  syntaxTree(state).iterate({ from: bounds.from, to: bounds.to, enter(node) {
    const name = node.name
    // Table blocks own their display and retain complete source while editing.
    if (name === 'Table') return false
    const { from, to } = node
    // 独占一行的图片由 imageField 按块级渲染；这里只处理段落里的内联图片。
    if (name === 'Image') {
      const raw = state.doc.sliceString(from, to)
      const parsed = active(from, to) ? null : parseImageMarkdown(raw)
      if (parsed && state.doc.lineAt(from).text.trim() !== raw.trim())
        add(from, to, Decoration.replace({ widget: new ImageWidget(parsed.src, parsed.alt) }))
      return false
    }
    if (/^ATXHeading[1-6]$/.test(name)) {
      ranges.push({ from: state.doc.lineAt(from).from, to: state.doc.lineAt(from).from,
        value: Decoration.line({ class: `lz-md-heading lz-md-h${name.slice(-1)}` }) })
    }
    if (name === 'StrongEmphasis') add(from, to, Decoration.mark({ class: 'lz-md-strong' }))
    if (name === 'Emphasis') add(from, to, Decoration.mark({ class: 'lz-md-em' }))
    if (name === 'InlineCode') add(from, to, Decoration.mark({ class: 'lz-md-code' }))
    if (name === 'Link') add(from, to, Decoration.mark({ class: 'lz-md-link' }))
    if (name === 'Blockquote') {
      for (let n = state.doc.lineAt(Math.max(from, bounds.from)).number; n <= state.doc.lineAt(Math.min(to, bounds.to)).number; n++) {
        const line = state.doc.line(n)
        ranges.push({ from: line.from, to: line.from, value: Decoration.line({ class: 'lz-md-quote' }) })
      }
    }
    if (name === 'FencedCode') {
      for (let n = state.doc.lineAt(Math.max(from, bounds.from)).number; n <= state.doc.lineAt(Math.min(to, bounds.to)).number; n++) {
        const line = state.doc.line(n)
        ranges.push({ from: line.from, to: line.from, value: Decoration.line({ class: 'lz-md-fenced' }) })
      }
    }
    if (name === 'ListMark' && /^[-*+]$/.test(state.doc.sliceString(from, to)) && !active(from, to))
      add(from, to, Decoration.replace({ widget: new TextMarker('•') }))
    if (name === 'TaskMarker' && !active(from, to))
      add(from, to, Decoration.replace({ widget: new TextMarker(/x/i.test(state.doc.sliceString(from, to)) ? '☑' : '☐') }))
    if (name === 'Strikethrough') add(from, to, Decoration.mark({ class: 'lz-md-strike' }))
    if (['EmphasisMark', 'CodeMark', 'HeaderMark', 'QuoteMark', 'StrikethroughMark'].includes(name) || (name === 'LinkMark' && node.node.parent?.name === 'Link')) hide(from, to)
    // A link's destination stays in the source but is hidden on inactive lines.
    if (name === 'URL' && node.node.parent?.name === 'Link') hide(from, to)
  } })
  return ranges
}

export function liveDecorations(state, bounds) {
  const builder = new RangeSetBuilder()
  const ranges = liveRanges(state, bounds).sort((a, b) => a.from - b.from || a.value.startSide - b.value.startSide || a.to - b.to)
  for (const { from, to, value } of ranges) builder.add(from, to, value)
  return builder.finish()
}

const livePreview = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = liveDecorations(view.state, view.viewport) }
  update(update) {
    if (update.docChanged || update.selectionSet || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state))
      this.decorations = liveDecorations(update.state, update.view.viewport)
  }
}, { decorations: (plugin) => plugin.decorations })

const highlighting = HighlightStyle.define([
  { tag: tags.processingInstruction, class: 'lz-md-marker' },
  { tag: tags.meta, class: 'lz-md-marker' },
  { tag: tags.monospace, class: 'lz-md-code' },
])

/** 用一套主题色生成编辑器样式：标题、引用、代码、链接不再只是 currentColor。 */
function themeFor(colors) {
  const c = colors || EDITOR_THEMES.ink
  return EditorView.theme({
    '&': { fontSize: '16px', backgroundColor: 'transparent', color: 'inherit' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'inherit', lineHeight: '1.85', overflow: 'visible' },
    '.cm-content': { padding: '0', minHeight: '48vh', caretColor: 'currentColor', overflowWrap: 'anywhere' },
    '.cm-line': { padding: '0' },
    '.cm-placeholder': { color: 'inherit', opacity: '.28' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'currentColor' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'color-mix(in srgb,currentColor 15%,transparent)' },
    '.lz-md-heading': { fontWeight: '700', lineHeight: '1.4', paddingTop: '.45em', paddingBottom: '.2em', color: c.ink },
    '.lz-md-h1': { fontSize: '1.75em', borderBottom: `2px solid ${c.accent}`, paddingBottom: '.3em' },
    '.lz-md-h2': { fontSize: '1.45em', borderLeft: `4px solid ${c.accent}`, paddingLeft: '.5em', color: c.ink },
    '.lz-md-h3': { fontSize: '1.22em', color: c.accent },
    '.lz-md-h4, .lz-md-h5, .lz-md-h6': { fontSize: '1.08em', color: c.accent },
    '.lz-md-strong': { fontWeight: '700', color: c.ink },
    '.lz-md-em': { fontStyle: 'italic' },
    '.lz-md-code': { fontFamily: 'ui-monospace,Consolas,monospace', fontSize: '.9em', backgroundColor: c.codeBg, color: c.codeInk, borderRadius: '3px', padding: '1px 3px' },
    '.lz-md-fenced': { fontFamily: 'ui-monospace,Consolas,monospace', fontSize: '.9em', backgroundColor: c.preBg, color: c.preInk, paddingLeft: '14px', paddingRight: '14px', paddingTop: '6px', paddingBottom: '6px' },
    '.lz-md-quote': { borderLeft: `3px solid ${c.accent}`, backgroundColor: c.quoteBg, color: c.quoteInk, paddingLeft: '16px', paddingRight: '12px' },
    '.lz-md-link': { textDecoration: 'underline', textUnderlineOffset: '3px', color: c.accent },
    '.lz-md-marker': { opacity: '.4' },
    '.lz-md-strike': { textDecoration: 'line-through' },
    // 块级装饰不能有纵向 margin（CodeMirror 用它算行高），间距用 padding。
    '.lz-md-image': { padding: '.5em 0', display: 'block' },
    '.lz-md-image img': { display: 'block', maxWidth: '100%', height: 'auto', borderRadius: '10px' },
    '.lz-md-image figcaption': { marginTop: '.4em', fontSize: '.78em', opacity: '.55', lineHeight: '1.5' },
    '.lz-md-image-inline': { display: 'inline-block', verticalAlign: 'bottom' },
    '.lz-md-image-inline img': { display: 'inline-block', maxWidth: '100%', maxHeight: '10em', height: 'auto', borderRadius: '4px' },
    '.lz-md-image-failed': { display: 'inline-block', padding: '6px 10px', borderRadius: '6px', fontSize: '.82em', opacity: '.7', backgroundColor: 'color-mix(in srgb,currentColor 6%,transparent)' },
  })
}

export function syncMarkdown(view, body) {
  const previous = view.state.doc.toString()
  if (previous === body) return true
  if (view.composing) return false
  let from = 0, oldEnd = previous.length, newEnd = body.length
  while (from < oldEnd && from < newEnd && previous[from] === body[from]) from++
  while (oldEnd > from && newEnd > from && previous[oldEnd - 1] === body[newEnd - 1]) { oldEnd--; newEnd-- }
  view.dispatch({ changes: { from, to: oldEnd, insert: body.slice(from, newEnd) }, annotations: Transaction.addToHistory.of(false) })
  return true
}

export function createMarkdownEditor(parent, body, onChange, themeId = 'ink') {
  const colors = editorThemeColors(themeId)
  const view = new EditorView({
    parent,
    state: EditorState.create({ doc: body, extensions: [
      markdown({ extensions: GFM }), history(), drawSelection(), EditorView.lineWrapping,
      keymap.of([...markdownKeymap, ...defaultKeymap, ...historyKeymap]),
      placeholder('开始书写…'), themeFor(colors), syntaxHighlighting(highlighting), livePreview, imagePreview, tablePreview, tableTheme,
      EditorView.contentAttributes.of({ 'aria-label': '正文', 'aria-multiline': 'true', spellcheck: 'false' }),
      EditorView.updateListener.of((update) => { if (update.docChanged) onChange(update.state.doc.toString()) }),
    ] }),
  })
  return view
}

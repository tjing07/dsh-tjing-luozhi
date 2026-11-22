import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, ViewPlugin } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'

const literal = (text) => text.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])/g, '$1')
const skipped = new Set(['EmphasisMark', 'CodeMark', 'StrikethroughMark', 'LinkMark', 'URL', 'LinkTitle'])
const tags = { StrongEmphasis: 'strong', Emphasis: 'em', InlineCode: 'code', Strikethrough: 's', Link: 'span' }

// Safe inline presentation: only known elements and text nodes, never raw HTML,
// image requests, or clickable URLs. Original cell offsets remain editable.
function inlineTokens(state, node) {
  if (skipped.has(node.name)) return []
  const source = state.doc.sliceString(node.from, node.to)
  if (node.name === 'Image') return [{ text: source }]
  if (node.name === 'Escape') return [{ text: literal(source) }]
  if (node.name === 'InlineCode') {
    const marks = node.getChildren('CodeMark')
    let code = state.doc.sliceString(marks[0]?.to ?? node.from, marks.at(-1)?.from ?? node.to)
    code = code.replace(/(\\+)\|/g, (_, slashes) => (slashes.length % 2 ? slashes.slice(1) : slashes) + '|')
    if (code.startsWith(' ') && code.endsWith(' ') && code.trim()) code = code.slice(1, -1)
    return [{ tag: 'code', children: [{ text: code }] }]
  }
  const tokens = []
  let position = node.from
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from > position) tokens.push({ text: state.doc.sliceString(position, child.from) })
    tokens.push(...inlineTokens(state, child))
    position = child.to
  }
  if (position < node.to) tokens.push({ text: state.doc.sliceString(position, node.to) })
  if (tags[node.name]) return [{ tag: tags[node.name], children: tokens }]
  return tokens
}

function cellsInRow(state, row) {
  const delimiters = row.getChildren('TableDelimiter')
  const boundaries = [row.from, ...delimiters.flatMap((d) => [d.from, d.to]), row.to]
  const segments = []
  for (let i = 0; i < boundaries.length - 1; i += 2) segments.push([boundaries[i], boundaries[i + 1]])
  if (delimiters[0]?.from === row.from) segments.shift()
  if (delimiters.at(-1)?.to === row.to) segments.pop()
  const nodes = row.getChildren('TableCell')
  return segments.map(([start, end]) => {
    const raw = state.doc.sliceString(start, end)
    const from = start + raw.length - raw.trimStart().length
    const to = Math.max(from, end - (raw.length - raw.trimEnd().length))
    const node = nodes.find((n) => n.from >= from && n.to <= to)
    return { from, to, text: state.doc.sliceString(from, to), tokens: node ? inlineTokens(state, node) : [] }
  })
}

export function tableModels(state) {
  const tables = []
  syntaxTree(state).iterate({ enter(cursor) {
    if (cursor.name !== 'Table') return
    // Nested list/blockquote tables retain source: their prefix mapping and
    // surrounding block semantics need a separate editor implementation.
    if (cursor.node.parent?.name !== 'Document') return false
    const node = cursor.node
    const headerNode = node.getChild('TableHeader')
    const delimiter = node.getChildren('TableDelimiter')[0]
    if (!headerNode || !delimiter) return false
    const header = cellsInRow(state, headerNode)
    let rules = state.doc.sliceString(delimiter.from, delimiter.to).trim()
    rules = rules.replace(/^\|/, '').replace(/\|$/, '')
    const align = rules.split('|').map((rule) => {
      rule = rule.trim()
      return rule.startsWith(':') && rule.endsWith(':') ? 'center' : rule.endsWith(':') ? 'right' : 'left'
    })
    const rows = node.getChildren('TableRow').map((row) => {
      const cells = cellsInRow(state, row).slice(0, header.length)
      while (cells.length < header.length) cells.push({ from: row.to, to: row.to, text: '', tokens: [] })
      return cells
    })
    tables.push({ from: node.from, to: node.to, header, align, rows, source: state.doc.sliceString(node.from, node.to) })
    return false
  } })
  return tables
}

export const tableFocus = StateEffect.define()
const tableFocusState = StateField.define({
  create: () => true,
  update(value, transaction) {
    for (const effect of transaction.effects) if (effect.is(tableFocus)) value = effect.value
    return value
  },
})

export function tableIsActive(state, table) {
  if (state.field(tableFocusState, false) === false) return false
  return state.selection.ranges.some((range) => range.from <= table.to && range.to >= table.from)
}

function appendTokens(doc, parent, tokens) {
  for (const token of tokens) {
    if (token.text !== undefined) parent.appendChild(doc.createTextNode(token.text))
    else {
      const child = doc.createElement(token.tag)
      appendTokens(doc, child, token.children)
      parent.appendChild(child)
    }
  }
}

class TableWidget extends WidgetType {
  constructor(model) { super(); this.model = model }
  eq(other) { return this.model.from === other.model.from && this.model.source === other.model.source }
  toDOM(view) {
    const doc = view.dom.ownerDocument
    const wrapper = doc.createElement('div')
    wrapper.className = 'lz-md-table-wrap'
    wrapper.tabIndex = 0
    wrapper.setAttribute('role', 'group')
    wrapper.setAttribute('aria-label', 'Markdown 表格，按 Enter 编辑源码')
    wrapper.title = '点击单元格或按 Enter 编辑表格源码'
    const edit = (position) => {
      view.dispatch({ selection: { anchor: position }, scrollIntoView: true })
      view.focus()
    }
    wrapper.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault()
        event.stopPropagation()
        edit(this.model.header[0]?.from ?? this.model.from)
      }
    })
    const table = doc.createElement('table')
    const caption = doc.createElement('caption')
    caption.textContent = '点击单元格编辑 · Enter 编辑'
    table.appendChild(caption)
    const appendRow = (parent, cells, heading) => {
      const row = doc.createElement('tr')
      cells.forEach((cell, index) => {
        const element = doc.createElement(heading ? 'th' : 'td')
        if (heading) element.scope = 'col'
        element.style.textAlign = this.model.align[index] || 'left'
        appendTokens(doc, element, cell.tokens)
        element.addEventListener('click', (event) => {
          if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return
          event.preventDefault()
          event.stopPropagation()
          edit(cell.from)
        })
        row.appendChild(element)
      })
      parent.appendChild(row)
    }
    const head = doc.createElement('thead')
    appendRow(head, this.model.header, true)
    table.appendChild(head)
    const body = doc.createElement('tbody')
    this.model.rows.forEach((cells) => appendRow(body, cells, false))
    table.appendChild(body)
    wrapper.appendChild(table)
    return wrapper
  }
  // Native click handles mouse and touch; let horizontal touch scrolling remain
  // native, and keep CM from moving the selection on pointerdown first.
  ignoreEvent() { return true }
}

export function tableDecorations(state) {
  return Decoration.set(tableModels(state)
    .filter((table) => !tableIsActive(state, table))
    .map((table) => Decoration.replace({ widget: new TableWidget(table), block: true }).range(table.from, table.to)), true)
}

// Multiline block replacements MUST be supplied directly from a StateField,
// not a ViewPlugin: CodeMirror uses them before computing vertical layout.
const tableField = StateField.define({
  create: tableDecorations,
  update(value, transaction) {
    return transaction.docChanged || transaction.selection || transaction.effects.some((effect) => effect.is(tableFocus)) || syntaxTree(transaction.startState) !== syntaxTree(transaction.state)
      ? tableDecorations(transaction.state) : value
  },
  provide: (field) => EditorView.decorations.from(field),
})

const focusTracker = ViewPlugin.fromClass(class {
  constructor(view) {
    this.view = view
    this.disposed = false
    this.pending = false
    this.schedule = () => {
      if (this.pending || this.disposed) return
      this.pending = true
      queueMicrotask(() => {
        this.pending = false
        if (this.disposed || view.composing) return
        const focused = view.hasFocus
        if (focused !== view.state.field(tableFocusState)) view.dispatch({ effects: tableFocus.of(focused) })
      })
    }
    view.contentDOM.addEventListener('compositionend', this.schedule)
    this.schedule()
  }
  update(update) { if (update.focusChanged) this.schedule() }
  destroy() {
    this.disposed = true
    this.view.contentDOM.removeEventListener('compositionend', this.schedule)
  }
})

export const tablePreview = [tableFocusState, tableField, focusTracker]

export const tableTheme = EditorView.theme({
  '.lz-md-table-wrap': { maxWidth: '100%', overflowX: 'auto', margin: '12px 0', paddingBottom: '4px', cursor: 'text' },
  '.lz-md-table-wrap:focus-visible': { outline: '2px solid color-mix(in srgb,currentColor 30%,transparent)', outlineOffset: '2px' },
  '.lz-md-table-wrap table': { borderCollapse: 'collapse', width: '100%', fontSize: '.92em', lineHeight: '1.65' },
  '.lz-md-table-wrap th, .lz-md-table-wrap td': { border: '1px solid color-mix(in srgb,currentColor 16%,transparent)', padding: '8px 12px', minWidth: '90px', verticalAlign: 'top', overflowWrap: 'anywhere' },
  '.lz-md-table-wrap caption': { captionSide: 'bottom', textAlign: 'right', fontSize: '11px', opacity: '.45', paddingTop: '4px' },
  '.lz-md-table-wrap th': { fontWeight: '650', backgroundColor: 'color-mix(in srgb,currentColor 4%,transparent)' },
  '.lz-md-table-wrap code': { fontFamily: 'ui-monospace,Consolas,monospace', fontSize: '.92em', backgroundColor: 'color-mix(in srgb,currentColor 5%,transparent)', borderRadius: '3px' },
})

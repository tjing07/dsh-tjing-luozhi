/**
 * Dependency-free Markdown parsing for Luo Zhi.
 *
 * The library has to stay installable as a linked directory, so this module
 * parses the subset a post actually uses and emits a small block tree that the
 * platform renderers turn into inline-styled HTML or plain text. Anything it
 * does not understand survives as paragraph text rather than disappearing.
 */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/**
 * Escape the five HTML-significant characters.
 */
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ESCAPES[ch])
}

/**
 * Accept only URLs that cannot execute script when rendered into a document:
 * http(s), mailto, and relative paths. Everything else becomes `#`.
 */
export function safeUrl(value) {
  const url = String(value ?? '').trim()
  if (url === '') return '#'
  if (/^(https?:|mailto:)/i.test(url)) return url
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return '#'
  return url
}

const HR = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/
const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+-]*)\s*$/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const QUOTE = /^\s{0,3}>\s?(.*)$/
const LIST_ITEM = /^\s{0,3}([-*+]|\d{1,9}[.)])\s+(.*)$/
const IMAGE_LINE = /^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/
const TABLE_RULE_CELL = /^:?-{3,}:?$/

/** True when the line starts a non-paragraph block. */
function startsBlock(line) {
  return HR.test(line)
    || FENCE.test(line)
    || HEADING.test(line)
    || QUOTE.test(line)
    || LIST_ITEM.test(line)
    || IMAGE_LINE.test(line)
}

/** Split on unescaped pipes only, retaining empty cells and escaped backslashes. */
function tableCells(line) {
  const source = line.trim()
  const cells = []
  let cell = ''
  let slashes = 0
  let hasPipe = false
  let leadingPipe = false
  let trailingPipe = false
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (char === '|' && slashes % 2 === 0) {
      hasPipe = true
      if (index === 0) leadingPipe = true
      trailingPipe = index === source.length - 1
      cells.push(cell.trim())
      cell = ''
    } else if (char === '|') {
      // Only consume the slash escaping this pipe; preserve all other escapes.
      cell = cell.slice(0, -1) + '|'
    } else {
      cell += char
    }
    slashes = char === '\\' ? slashes + 1 : 0
  }
  cells.push(cell.trim())
  if (leadingPipe) cells.shift()
  if (trailingPipe) cells.pop()
  return { cells, hasPipe }
}

/** A table needs matching header/rule columns and at least one real pipe. */
function tableHeader(lines, index) {
  if (index + 1 >= lines.length || !lines[index].trim()) return null
  const header = tableCells(lines[index])
  const rule = tableCells(lines[index + 1])
  if ((!header.hasPipe && !rule.hasPipe)
    || header.cells.length !== rule.cells.length
    || !rule.cells.length
    || !rule.cells.every((cell) => TABLE_RULE_CELL.test(cell))) return null
  return {
    header: header.cells,
    align: rule.cells.map((cell) => cell.startsWith(':')
      ? (cell.endsWith(':') ? 'center' : 'left')
      : (cell.endsWith(':') ? 'right' : null)),
  }
}

/**
 * Parse Markdown into blocks.
 * @param {string} markdown - source text.
 * @returns {Array<object>} block list in document order.
 */
export function parseBlocks(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (line.trim() === '') {
      i += 1
      continue
    }

    const fence = FENCE.exec(line)
    if (fence) {
      const marker = fence[1]
      const close = new RegExp('^\\s{0,3}' + marker[0] + '{' + marker.length + ',}\\s*$')
      const body = []
      i += 1
      while (i < lines.length && !close.test(lines[i])) {
        body.push(lines[i])
        i += 1
      }
      if (i < lines.length) i += 1
      blocks.push({ type: 'code', lang: fence[2] || '', code: body.join('\n') })
      continue
    }

    if (HR.test(line)) {
      blocks.push({ type: 'hr' })
      i += 1
      continue
    }

    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] })
      i += 1
      continue
    }

    if (QUOTE.test(line)) {
      const buffer = []
      while (i < lines.length && QUOTE.test(lines[i])) {
        buffer.push(QUOTE.exec(lines[i])[1])
        i += 1
      }
      blocks.push({ type: 'quote', text: buffer.join('\n') })
      continue
    }

    if (LIST_ITEM.test(line)) {
      const ordered = /^\s{0,3}\d/.test(line)
      const items = []
      while (i < lines.length && LIST_ITEM.test(lines[i])) {
        items.push(LIST_ITEM.exec(lines[i])[2])
        i += 1
      }
      blocks.push({ type: 'list', ordered, items })
      continue
    }

    const image = IMAGE_LINE.exec(line)
    if (image) {
      blocks.push({ type: 'image', alt: image[1], src: image[2], title: image[3] || '' })
      i += 1
      continue
    }

    const table = tableHeader(lines, i)
    if (table) {
      const rows = []
      i += 2
      while (i < lines.length && lines[i].trim() !== '' && !startsBlock(lines[i])) {
        const cells = tableCells(lines[i]).cells
        // GFM: body rows may omit cells; excess cells do not add columns.
        rows.push(Array.from({ length: table.header.length }, (_, column) => cells[column] ?? ''))
        i += 1
      }
      blocks.push({ type: 'table', ...table, rows })
      continue
    }

    const buffer = []
    while (i < lines.length && lines[i].trim() !== '' && !startsBlock(lines[i]) && !tableHeader(lines, i)) {
      buffer.push(lines[i].trim())
      i += 1
    }
    if (buffer.length > 0) blocks.push({ type: 'paragraph', text: buffer.join('\n') })
  }

  return blocks
}

/**
 * Render inline Markdown to HTML with the caller's inline styles.
 * @param {string} text - inline source.
 * @param {Record<string, string>} styles - style attributes for img/a/code.
 * @returns {string} HTML fragment.
 */
export function inlineHtml(text, styles = {}) {
  const codes = []
  let work = String(text ?? '').replace(/`([^`]+)`/g, (_, code) => {
    codes.push(code)
    return '\u0000' + (codes.length - 1) + '\u0000'
  })

  work = escapeHtml(work)
  work = work.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g,
    (_, alt, src) => `<img src="${escapeHtml(safeUrl(src))}" alt="${alt}" style="${styles.img || ''}">`)
  work = work.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,
    (_, label, href) => `<a href="${escapeHtml(safeUrl(href))}" style="${styles.a || ''}">${label}</a>`)
  work = work.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  work = work.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
  work = work.replace(/\u0000(\d+)\u0000/g,
    (_, index) => `<code style="${styles.code || ''}">${escapeHtml(codes[Number(index)])}</code>`)
  return work.replace(/\n/g, '<br>')
}

/**
 * Strip inline Markdown down to readable text.
 * @param {string} text - inline source.
 * @returns {string} plain text.
 */
export function inlineText(text) {
  return String(text ?? '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
}

/**
 * Flatten blocks to plain-text paragraphs, the material platform captions are cut from.
 * @param {Array<object>} blocks - parsed blocks.
 * @returns {string[]} one string per visual paragraph.
 */
export function blocksToParagraphs(blocks) {
  const out = []
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
        out.push(inlineText(block.text))
        break
      case 'paragraph':
        out.push(inlineText(block.text).replace(/\n/g, ' '))
        break
      case 'quote':
        out.push(inlineText(block.text).replace(/\n/g, ' '))
        break
      case 'list':
        for (const item of block.items) out.push((block.ordered ? '· ' : '· ') + inlineText(item))
        break
      case 'code':
        out.push(block.code)
        break
      case 'table':
        for (const row of block.rows) out.push(row.map(inlineText).join(' / '))
        break
      default:
        break
    }
  }
  return out.map((line) => line.trim()).filter((line) => line.length > 0)
}

/**
 * Count characters the way Chinese platforms do: code points, not UTF-16 units.
 * @param {string} text - measured text.
 * @returns {number} code point count.
 */
export function countChars(text) {
  return [...String(text ?? '')].length
}

/**
 * Truncate to a code point budget, appending an ellipsis only when cut.
 * @param {string} text - source text.
 * @param {number} max - maximum code points.
 * @returns {string} shortened text.
 */
export function truncateChars(text, max) {
  const chars = [...String(text ?? '')]
  if (chars.length <= max) return chars.join('')
  if (max <= 1) return chars.slice(0, max).join('')
  return chars.slice(0, max - 1).join('') + '…'
}

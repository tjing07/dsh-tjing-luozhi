/**
 * Platform renderers.
 *
 * Each renderer turns the parsed block tree into the shape one platform
 * accepts, then reports the constraint violations it can prove locally. The
 * renderers never invent content: what is not in the master copy is not in a
 * variant.
 */

import { blocksToParagraphs, countChars, escapeHtml, inlineHtml, inlineText, safeUrl, truncateChars } from './markdown.js'
import { getPlatform } from './platforms.js'

/** Palette shared by every variant (mist blue on ink, matching the design). */
export const PALETTE = {
  ink: '#1B2430',
  body: '#3A4250',
  muted: '#6B7280',
  accent: '#6E8CA6',
  accentSoft: '#EEF3F7',
  rule: '#E6EAEE',
  paper: '#FBFAF8',
}

const FONT = '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif'
const MONO = '"JetBrains Mono",Consolas,"Courier New",monospace'

/**
 * WeChat colour themes. `ink` is the original palette and must stay
 * byte-identical; `mist` leans light grey-blue, `paper` leans warm off-white,
 * `jade` leans muted green. The four newer themes (`indigo`, `vermilion`,
 * `violet`, `amber`) are deliberately higher-saturation so a heading change is
 * obvious at a glance. A theme only changes colours: structure, tags and the
 * inline-style syntax are shared by all.
 */
export const THEMES = {
  ink: {
    body: PALETTE.body,
    accent: PALETTE.accent,
    soft: PALETTE.accentSoft,
    quoteBg: PALETTE.accentSoft,
    quoteInk: '#4A5568',
    codeBg: PALETTE.accentSoft,
    codeInk: '#4A6B85',
    preBg: '#F7F8FA',
    preInk: '#33404D',
    h2Border: PALETTE.accent,
  },
  mist: {
    body: '#46525F',
    accent: '#5C7C99',
    soft: '#EDF1F5',
    quoteBg: '#EDF2F6',
    quoteInk: '#52616E',
    codeBg: '#E9EFF4',
    codeInk: '#44637D',
    preBg: '#F2F5F8',
    preInk: '#3A4653',
    h2Border: '#7C97AE',
  },
  paper: {
    body: '#4A4038',
    accent: '#9A7B5F',
    soft: '#F4EFE7',
    quoteBg: '#F5F0E8',
    quoteInk: '#5A5048',
    codeBg: '#F2ECE2',
    codeInk: '#7A5F45',
    preBg: '#F7F3EC',
    preInk: '#3E372F',
    h2Border: '#B08D6E',
  },
  jade: {
    body: '#35423C',
    accent: '#3F7A63',
    soft: '#EBF3EF',
    quoteBg: '#EDF5F1',
    quoteInk: '#43584F',
    codeBg: '#E6F0EB',
    codeInk: '#2F6650',
    preBg: '#F3F7F5',
    preInk: '#2C3A34',
    h2Border: '#528C74',
  },
  indigo: {
    body: '#2E3550',
    accent: '#3F5BD9',
    soft: '#EDF0FB',
    quoteBg: '#F0F2FC',
    quoteInk: '#465078',
    codeBg: '#ECF0FB',
    codeInk: '#3D54B8',
    preBg: '#F4F5FC',
    preInk: '#2E3750',
    h2Border: '#3F5BD9',
  },
  vermilion: {
    body: '#4A2E2B',
    accent: '#D4493E',
    soft: '#FBEDEB',
    quoteBg: '#FBF0EE',
    quoteInk: '#6B4A46',
    codeBg: '#FBEEEC',
    codeInk: '#B23C33',
    preBg: '#FBF3F2',
    preInk: '#46302D',
    h2Border: '#D4493E',
  },
  violet: {
    body: '#3C2E50',
    accent: '#7C4DD6',
    soft: '#F3EDFB',
    quoteBg: '#F5F0FC',
    quoteInk: '#5B4A78',
    codeBg: '#F2ECFA',
    codeInk: '#683CB8',
    preBg: '#F7F3FC',
    preInk: '#3E3250',
    h2Border: '#7C4DD6',
  },
  amber: {
    body: '#4A3D20',
    accent: '#C17F1B',
    soft: '#FAF1E2',
    quoteBg: '#FBF3E7',
    quoteInk: '#6B5834',
    codeBg: '#FAF0DF',
    codeInk: '#A06A12',
    preBg: '#FBF5EB',
    preInk: '#453A20',
    h2Border: '#C17F1B',
  },
}

/** 默认主题，也是未知主题的兜底。 */
export const DEFAULT_WECHAT_THEME = 'ink'

/** 主题 id 清单，前端渲染主题切换按钮时用它保持与后端一致。 */
export const THEME_IDS = Object.keys(THEMES)

/**
 * Inline styles for WeChat, which drops anything not inlined.
 * @param {object} theme - one entry of {@link THEMES}.
 * @returns {Record<string, string>} style attributes keyed by tag.
 */
function wechatStyles(theme) {
  return {
    wrap: `font-family:${FONT};font-size:16px;line-height:1.9;color:${theme.body};letter-spacing:0.3px;word-break:break-word;`,
    h1: `font-size:23px;font-weight:700;line-height:1.35;color:${PALETTE.ink};margin:0 0 8px;padding-bottom:12px;border-bottom:2px solid ${theme.accent};`,
    h2: `font-size:19px;font-weight:700;line-height:1.5;color:${PALETTE.ink};margin:30px 0 14px;padding:2px 0 2px 12px;border-left:4px solid ${theme.accent};`,
    h3: `font-size:16px;font-weight:700;line-height:1.5;color:${theme.accent};margin:26px 0 12px;`,
    p: 'margin:0 0 18px;line-height:1.9;',
    strong: `font-weight:600;color:${PALETTE.ink};`,
    a: `color:${theme.accent};text-decoration:none;border-bottom:1px solid ${theme.soft};`,
    code: `font-family:${MONO};font-size:14px;background:${theme.codeBg};color:${theme.codeInk};padding:2px 5px;border-radius:4px;`,
    pre: `font-family:${MONO};font-size:13px;line-height:1.75;background:${theme.preBg};color:${theme.preInk};padding:14px 16px;border-radius:8px;overflow-x:auto;margin:0 0 20px;`,
    quote: `margin:0 0 20px;padding:12px 16px;background:${theme.quoteBg};border-left:3px solid ${theme.accent};color:${theme.quoteInk};font-size:15px;`,
    ul: 'margin:0 0 18px;padding-left:22px;',
    ol: 'margin:0 0 18px;padding-left:22px;',
    li: 'margin:0 0 8px;line-height:1.85;',
    img: 'max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto 20px;',
    hr: `border:none;border-top:1px solid ${PALETTE.rule};margin:30px 0;`,
    table: `width:100%;border-collapse:collapse;margin:0 0 20px;font-size:14px;`,
    th: `border:1px solid ${PALETTE.rule};background:${theme.soft};padding:8px 10px;text-align:left;color:${PALETTE.ink};font-weight:600;`,
    td: `border:1px solid ${PALETTE.rule};padding:8px 10px;`,
  }
}

/** 每套主题预先算好的样式表。 */
const STYLES = Object.fromEntries(
  Object.entries(THEMES).map(([id, theme]) => [id, wechatStyles(theme)]),
)

/** 每套主题的内联元素样式（img/a/code）。 */
const INLINE_STYLES = Object.fromEntries(
  Object.entries(STYLES).map(([id, style]) => [id, { img: style.img, a: style.a, code: style.code }]),
)

/**
 * Render blocks to a WeChat-safe HTML fragment.
 * @param {Array<object>} blocks - parsed blocks.
 * @param {{ theme?: 'ink'|'mist'|'paper'|'jade', footnotes?: boolean, macCode?: boolean }} [options] - colour theme and enhancements.
 * @returns {string} inline-styled HTML.
 */
export function renderWechatHtml(blocks, options = {}) {
  const themeId = Object.prototype.hasOwnProperty.call(STYLES, options?.theme) ? options.theme : DEFAULT_WECHAT_THEME
  const W = STYLES[themeId]
  const T = THEMES[themeId]
  const inlineStyles = INLINE_STYLES[themeId]
  const useFootnotes = options?.footnotes === true
  const useMacCode = options?.macCode === true
  const collectedLinks = []

  const renderInline = (rawText) => {
    if (!useFootnotes) return inlineHtml(rawText, inlineStyles)
    const rewritten = String(rawText ?? '').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, url) => {
      let idx = collectedLinks.findIndex((row) => row.url === url)
      if (idx === -1) {
        collectedLinks.push({ label: inlineText(label), url })
        idx = collectedLinks.length - 1
      }
      return `${label}\u0001${idx + 1}\u0001`
    })
    return inlineHtml(rewritten, inlineStyles).replace(
      /\u0001(\d+)\u0001/g,
      (_, n) => `<sup style="color:${T.accent};font-size:12px;font-weight:600;margin-left:2px;">[${n}]</sup>`,
    )
  }

  const out = []
  for (const block of blocks) {
    switch (block.type) {
      case 'heading': {
        const level = block.level === 1 ? 'h1' : block.level === 2 ? 'h2' : 'h3'
        out.push(`<${level} style="${W[level]}">${renderInline(block.text)}</${level}>`)
        break
      }
      case 'paragraph':
        out.push(`<p style="${W.p}">${renderInline(block.text)}</p>`)
        break
      case 'quote':
        out.push(`<blockquote style="${W.quote}">${renderInline(block.text)}</blockquote>`)
        break
      case 'list': {
        const tag = block.ordered ? 'ol' : 'ul'
        const items = block.items
          .map((item) => `<li style="${W.li}">${renderInline(item)}</li>`)
          .join('')
        out.push(`<${tag} style="${block.ordered ? W.ol : W.ul}">${items}</${tag}>`)
        break
      }
      case 'code':
        if (useMacCode) {
          const langBadge = block.lang
            ? `<span style="float:right;font-size:11px;color:${PALETTE.muted};font-family:${MONO};">${escapeHtml(block.lang)}</span>`
            : ''
          const headerBar = `<section style="padding:9px 14px;background:${T.soft};border-radius:8px 8px 0 0;line-height:1;">`
            + `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#FF5F56;margin-right:6px;"></span>`
            + `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#FFBD2E;margin-right:6px;"></span>`
            + `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#27C93F;"></span>`
            + `${langBadge}</section>`
          const preStyle = W.pre.replace('border-radius:8px;', 'border-radius:0 0 8px 8px;margin-top:0;')
          out.push(`<section style="margin:0 0 20px;">${headerBar}<pre style="${preStyle}"><code>${escapeHtml(block.code)}</code></pre></section>`)
        } else {
          out.push(`<pre style="${W.pre}"><code>${escapeHtml(block.code)}</code></pre>`)
        }
        break
      case 'image':
        out.push(`<p style="margin:0 0 20px;text-align:center;"><img src="${escapeHtml(safeUrl(block.src))}" alt="${escapeHtml(block.alt)}" style="${W.img}"></p>`)
        break
      case 'hr':
        out.push(`<hr style="${W.hr}">`)
        break
      case 'table': {
        // Only parsed alignment keywords may enter an HTML attribute. Older
        // callers without `align` retain the original left-aligned rendering.
        const alignment = (column) => ['left', 'center', 'right'].includes(block.align?.[column])
          ? `text-align:${block.align[column]};` : ''
        const head = block.header.map((cell, column) => `<th scope="col" style="${W.th}${alignment(column)}">${renderInline(cell)}</th>`).join('')
        const body = block.rows
          .map((row) => `<tr>${row.map((cell, column) => `<td style="${W.td}${alignment(column)}">${renderInline(cell)}</td>`).join('')}</tr>`)
          .join('')
        out.push(`<table style="${W.table}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`)
        break
      }
      default:
        break
    }
  }

  if (useFootnotes && collectedLinks.length > 0) {
    const refs = collectedLinks
      .map((item, idx) => `<p style="margin:0 0 6px;font-size:13px;line-height:1.6;color:${PALETTE.muted};word-break:break-all;">[${idx + 1}] ${escapeHtml(item.label)}：${escapeHtml(item.url)}</p>`)
      .join('')
    out.push(`<hr style="${W.hr}"><h3 style="font-size:14px;font-weight:600;color:${PALETTE.ink};margin:0 0 10px;">参考链接</h3>${refs}`)
  }

  return `<section style="${W.wrap}">\n${out.join('\n')}\n</section>`
}

/**
 * Render a visually-styled preview of any plain-text platform (小红书 / 头条 /
 * 抖音 / 博客). Unlike WeChat's strict inline-only output, this is a local
 * preview: it reuses the same block → inline-styled HTML pipeline but keeps the
 * title as a coloured masthead so the panel reads as "designed", not as raw text.
 *
 * The returned HTML is preview-only and is never the text that gets copied or
 * published — those still come from `variant.text` / `variant.markdown`.
 *
 * @param {Array<object>} blocks - parsed blocks (title already stripped).
 * @param {object} meta - post metadata (`title`, `tags`).
 * @param {{ theme?: string, platform?: string }} [options] - theme id and platform id.
 * @returns {string} inline-styled HTML fragment.
 */
export function renderRichHtml(blocks, meta, options = {}) {
  const themeId = Object.prototype.hasOwnProperty.call(THEMES, options?.theme) ? options.theme : DEFAULT_WECHAT_THEME
  const theme = THEMES[themeId]
  const inlineStyles = INLINE_STYLES[themeId]
  const title = inlineText(meta?.title ?? '')
  const tags = Array.isArray(meta?.tags) ? meta.tags.filter(Boolean) : []

  const parts = []
  if (title) {
    parts.push(`<h1 style="font-size:24px;font-weight:700;line-height:1.4;color:${PALETTE.ink};margin:0 0 6px;padding-bottom:10px;border-bottom:2px solid ${theme.accent};">${escapeHtml(title)}</h1>`)
  }
  if (tags.length > 0) {
    const chips = tags.map((tag) => `<span style="display:inline-block;margin:0 6px 6px 0;padding:2px 10px;border-radius:999px;font-size:12px;color:${theme.accent};background:${theme.soft};border:1px solid ${theme.h2Border};">#${escapeHtml(String(tag).replace(/^#/, ''))}</span>`).join('')
    parts.push(`<div style="margin:0 0 16px;">${chips}</div>`)
  }

  const bodyParts = []
  for (const block of blocks) {
    switch (block.type) {
      case 'heading': {
        const level = block.level === 1 ? 'h1' : block.level === 2 ? 'h2' : 'h3'
        const style = level === 'h1' ? `font-size:22px;font-weight:700;color:${PALETTE.ink};margin:24px 0 12px;`
          : level === 'h2' ? `font-size:19px;font-weight:700;color:${PALETTE.ink};margin:30px 0 14px;padding:2px 0 2px 12px;border-left:4px solid ${theme.accent};`
            : `font-size:16px;font-weight:700;color:${theme.accent};margin:22px 0 10px;`
        bodyParts.push(`<${level} style="${style}">${inlineHtml(block.text, inlineStyles)}</${level}>`)
        break
      }
      case 'paragraph':
        bodyParts.push(`<p style="margin:0 0 16px;line-height:1.9;">${inlineHtml(block.text, inlineStyles)}</p>`)
        break
      case 'quote':
        bodyParts.push(`<blockquote style="margin:0 0 18px;padding:12px 16px;background:${theme.quoteBg};border-left:3px solid ${theme.accent};color:${theme.quoteInk};font-size:14px;line-height:1.8;border-radius:0 8px 8px 0;">${inlineHtml(block.text, inlineStyles)}</blockquote>`)
        break
      case 'list': {
        const tag = block.ordered ? 'ol' : 'ul'
        const items = block.items.map((item) => `<li style="margin:0 0 8px;line-height:1.85;">${inlineHtml(item, inlineStyles)}</li>`).join('')
        bodyParts.push(`<${tag} style="margin:0 0 18px;padding-left:22px;">${items}</${tag}>`)
        break
      }
      case 'code':
        bodyParts.push(`<pre style="font-family:${MONO};font-size:13px;line-height:1.75;background:${theme.preBg};color:${theme.preInk};padding:14px 16px;border-radius:8px;overflow-x:auto;margin:0 0 18px;"><code>${escapeHtml(block.code)}</code></pre>`)
        break
      case 'image':
        bodyParts.push(`<p style="margin:0 0 18px;text-align:center;"><img src="${escapeHtml(safeUrl(block.src))}" alt="${escapeHtml(block.alt)}" style="max-width:100%;height:auto;border-radius:8px;display:block;margin:0 auto;"></p>`)
        break
      case 'hr':
        bodyParts.push(`<hr style="border:none;border-top:1px solid ${PALETTE.rule};margin:28px 0;">`)
        break
      case 'table': {
        const alignment = (column) => ['left', 'center', 'right'].includes(block.align?.[column]) ? `text-align:${block.align[column]};` : ''
        const head = block.header.map((cell, column) => `<th scope="col" style="border:1px solid ${PALETTE.rule};background:${theme.soft};padding:8px 10px;text-align:left;color:${PALETTE.ink};font-weight:600;${alignment(column)}">${inlineHtml(cell, inlineStyles)}</th>`).join('')
        const rows = block.rows.map((row) => `<tr>${row.map((cell, column) => `<td style="border:1px solid ${PALETTE.rule};padding:8px 10px;${alignment(column)}">${inlineHtml(cell, inlineStyles)}</td>`).join('')}</tr>`).join('')
        bodyParts.push(`<table style="width:100%;border-collapse:collapse;margin:0 0 18px;font-size:14px;"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`)
        break
      }
      default:
        break
    }
  }

  return `<section style="font-family:${FONT};font-size:16px;line-height:1.9;color:${theme.body};letter-spacing:0.3px;word-break:break-word;">\n${parts.join('\n')}\n${bodyParts.join('\n')}\n</section>`
}

/**
 * Render the Xiaohongshu caption: a short title, a body under the limit, tags.
 * @param {Array<object>} blocks - parsed blocks.
 * @param {object} meta - post metadata (`title`, `tags`).
 * @returns {{ title: string, body: string, tags: string[], text: string }} the caption.
 */
export function renderXiaohongshu(blocks, meta) {
  const platform = getPlatform('xiaohongshu')
  const title = truncateChars(inlineText(meta.title), platform.limits.titleMax)
  const paragraphs = blocksToParagraphs(blocks)
  const bodyText = paragraphs.filter((line) => line !== title).join('\n\n')
  const body = truncateChars(bodyText, platform.limits.bodyMax)
  const tags = (meta.tags || []).slice(0, platform.limits.tagMax).map((tag) => '#' + String(tag).replace(/^#/, ''))
  const text = [title, body, tags.join(' ')].filter((part) => part && part.trim() !== '').join('\n\n')
  return { title, body, tags, text }
}

/**
 * Split the master copy into an X thread, one tweet per paragraph, each under
 * the character limit. A paragraph longer than one tweet is hard-split.
 * @param {Array<object>} blocks - parsed blocks.
 * @param {object} meta - post metadata.
 * @returns {{ tweets: string[], text: string }} the thread.
 */
export function renderThread(blocks, meta) {
  const platform = getPlatform('x')
  const max = platform.limits.tweetMax
  const paragraphs = blocksToParagraphs(blocks).filter((line) => line !== inlineText(meta.title))
  const source = paragraphs.length > 0 ? paragraphs : [inlineText(meta.title)]

  const tweets = []
  let buffer = ''
  for (const paragraph of source) {
    const piece = paragraph.length > max ? splitLong(paragraph, max) : paragraph
    if (Array.isArray(piece)) {
      if (buffer) {
        tweets.push(buffer)
        buffer = ''
      }
      tweets.push(...piece)
      continue
    }
    const candidate = buffer ? `${buffer}\n\n${piece}` : piece
    if (countChars(candidate) <= max) {
      buffer = candidate
    } else {
      if (buffer) tweets.push(buffer)
      buffer = piece
    }
  }
  if (buffer) tweets.push(buffer)

  const limited = tweets.slice(0, platform.limits.tweetCountMax)
  const numbered = limited.map((tweet, index) => `${tweet}\n\n${index + 1}/${limited.length}`)
  return { tweets: numbered, text: numbered.join('\n\n---\n\n') }
}

/** Hard-split a paragraph into tweet-sized pieces on word boundaries. */
function splitLong(text, max) {
  const pieces = []
  let rest = String(text)
  while (countChars(rest) > max) {
    const chars = [...rest]
    let cut = max
    const window = chars.slice(0, max).join('')
    const boundary = Math.max(window.lastIndexOf('。'), window.lastIndexOf('，'), window.lastIndexOf(' '), window.lastIndexOf('\n'))
    if (boundary > max * 0.5) cut = boundary + 1
    pieces.push(chars.slice(0, cut).join(''))
    rest = chars.slice(cut).join('')
  }
  if (rest.trim() !== '') pieces.push(rest)
  return pieces
}

/**
 * Render the Toutiao caption: a title under 30 characters and a body under
 * 2000, paragraphs separated by one blank line.
 * @param {Array<object>} blocks - parsed blocks.
 * @param {object} meta - post metadata.
 * @returns {{ title: string, body: string, text: string }} the caption.
 */
export function renderToutiao(blocks, meta) {
  const platform = getPlatform('toutiao')
  const title = truncateChars(inlineText(meta.title), platform.limits.titleMax)
  const body = truncateChars(blocksToParagraphs(blocks).filter((line) => line !== title).join('\n\n'), platform.limits.bodyMax)
  return { title, body, text: [title, body].filter(Boolean).join('\n\n') }
}

/**
 * Render the Douyin caption: short title, short body.
 * @param {Array<object>} blocks - parsed blocks.
 * @param {object} meta - post metadata.
 * @returns {{ title: string, body: string, text: string }} the caption.
 */
export function renderDouyin(blocks, meta) {
  const platform = getPlatform('douyin')
  const title = truncateChars(inlineText(meta.title), platform.limits.titleMax)
  const body = truncateChars(blocksToParagraphs(blocks).filter((line) => line !== title).join('\n\n'), platform.limits.bodyMax)
  return { title, body, text: [title, body].filter(Boolean).join('\n\n') }
}

/**
 * Constraint check for one rendered variant.
 * @param {string} platformId - platform id.
 * @param {object} variant - renderer output.
 * @param {object} meta - post metadata.
 * @returns {string[]} human-readable problems; empty when the variant is clean.
 */
export function validateVariant(platformId, variant, meta) {
  const platform = getPlatform(platformId)
  const issues = []
  const titleLength = countChars(inlineText(meta.title))
  if (platform.limits.titleMax && titleLength > platform.limits.titleMax) {
    issues.push(`标题 ${titleLength} 字，超过 ${platform.label} 上限 ${platform.limits.titleMax} 字`)
  }

  if (platformId === 'xiaohongshu') {
    const bodyLength = countChars(variant.body)
    if (bodyLength > platform.limits.bodyMax) {
      issues.push(`正文 ${bodyLength} 字，超过上限 ${platform.limits.bodyMax} 字`)
    }
    if ((meta.tags || []).length > platform.limits.tagMax) {
      issues.push(`标签 ${(meta.tags || []).length} 个，超过上限 ${platform.limits.tagMax} 个`)
    }
  }

  if (platformId === 'x') {
    const over = variant.tweets.filter((tweet) => countChars(tweet) > platform.limits.tweetMax)
    if (over.length > 0) issues.push(`${over.length} 条线程超过 ${platform.limits.tweetMax} 字`)
  }

  return issues
}

/**
 * A standalone HTML page for browser preview of any platform variant.
 * @param {string} platformId - platform id.
 * @param {object} variant - renderer output.
 * @param {object} meta - post metadata.
 * @returns {string} complete HTML document.
 */
export function previewDocument(platformId, variant, meta) {
  const platform = getPlatform(platformId)
  const body = platformId === 'wechat'
    ? variant.html
    : `<pre style="white-space:pre-wrap;font-family:${FONT};font-size:15px;line-height:1.9;color:${PALETTE.body};">${escapeHtml(variant.text || '')}</pre>`

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(meta.title)} · ${escapeHtml(platform.label)}</title>
<style>
  html,body{overflow-x:clip;margin:0;padding:0;background:#F5F3EF;}
  .sheet{max-width:680px;margin:0 auto;padding:48px 28px 72px;background:${PALETTE.paper};min-height:100vh;box-sizing:border-box;}
  .meta{font-family:${FONT};font-size:12px;color:${PALETTE.muted};margin:0 0 28px;}
  .meta b{color:${PALETTE.ink};font-weight:600;}
</style>
</head>
<body>
<div class="sheet">
  <p class="meta"><b>${escapeHtml(platform.label)}</b> · 预览 · ${escapeHtml(String(meta.title))}</p>
  ${body}
</div>
</body>
</html>
`
}

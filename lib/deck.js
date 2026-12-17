/**
 * 讲稿引擎：Markdown → 幻灯大纲 → 可编辑 HTML 讲稿。
 *
 * 一个纯本地转换：读同一篇 `post.md`，把文章结构映射成讲稿结构，
 * 不改写、不发布、不联网。幻灯是派生视图，唯一事实源仍是 Markdown。
 *
 * 结构映射规则：
 *   - 文章 H1（与标题同名时）+ 前导段落 → 封面页（title）
 *   - H2 章节标题 → 章节页（section）或要点页（当后面跟列表/短段落时）
 *   - H3 小节 → 小节页（subsection）
 *   - 引用块 → 引言页（quote）
 *   - 图片 → 独占图片页或并入邻近要点页（配图位）
 *   - 列表 → 要点页的 bullets（每页最多 5 条，超出分页）
 *   - 代码块 → 代码页（code）
 *   - 表格 → 表格页（table）
 *   - 文末自动追加结束页（closing）
 *
 * 主题复用 lib/render.js 的 THEMES：一套色板同时服务排版和讲稿，
 * 视觉上「同一篇文章」的两种形态保持一致。
 *
 * @module dsh-tjing-luozhi/lib/deck
 */

import { escapeHtml, inlineHtml, inlineText, parseBlocks } from './markdown.js'
import { THEME_IDS, THEMES } from './render.js'

/** 每页要点上限：超过就自动分页，避免幻灯过载。 */
export const MAX_BULLETS_PER_SLIDE = 5

/** 要点页能吸收的「短段落」字数上限：更长的段落保持为正文页。 */
export const SHORT_PARAGRAPH_CHARS = 80

/** 幻灯类型清单。 */
export const SLIDE_KINDS = ['title', 'section', 'subsection', 'bullets', 'quote', 'image', 'code', 'table', 'closing']

/** 默认讲稿主题。 */
export const DEFAULT_DECK_THEME = 'ink'

/** 每种幻灯类型在一套讲稿里的建议上限，超出并入同类页（防止 40 页讲稿）。 */
const SLIDE_BUDGET = { bullets: 24, image: 16, quote: 8, code: 6, table: 6 }

/**
 * 校验主题 id，未知值回落默认主题。
 * @param {string} themeId - 候选主题。
 * @returns {string} 有效的主题 id。
 */
export function resolveDeckTheme(themeId) {
  const id = String(themeId ?? '').trim()
  return THEME_IDS.includes(id) ? id : DEFAULT_DECK_THEME
}

/**
 * 把一段内联 Markdown 转为幻灯可用的纯文本（去语法符号）。
 */
function slideText(text) {
  return inlineText(text).replace(/\s+/g, ' ').trim()
}

/**
 * 判断一个块是否适合作为「要点」吸收进要点页。
 */
function bulletCandidate(block) {
  if (block.type === 'list') return true
  if (block.type === 'paragraph') {
    const text = slideText(block.text)
    return text.length > 0 && text.length <= SHORT_PARAGRAPH_CHARS
  }
  return false
}

/**
 * 从块列表推导幻灯大纲。
 *
 * 大纲是纯数据（不含 HTML），供 UI 预览与导出共用。
 * @param {object} post - { title, body, tags? }。
 * @returns {{ slides: Array<object>, meta: object }} 大纲与统计。
 */
export function planDeck(post) {
  const title = slideText(post?.title ?? '') || '未命名讲稿'
  const tags = Array.isArray(post?.tags) ? post.tags.map((tag) => String(tag)) : []
  const blocks = parseBlocks(String(post?.body ?? ''))

  // 封面页：吃掉与标题同名的 H1 以及它后面第一段引言式内容。
  let cursor = 0
  let leadQuote = ''
  let leadParagraph = ''
  if (blocks[0]?.type === 'heading' && blocks[0].level === 1
    && slideText(blocks[0].text) === title) {
    cursor = 1
  }
  if (blocks[cursor]?.type === 'quote' && slideText(blocks[cursor].text).length <= 120) {
    leadQuote = slideText(blocks[cursor].text)
    cursor += 1
  } else if (blocks[cursor]?.type === 'paragraph' && slideText(blocks[cursor].text).length <= 120) {
    leadParagraph = slideText(blocks[cursor].text)
    cursor += 1
  }

  const slides = []
  const budget = { ...SLIDE_BUDGET }
  const push = (slide) => {
    const kind = slide.kind
    if (budget[kind] !== undefined) {
      if (budget[kind] <= 0) return false
      budget[kind] -= 1
    }
    slides.push(slide)
    return true
  }

  push({ kind: 'title', title, subtitle: leadQuote || leadParagraph, tags })

  /** 把列表拆成多页要点。 */
  const flushBullets = (sectionTitle, bullets, contextImage) => {
    for (let index = 0; index < bullets.length; index += MAX_BULLETS_PER_SLIDE) {
      const chunk = bullets.slice(index, index + MAX_BULLETS_PER_SLIDE)
      const slide = { kind: 'bullets', title: sectionTitle || '要点', bullets: chunk }
      if (index === 0 && contextImage) slide.image = contextImage
      push(slide)
    }
  }

  let pendingBullets = []
  let pendingSection = ''
  let pendingImage = null

  /** 落盘累积的要点（遇到不吸收的块时调用）。 */
  const settle = () => {
    if (pendingBullets.length) {
      flushBullets(pendingSection, pendingBullets, pendingImage)
      pendingBullets = []
      pendingImage = null
    }
  }

  while (cursor < blocks.length) {
    const block = blocks[cursor]
    cursor += 1

    if (block.type === 'heading') {
      settle()
      const text = slideText(block.text)
      if (!text) continue
      if (block.level <= 2) {
        pendingSection = text
        // 下一块是可吸收内容时做要点页；否则该标题独立成章节页。
        const next = blocks[cursor]
        if (next && bulletCandidate(next)) {
          // 标题挂起，等要点落盘时带上。
        } else {
          push({ kind: 'section', title: text })
          pendingSection = text
        }
      } else {
        push({ kind: 'subsection', title: text })
      }
      continue
    }

    if (block.type === 'quote') {
      settle()
      const text = slideText(block.text)
      if (text) push({ kind: 'quote', quote: text })
      continue
    }

    if (block.type === 'image') {
      const alt = slideText(block.alt)
      if (bulletCandidate({ type: 'paragraph', text: alt })) {
        // 短 alt 并进下一个要点页。
        if (pendingImage == null) pendingImage = { src: block.src, alt: block.title || alt }
        else push({ kind: 'image', src: block.src, caption: block.title || alt })
      } else {
        settle()
        push({ kind: 'image', src: block.src, caption: block.title || alt })
      }
      continue
    }

    if (block.type === 'code') {
      settle()
      push({ kind: 'code', title: pendingSection || block.lang || '代码', lang: block.lang, code: block.code })
      continue
    }

    if (block.type === 'table') {
      settle()
      push({ kind: 'table', title: pendingSection || '对比', header: block.header, rows: block.rows.slice(0, 7), align: block.align })
      continue
    }

    if (block.type === 'list') {
      for (const item of block.items) {
        const text = slideText(item)
        if (text) pendingBullets.push(text)
      }
      continue
    }

    if (block.type === 'paragraph') {
      const text = slideText(block.text)
      if (!text) continue
      if (text.length <= SHORT_PARAGRAPH_CHARS) {
        pendingBullets.push(text)
      } else {
        settle()
        push({ kind: 'quote', quote: text })
      }
      continue
    }
  }
  settle()

  // 结束页：收在主题句上。
  const closing = tags.length ? `谢谢 · ${tags.slice(0, 3).join(' / ')}` : '谢谢'
  push({ kind: 'closing', title: closing })

  const meta = {
    total: slides.length,
    byKind: slides.reduce((acc, slide) => {
      acc[slide.kind] = (acc[slide.kind] ?? 0) + 1
      return acc
    }, {}),
    title,
  }
  return { slides, meta }
}

/**
 * 幻灯的 16:9 画布尺寸（px），导出与预览共用。
 */
export const SLIDE_SIZE = { width: 960, height: 540 }

/**
 * 把一张幻灯渲染成 HTML 片段（内联样式，可直接嵌入预览或导出）。
 *
 * @param {object} slide - planDeck 产出的幻灯。
 * @param {object} [options] - { theme, index, total, slideNumber }。
 * @returns {string} HTML 片段。
 */
export function renderSlide(slide, options = {}) {
  const themeId = resolveDeckTheme(options.theme)
  const t = THEMES[themeId]
  const index = Number.isFinite(options.index) ? options.index : null
  const total = Number.isFinite(options.total) ? options.total : null
  const showNumber = options.slideNumber !== false && index !== null
  const fontFamily = options.fontFamily || `"OPPO Sans 4.0","PingFang SC","Microsoft YaHei",-apple-system,sans-serif`
  const serifFamily = options.serifFamily || `"Noto Serif SC",Georgia,serif`
  const monoFamily = options.monoFamily || `"JetBrains Mono",Consolas,monospace`

  // 画布容器（16:9，内联样式保证导出后仍成立）。
  const wrap = (inner, extra = '') => `
<section class="lz-slide" style="position:relative;width:${SLIDE_SIZE.width}px;height:${SLIDE_SIZE.height}px;overflow:hidden;background:#FFFFFF;font-family:${fontFamily};${extra}">
${inner}
${showNumber ? `<div style="position:absolute;right:28px;bottom:18px;font-size:12px;color:${t.soft === '#F7F8FA' ? '#8A94A6' : t.accent};font-family:${monoFamily};opacity:.7">${index + 1}${total ? ` / ${total}` : ''}</div>` : ''}
</section>`

  const kicker = (text) => text
    ? `<div style="font-size:13px;letter-spacing:.3em;color:${t.accent};margin-bottom:10px;font-weight:600">${escapeHtml(text)}</div>`
    : ''

  switch (slide.kind) {
    case 'title':
      return wrap(`
<div style="position:absolute;top:0;left:0;right:0;height:6px;background:${t.h2Border}"></div>
<div style="position:absolute;left:64px;top:50%;transform:translateY(-50%);max-width:720px">
  ${kicker(slide.tags?.length ? slide.tags.slice(0, 4).map(escapeHtml).join(' · ') : 'LUOZHI DECK')}
  <h1 style="font-family:${serifFamily};font-size:44px;line-height:1.35;margin:0 0 14px;color:${t.body}">${escapeHtml(slide.title)}</h1>
  ${slide.subtitle ? `<p style="font-size:17px;color:${t.quoteInk};margin:0;line-height:1.7">${escapeHtml(slide.subtitle)}</p>` : ''}
</div>`)
    case 'section':
      return wrap(`
<div style="position:absolute;left:0;top:0;bottom:0;width:10px;background:${t.h2Border}"></div>
<div style="position:absolute;left:64px;bottom:64px;right:64px">
  ${kicker('SECTION')}
  <h2 style="font-family:${serifFamily};font-size:38px;line-height:1.4;margin:0;color:${t.body}">${escapeHtml(slide.title)}</h2>
</div>`)
    case 'subsection':
      return wrap(`
<div style="position:absolute;left:64px;top:50%;transform:translateY(-50%);right:64px">
  ${kicker('SUBSECTION')}
  <h3 style="font-family:${serifFamily};font-size:32px;line-height:1.4;margin:0;color:${t.accent}">${escapeHtml(slide.title)}</h3>
</div>`)
    case 'bullets': {
      const bullets = (slide.bullets ?? []).map((item) => `
  <li style="display:flex;gap:14px;align-items:flex-start;font-size:19px;line-height:1.65;color:${t.body};margin:12px 0">
    <span style="flex:none;width:9px;height:9px;transform:rotate(45deg);background:${t.h2Border};margin-top:11px"></span>
    <span>${inlineHtml(item, {})}</span>
  </li>`).join('')
      const image = slide.image
        ? `<img src="${escapeHtml(slide.image.src)}" alt="${escapeHtml(slide.image.alt ?? '')}" style="position:absolute;right:48px;bottom:96px;width:250px;max-height:280px;object-fit:cover;border-radius:12px;border:1px solid ${t.soft};transform:rotate(2deg)">`
        : ''
      return wrap(`
<div style="position:absolute;left:64px;top:56px;right:64px">
  ${kicker('POINTS')}
  <h2 style="font-family:${serifFamily};font-size:30px;margin:0 0 20px;color:${t.body}">${escapeHtml(slide.title)}</h2>
  <ul style="list-style:none;margin:0;padding:0;max-width:560px">${bullets}</ul>
</div>
${image}`)
    }
    case 'quote': {
      const words = [...slide.quote].length
      const fontSize = words > 90 ? 20 : words > 50 ? 24 : 28
      return wrap(`
<div style="position:absolute;left:96px;right:96px;top:50%;transform:translateY(-50%)">
  <div style="font-family:${serifFamily};font-size:64px;line-height:1;color:${t.h2Border};opacity:.25">&ldquo;</div>
  <p style="font-family:${serifFamily};font-size:${fontSize}px;line-height:1.8;color:${t.body};margin:8px 0 18px">${escapeHtml(slide.quote)}</p>
  <div style="width:64px;height:3px;background:${t.h2Border}"></div>
</div>`)
    }
    case 'image':
      return wrap(`
<figure style="position:absolute;inset:40px 56px 72px;display:flex;align-items:center;justify-content:center;margin:0">
  <img src="${escapeHtml(slide.src)}" alt="${escapeHtml(slide.caption ?? '')}" style="max-width:100%;max-height:100%;object-fit:contain;border-radius:14px">
</figure>
${slide.caption ? `<figcaption style="position:absolute;left:0;right:0;bottom:26px;text-align:center;font-size:13px;color:${t.quoteInk}">${escapeHtml(slide.caption)}</figcaption>` : ''}`)
    case 'code':
      return wrap(`
<div style="position:absolute;left:64px;top:52px;right:64px;bottom:64px;display:flex;flex-direction:column">
  ${kicker('CODE')}
  <h2 style="font-family:${serifFamily};font-size:24px;margin:0 0 14px;color:${t.body}">${escapeHtml(slide.title)}</h2>
  <pre style="flex:1;background:${t.preBg};color:${t.preInk};border-radius:12px;padding:18px 22px;margin:0;font-family:${monoFamily};font-size:15px;line-height:1.75;overflow:hidden;white-space:pre-wrap">${escapeHtml(slide.code ?? '')}</pre>
</div>`)
    case 'table': {
      const head = (slide.header ?? []).map((cell, i) => `<th style="padding:10px 14px;text-align:${slide.align?.[i] === 'center' ? 'center' : 'left'};color:#FFFFFF;background:${t.h2Border};font-size:14px;font-weight:600">${escapeHtml(cell)}</th>`).join('')
      const rows = (slide.rows ?? []).map((row) => `<tr>${row.map((cell, i) => `<td style="padding:10px 14px;text-align:${slide.align?.[i] === 'center' ? 'center' : 'left'};color:${t.body};font-size:14px;border-bottom:1px solid ${t.soft}">${inlineHtml(cell, {})}</td>`).join('')}</tr>`).join('')
      return wrap(`
<div style="position:absolute;left:64px;top:56px;right:64px;bottom:72px">
  ${kicker('TABLE')}
  <h2 style="font-family:${serifFamily};font-size:24px;margin:0 0 16px;color:${t.body}">${escapeHtml(slide.title)}</h2>
  <table style="border-collapse:collapse;width:100%">${`<tr>${head}</tr>`}${rows}</table>
</div>`)
    }
    case 'closing':
      return wrap(`
<div style="position:absolute;left:0;right:0;top:0;bottom:6px;background:${t.h2Border}"></div>
<div style="position:absolute;left:64px;right:64px;top:50%;transform:translateY(-50%);text-align:center">
  <h2 style="font-family:${serifFamily};font-size:40px;color:#FFFFFF;margin:0">${escapeHtml(slide.title)}</h2>
  <p style="color:rgba(255,255,255,.8);margin-top:14px;font-size:14px;letter-spacing:.2em">LUOZHI · 落纸</p>
</div>`, `background:${t.h2Border};`)
    default:
      return wrap(`<div style="padding:64px;color:${t.body}">未知幻灯类型</div>`)
  }
}

/**
 * 渲染整套讲稿为一个独立 HTML 文档（可编辑：标题/要点带 contenteditable）。
 *
 * @param {object} post - planDeck 的输入。
 * @param {object} [options] - { theme, slideNumber, scale }。
 * @returns {{ html: string, slides: Array, meta: object }} 完整文档与大纲。
 */
export function renderDeckDocument(post, options = {}) {
  const { slides, meta } = planDeck(post)
  const themeId = resolveDeckTheme(options.theme)
  const t = THEMES[themeId]
  const fontFamily = options.fontFamily || `"OPPO Sans 4.0","PingFang SC","Microsoft YaHei",-apple-system,sans-serif`
  const serifFamily = options.serifFamily || `"Noto Serif SC",Georgia,serif`
  const monoFamily = options.monoFamily || `"JetBrains Mono",Consolas,monospace`

  const scale = Number.isFinite(options.scale) && options.scale > 0 ? options.scale : 0.6
  const body = slides.map((slide, index) => renderSlide(slide, {
    theme: themeId,
    index,
    total: slides.length,
    slideNumber: options.slideNumber !== false,
    fontFamily,
    serifFamily,
    monoFamily,
  })).join('\n')

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(meta.title)} · 讲稿</title>
<style>
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#1a1c22;font-family:${fontFamily};display:flex;flex-direction:column;align-items:center;gap:34px;padding:40px 0 90px}
.lz-stage{transform:scale(${scale});transform-origin:top center}
@media(max-width:760px){.lz-stage{transform:scale(.38)}}
.lz-slide{box-shadow:0 18px 60px rgba(0,0,0,.4);margin-bottom:34px;outline:none;transition:box-shadow .15s}
.lz-slide:hover{box-shadow:0 18px 60px rgba(0,0,0,.4),0 0 0 2px ${t.h2Border}}
.lz-slide:focus-within{box-shadow:0 0 0 3px ${t.h2Border}}
.lz-toolbar{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);display:flex;gap:8px;background:#262a34;border-radius:14px;padding:8px 12px;box-shadow:0 10px 30px rgba(0,0,0,.4)}
.lz-toolbar button{border:0;background:none;color:#c9cdd8;font-size:13px;padding:7px 12px;border-radius:9px;cursor:pointer;font-family:inherit}
.lz-toolbar button:hover{background:#343946;color:#fff}
@media print{body{background:#fff;gap:0;padding:0}.lz-stage{transform:none}.lz-toolbar{display:none}.lz-slide{box-shadow:none;page-break-after:always;margin:0}}
</style>
</head>
<body>
<div class="lz-stage">
${body}
</div>
<div class="lz-toolbar">
  <button onclick="window.print()">🖨 打印 / 导出 PDF</button>
  <button onclick="document.documentElement.requestFullscreen?.()">⛶ 全屏演示</button>
</div>
</body>
</html>`
  return { html, slides, meta }
}

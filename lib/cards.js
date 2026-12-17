/**
 * 小红书 / 抖音图文 3:4 多页视觉卡片分页与 SVG 渲染引擎（lib/cards.js）。
 *
 * 把一篇 Markdown 自动切分为一套 1080×1440 (3:4) 竖屏图文卡片：
 * - 第 1 张：视觉封面卡（大标题 + 核心导语 + 标签胶片角标）
 * - 中间页：按 `---` 分隔符、`##` 二级标题及单页高度预算自动分页的内容卡（支持小标题、要点列表、金句色块）
 * - 末页（可选）：总结互动尾卡（核心金句回顾 + 作者署名）
 *
 * 输出纯确定性无外链 SVG 字符串数组，既可直接落盘 `.svg`，也可由前端 `<canvas>` 一键批量光栅化保存为
 * `card-01.png` ~ `card-NN.png`，直接进入 `publish/images/` 按序发布。
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { inlineText, parseBlocks, truncateChars } from './markdown.js'

const FONT = '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif'

export const CARD_THEMES = {
  ink: {
    label: '墨韵',
    bg: '#161D26',
    surface: '#1F2937',
    fg: '#F4F6F8',
    body: '#D5DCE4',
    muted: '#8A99AD',
    accent: '#7CA1C4',
    quoteBg: '#243242',
    rule: '#2E3D4F',
  },
  mist: {
    label: '雾蓝',
    bg: '#EFF3F7',
    surface: '#FFFFFF',
    fg: '#1B2430',
    body: '#334155',
    muted: '#64748B',
    accent: '#4F7CAC',
    quoteBg: '#E3ECF4',
    rule: '#D5E0EB',
  },
  paper: {
    label: '暖纸',
    bg: '#FAF7F2',
    surface: '#FFFFFF',
    fg: '#29221C',
    body: '#463C33',
    muted: '#85776B',
    accent: '#B57B4C',
    quoteBg: '#F2EBE1',
    rule: '#E6DDD0',
  },
  sunset: {
    label: '暮橘',
    bg: '#FFF8F4',
    surface: '#FFFFFF',
    fg: '#2B1E1A',
    body: '#4A3731',
    muted: '#8F7167',
    accent: '#D96B43',
    quoteBg: '#FDECE5',
    rule: '#F2D8CE',
  },
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** 按固定每行字数把中文段落折成多行。 */
function wrapLines(raw, perLine, maxLines = 20) {
  const clean = String(raw ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const chars = [...clean]
  const lines = []
  for (let i = 0; i < chars.length; i += perLine) {
    lines.push(chars.slice(i, i + perLine).join(''))
  }
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  kept[maxLines - 1] = `${[...kept[maxLines - 1]].slice(0, Math.max(1, perLine - 1)).join('')}…`
  return kept
}

/** 将 Markdown 块流切分为适合 3:4 竖卡阅读的分页结构。 */
export function paginateCardSlides(post = {}, { maxSlides = 12 } = {}) {
  const title = String(post.title || '未命名笔记').trim()
  const tags = Array.isArray(post.tags) ? post.tags.filter(Boolean) : []
  const rawBlocks = parseBlocks(post.body || '')
  const blocks = rawBlocks.filter((b, idx) => !(idx === 0 && b.type === 'heading' && b.level === 1 && inlineText(b.text).trim() === title))

  const firstPara = blocks.find((b) => b.type === 'paragraph')
  const subtitle = String(post.summary || '').trim()
    || (firstPara ? truncateChars(inlineText(firstPara.text), 46) : '')

  const slides = [
    {
      kind: 'cover',
      heading: title,
      subtitle,
      tags: tags.slice(0, 4),
      items: [],
    },
  ]

  let current = { kind: 'content', heading: '', items: [], weight: 0 }
  const MAX_WEIGHT = 15 // 约可容纳 14~16 行正文高度

  const flush = () => {
    if (current.heading || current.items.length > 0) {
      slides.push({ kind: 'content', heading: current.heading, items: current.items })
      current = { kind: 'content', heading: '', items: [], weight: 0 }
    }
  }

  for (const block of blocks) {
    if (block.type === 'hr') {
      flush()
      continue
    }
    if (block.type === 'heading') {
      if (current.items.length > 0 || current.heading) flush()
      current.heading = inlineText(block.text).trim()
      current.weight += 2.2
      continue
    }
    if (block.type === 'paragraph') {
      const text = inlineText(block.text).trim()
      if (!text) continue
      const lines = wrapLines(text, 19, 8)
      const cost = lines.length + 0.9
      if (current.weight + cost > MAX_WEIGHT && current.items.length > 0) flush()
      current.items.push({ type: 'paragraph', text, lines })
      current.weight += cost
      continue
    }
    if (block.type === 'quote') {
      const text = inlineText(block.text).trim()
      if (!text) continue
      const lines = wrapLines(text, 17, 6)
      const cost = lines.length + 1.8
      if (current.weight + cost > MAX_WEIGHT && current.items.length > 0) flush()
      current.items.push({ type: 'quote', text, lines })
      current.weight += cost
      continue
    }
    if (block.type === 'list') {
      for (const rawItem of block.items.slice(0, 8)) {
        const text = inlineText(rawItem).trim()
        if (!text) continue
        const lines = wrapLines(text, 17, 4)
        const cost = lines.length + 0.7
        if (current.weight + cost > MAX_WEIGHT && current.items.length > 0) flush()
        current.items.push({ type: 'bullet', text, lines })
        current.weight += cost
      }
      continue
    }
    if (block.type === 'code') {
      const snippet = String(block.code || '').split('\n').slice(0, 6).map((l) => truncateChars(l, 26))
      const cost = snippet.length + 1.8
      if (current.weight + cost > MAX_WEIGHT && current.items.length > 0) flush()
      current.items.push({ type: 'code', lines: snippet })
      current.weight += cost
    }
  }
  flush()

  // 限制最大卡片数（小红书上限 18 张，默认控制在精炼的 maxSlides 张以内）
  return slides.slice(0, Math.max(1, Math.min(18, maxSlides)))
}

/** 将单页卡片结构渲染为 1080×1440 的 SVG 字符串。 */
export function renderSlideSvg(slide, {
  index = 0,
  total = 1,
  theme = 'paper',
  author = '',
  width = 1080,
  height = 1440,
} = {}) {
  const palette = CARD_THEMES[theme] || CARD_THEMES.paper
  const pad = 88
  const pageNo = `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">`,
    `<rect width="${width}" height="${height}" fill="${palette.bg}"/>`,
    `<rect x="44" y="44" width="${width - 88}" height="${height - 88}" rx="28" fill="${palette.surface}" stroke="${palette.rule}" stroke-width="2"/>`,
  ]

  // 顶栏页码与色条装饰
  parts.push(`<rect x="${pad}" y="96" width="56" height="8" rx="4" fill="${palette.accent}"/>`)
  parts.push(`<text x="${width - pad}" y="106" text-anchor="end" font-family='${FONT}' font-size="24" font-weight="600" fill="${palette.muted}" letter-spacing="2">${escapeXml(pageNo)}</text>`)

  if (slide.kind === 'cover') {
    let y = 430
    const titleLines = wrapLines(slide.heading, 11, 4)
    for (const line of titleLines) {
      parts.push(`<text x="${pad}" y="${y}" font-family='${FONT}' font-size="74" font-weight="700" fill="${palette.fg}" letter-spacing="2">${escapeXml(line)}</text>`)
      y += 102
    }
    if (slide.subtitle) {
      y += 32
      parts.push(`<rect x="${pad}" y="${y - 44}" width="${width - pad * 2}" height="2" fill="${palette.rule}"/>`)
      y += 18
      for (const line of wrapLines(slide.subtitle, 20, 3)) {
        parts.push(`<text x="${pad}" y="${y}" font-family='${FONT}' font-size="36" font-weight="400" fill="${palette.muted}" letter-spacing="1">${escapeXml(line)}</text>`)
        y += 56
      }
    }
    const tagStr = (slide.tags || []).map((t) => `#${String(t).replace(/^#/, '')}`).join('   ')
    if (tagStr) {
      parts.push(`<text x="${pad}" y="${height - 120}" font-family='${FONT}' font-size="28" font-weight="500" fill="${palette.accent}" letter-spacing="1">${escapeXml(tagStr)}</text>`)
    }
  } else {
    let y = 205
    if (slide.heading) {
      const hLines = wrapLines(slide.heading, 15, 2)
      for (const line of hLines) {
        parts.push(`<text x="${pad}" y="${y}" font-family='${FONT}' font-size="50" font-weight="700" fill="${palette.fg}" letter-spacing="1">${escapeXml(line)}</text>`)
        y += 68
      }
      parts.push(`<rect x="${pad}" y="${y - 26}" width="92" height="5" rx="2.5" fill="${palette.accent}"/>`)
      y += 38
    }

    for (const item of slide.items) {
      if (y > height - 190) break
      if (item.type === 'paragraph') {
        for (const line of item.lines) {
          if (y > height - 170) break
          parts.push(`<text x="${pad}" y="${y}" font-family='${FONT}' font-size="38" font-weight="400" fill="${palette.body}" letter-spacing="1">${escapeXml(line)}</text>`)
          y += 60
        }
        y += 28
      } else if (item.type === 'bullet') {
        parts.push(`<circle cx="${pad + 14}" cy="${y - 13}" r="7" fill="${palette.accent}"/>`)
        for (let idx = 0; idx < item.lines.length; idx++) {
          if (y > height - 170) break
          parts.push(`<text x="${pad + 42}" y="${y}" font-family='${FONT}' font-size="37" font-weight="400" fill="${palette.body}" letter-spacing="1">${escapeXml(item.lines[idx])}</text>`)
          y += 58
        }
        y += 18
      } else if (item.type === 'quote') {
        const boxHeight = item.lines.length * 54 + 52
        parts.push(`<rect x="${pad}" y="${y - 42}" width="${width - pad * 2}" height="${boxHeight}" rx="16" fill="${palette.quoteBg}"/>`)
        parts.push(`<rect x="${pad}" y="${y - 42}" width="8" height="${boxHeight}" rx="4" fill="${palette.accent}"/>`)
        let qy = y + 6
        for (const line of item.lines) {
          parts.push(`<text x="${pad + 34}" y="${qy}" font-family='${FONT}' font-size="35" font-weight="600" fill="${palette.fg}" letter-spacing="1">${escapeXml(line)}</text>`)
          qy += 54
        }
        y += boxHeight + 34
      } else if (item.type === 'code') {
        const boxHeight = item.lines.length * 46 + 48
        parts.push(`<rect x="${pad}" y="${y - 40}" width="${width - pad * 2}" height="${boxHeight}" rx="14" fill="${palette.quoteBg}"/>`)
        let cy = y + 4
        for (const line of item.lines) {
          parts.push(`<text x="${pad + 28}" y="${cy}" font-family="Consolas,monospace" font-size="29" fill="${palette.body}">${escapeXml(line)}</text>`)
          cy += 46
        }
        y += boxHeight + 30
      }
    }
  }

  if (author) {
    parts.push(`<text x="${width - pad}" y="${height - 118}" text-anchor="end" font-family='${FONT}' font-size="25" fill="${palette.muted}">@${escapeXml(author)}</text>`)
  }
  parts.push('</svg>')
  return `${parts.join('\n')}\n`
}

/** 为一篇文章生成整套小红书/抖音 3:4 卡片 SVG 预览数据。 */
export function renderPostCards(post, { theme = 'paper', author = '', maxSlides = 12 } = {}) {
  const chosenTheme = CARD_THEMES[theme] ? theme : 'paper'
  const slides = paginateCardSlides(post, { maxSlides })
  const cards = slides.map((slide, index) => ({
    index: index + 1,
    kind: slide.kind,
    heading: slide.heading || `第 ${index + 1} 页`,
    name: `card-${String(index + 1).padStart(2, '0')}-${chosenTheme}.svg`,
    svg: renderSlideSvg(slide, {
      index,
      total: slides.length,
      theme: chosenTheme,
      author,
    }),
  }))
  return { theme: chosenTheme, total: cards.length, cards }
}

/** 将整套 SVG 卡片写入文章的 `assets/` 目录。 */
export async function savePostCardsSvg(post, options = {}) {
  const dir = post?.paths?.assets
  if (!dir) throw new Error('缺少文章资源目录，无法保存图文卡片')
  await mkdir(dir, { recursive: true })
  const rendered = renderPostCards(post, options)
  const saved = []
  for (const card of rendered.cards) {
    const path = join(dir, card.name)
    await writeFile(path, card.svg, 'utf8')
    saved.push({ index: card.index, name: card.name, path })
  }
  return { theme: rendered.theme, total: saved.length, files: saved }
}

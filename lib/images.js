/**
 * 配图：先给出一组图片位（slot）的计划，再提供离线 SVG 封面、两个落盘函数
 * 和一个生图请求。
 *
 * 除 generateImage() 外全部是确定性的：同一篇文章、同一个主题永远得到同样的字节，
 * 所以封面可以随时重新生成并与旧文件比对。
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isLoopbackEndpoint, readConfig } from './config.js'
import { resolveModelKey } from './model-keys.js'
import { geminiParts, modelRequest, providerError } from './model-request.js'

const FONT = '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif'
const TIMEOUT_MS = 60000
const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'svg']
const TITLE_PER_LINE = 11
const TITLE_MAX_LINES = 4

/** 三套封面配色；键名就是对外暴露的主题名。 */
const THEMES = {
  ink: { bg: '#1B2430', fg: '#F5F7FA', muted: '#9AA8B6', accent: '#6E8CA6', rule: '#33414F', line: '#4C5D6E' },
  mist: { bg: '#EEF3F7', fg: '#1B2430', muted: '#6B7280', accent: '#6E8CA6', rule: '#D5DFE8', line: '#6E8CA6' },
  paper: { bg: '#FBFAF8', fg: '#1B2430', muted: '#6B7280', accent: '#A98457', rule: '#E6EAEE', line: '#A98457' },
}

/** 收敛空白，避免标题里的换行把排版撑破。 */
function text(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

/** 按字符数截断，超出补省略号。 */
function truncate(value, max) {
  const chars = [...text(value)]
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : chars.join('')
}

/** 按字符数折行；超过上限时最后一行截断并补省略号。 */
function wrapTitle(value, perLine = TITLE_PER_LINE, maxLines = TITLE_MAX_LINES) {
  const chars = [...text(value)]
  if (chars.length === 0) return []
  const lines = []
  for (let i = 0; i < chars.length; i += perLine) {
    lines.push(chars.slice(i, i + perLine).join(''))
  }
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  kept[maxLines - 1] = `${[...kept[maxLines - 1]].slice(0, Math.max(1, perLine - 1)).join('')}…`
  return kept
}

/** XML 文本转义：封面里的标题来自用户输入，必须当作纯文本。 */
function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** 四套全文统一视觉画风预设（不含任何品牌词或外链）。 */
export const VISUAL_STYLES = {
  editorial: {
    label: '编辑插画',
    desc: '克制的编辑插画，浅灰蓝与墨色为主，柔和自然光，轻微纸张颗粒感',
  },
  'minimal-flat': {
    label: '极简矢量',
    desc: '现代极简扁平几何矢量风格，干净利落色块，大面积呼吸留白',
  },
  'warm-film': {
    label: '胶片人文',
    desc: '35毫米人文胶片摄影质感，温暖自然晨光，浅景深静物构图',
  },
  'tech-diagram': {
    label: '科技等轴',
    desc: '干净的微距等轴测立体视觉，哑光磨砂材质，蓝白清透光影',
  },
}

function styleDesc(styleId) {
  return VISUAL_STYLES[styleId]?.desc || VISUAL_STYLES.editorial.desc
}

/** 取正文里的二级标题及紧随其后的首句上下文，让配图真正读懂段落含义。 */
function secondLevelSections(body) {
  const lines = String(body ?? '').split(/\r?\n/)
  const sections = []
  for (let i = 0; i < lines.length; i += 1) {
    const match = /^##(?!#)\s+(.+?)\s*#*\s*$/.exec(lines[i])
    if (!match) continue
    const heading = text(match[1])
    if (!heading) continue
    let context = ''
    for (let j = i + 1; j < lines.length; j += 1) {
      const next = lines[j].trim()
      if (!next) continue
      if (/^#{1,6}\s/.test(next)) break
      if (/^([-*+]\s|\d+[.)]\s|>|\||```|---|!\[)/.test(next)) continue
      context = text(next.replace(/[*_`]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'))
      if (context) break
    }
    sections.push({ heading, context })
  }
  return sections
}

/** 首段摘要：优先用 front matter 的 summary，否则取正文第一段普通文字。 */
function firstParagraph(post) {
  const summary = text(post?.summary)
  if (summary) return summary
  for (const line of String(post?.body ?? '').split(/\r?\n/)) {
    const value = line.trim()
    if (value === '') continue
    if (/^(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||```|---)/.test(value)) continue
    return text(value.replace(/[*_`]/g, ''))
  }
  return ''
}

function coverPrompt(title, tags, summary, style) {
  return [
    `为一篇中文文章设计封面插图，文章标题是「${title}」。`,
    tags.length > 0 ? `主题标签：${tags.join('、')}。` : '',
    summary ? `开篇摘要：${truncate(summary, 80)}。` : '',
    '构图：3:2 横版，主体居中，左右留白均衡，横向构图。',
    `风格：${styleDesc(style)}。`,
    '画面内不要出现任何文字、字母、数字、标志、水印或可辨认的人物肖像。',
  ].join('')
}

function inlinePrompt(heading, context, title, style) {
  return [
    `为文章「${title}」中的小节「${heading}」配一张 16:9 横版说明图。`,
    context ? `小节语境：${truncate(context, 60)}。` : '',
    '用具体的场景或物件表达这一小节的核心意思，构图简洁、主体清晰、左右留白均衡。',
    `风格与封面一致：${styleDesc(style)}。`,
    '画面内不要出现任何文字、字母、数字、标志或水印。',
  ].join('')
}

/** 规划一篇文章需要的图片位：封面（3:2 横版）+ 带锚点的小节插图。 */
export function planImages(post, options = {}) {
  const chosenStyle = options.visualStyle || readConfig().voice?.visualStyle || 'editorial'
  const title = text(post?.title) || '未命名文章'
  const tags = Array.isArray(post?.tags) ? post.tags.map(text).filter(Boolean) : []
  const summary = firstParagraph(post)
  const slots = [
    {
      id: 'cover',
      role: 'cover',
      ratio: '3:2',
      anchorHeading: '',
      prompt: coverPrompt(title, tags, summary, chosenStyle),
      caption: '文章封面，3:2 横版，适合文章首图。',
    },
  ]

  // 至少两个二级标题才值得配小节插图；只有一个说明正文还短。
  const sections = secondLevelSections(post?.body)
  if (sections.length >= 2) {
    sections.slice(0, 3).forEach((sec, index) => {
      slots.push({
        id: `inline-${index + 1}`,
        role: 'inline',
        ratio: '16:9',
        anchorHeading: sec.heading,
        prompt: inlinePrompt(sec.heading, sec.context, title, chosenStyle),
        caption: `正文配图，对应小节「${truncate(sec.heading, 24)}」。`,
      })
    })
  }

  return { style: chosenStyle, slots }
}

/**
 * 将 Markdown 图片写进正文，四种落点（按优先级）：
 * - `position: 'top'`：文首（封面用；正文若以与标题同名的一级标题开头，就落在那行之下）；
 * - `afterParagraph: n`：正文第 n 段之后（只数普通段落，跳过标题、列表、引用、代码、表格）；
 * - 带 `anchorHeading`：插到目标二级标题所在小节的首段之后；
 * - 其余：追加到文末。
 *
 * `alt` 留空时不写替代文本（`![](url)`），避免「配图」这类和文章无关的字样出现在正文。
 */
export function insertImageAtAnchor(body, imageUrl, { anchorHeading = '', position = '', afterParagraph = 0, alt = '' } = {}) {
  const source = String(body ?? '').replace(/\r\n?/g, '\n')
  const tag = alt ? `![${alt}](${imageUrl})` : `![](${imageUrl})`
  if (position === 'top') return insertImageAtTop(source, tag)
  const paragraphIndex = Number(afterParagraph)
  if (Number.isInteger(paragraphIndex) && paragraphIndex > 0) {
    return insertAfterParagraph(source, tag, paragraphIndex)
  }
  const target = text(anchorHeading)
  if (!target) {
    return source.trim() === '' ? `${tag}\n` : `${source.replace(/\s+$/, '')}\n\n${tag}\n`
  }

  const lines = source.split('\n')
  let headingIdx = -1
  for (let i = 0; i < lines.length; i += 1) {
    const match = /^##(?!#)\s+(.+?)\s*#*\s*$/.exec(lines[i])
    if (match && text(match[1]) === target) {
      headingIdx = i
      break
    }
  }
  if (headingIdx === -1) {
    return `${source.replace(/\s+$/, '')}\n\n${tag}\n`
  }

  // 找到该二级标题下第一段非空内容的末尾插入，视觉节奏最自然
  let insertAfter = headingIdx
  let sawContent = false
  for (let j = headingIdx + 1; j < lines.length; j += 1) {
    const trimmed = lines[j].trim()
    if (/^#{1,6}\s/.test(trimmed)) break
    if (trimmed !== '') {
      sawContent = true
      insertAfter = j
    } else if (sawContent) {
      break
    }
  }

  const before = lines.slice(0, insertAfter + 1).join('\n').replace(/\s+$/, '')
  const after = lines.slice(insertAfter + 1).join('\n').replace(/^\n+/, '')
  return after ? `${before}\n\n${tag}\n\n${after}` : `${before}\n\n${tag}\n`
}

/**
 * 判断一行是否算「正文段落」：非空、不是标题/列表/引用/代码围栏/表格/分割线/图片。
 * 只有这类行才计入段落序号，这样用户说的「第 3 段」和肉眼看到的一致。
 */
function isBodyParagraph(line) {
  const value = line.trim()
  if (value === '') return false
  if (/^#{1,6}\s/.test(value)) return false
  if (/^([-*+]\s|\d+[.)]\s|>|\||```|---|!\[)/.test(value)) return false
  return true
}

/** 插到正文第 n 段之后；n 超界时落到文末。 */
function insertAfterParagraph(source, tag, n) {
  const lines = source.split('\n')
  let seen = 0
  let insertAfter = -1
  for (let i = 0; i < lines.length; i += 1) {
    if (!isBodyParagraph(lines[i])) continue
    seen += 1
    if (seen === n) { insertAfter = i; break }
  }
  if (insertAfter === -1) {
    return source.trim() === '' ? `${tag}\n` : `${source.replace(/\s+$/, '')}\n\n${tag}\n`
  }
  const before = lines.slice(0, insertAfter + 1).join('\n').replace(/\s+$/, '')
  const after = lines.slice(insertAfter + 1).join('\n').replace(/^\n+/, '').replace(/\s+$/, '')
  return after ? `${before}\n\n${tag}\n\n${after}\n` : `${before}\n\n${tag}\n`
}

/** 文首插入：跳过与标题同名的一级标题（渲染时会去掉它），封面紧跟其后。 */
function insertImageAtTop(source, tag) {  const lines = source.split('\n')
  const leadHeading = /^#(?!#)\s+\S/.test(lines[0] ?? '') ? 1 : 0
  const head = lines.slice(0, leadHeading).join('\n').trim()
  const rest = lines.slice(leadHeading).join('\n').replace(/^\n+/, '').replace(/\s+$/, '')
  if (!head) return rest ? `${tag}\n\n${rest}\n` : `${tag}\n`
  return rest ? `${head}\n\n${tag}\n\n${rest}\n` : `${head}\n\n${tag}\n`
}

function positive(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.round(number) : fallback
}

/** 生成封面 SVG 字符串：离线、确定性、纯文本拼装。默认 3:2 横版（1080×720）。 */
export function coverSvg({
  title = '',
  subtitle = '',
  tags = [],
  theme = 'ink',
  width = 1080,
  height = 720,
} = {}) {
  const chosen = THEMES[theme] ? theme : 'ink'
  const palette = THEMES[chosen]
  const w = positive(width, 1080)
  const h = positive(height, 720)
  const pad = Math.round(Math.min(w, h) * 0.089)
  // 横版封面横向空间充足：一行放得下更多字，标题最多三行，整体垂直居中。
  const landscape = w > h
  const perLine = landscape ? 18 : TITLE_PER_LINE
  const maxTitleLines = landscape ? 3 : TITLE_MAX_LINES
  const titleSize = Math.max(24, Math.round(((w - pad * 2) / perLine) * 0.94))
  const lineHeight = Math.round(titleSize * 1.32)
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img">`,
    `<rect width="${w}" height="${h}" fill="${palette.bg}"/>`,
  ]

  // 每套主题一件克制的装饰，保证三张封面一眼能分开。
  if (chosen === 'ink') {
    parts.push(`<rect x="${pad}" y="${pad}" width="${Math.round(titleSize * 0.9)}" height="3" fill="${palette.accent}"/>`)
    parts.push(`<rect x="${Math.round(pad * 0.55)}" y="${Math.round(pad * 0.55)}" width="${w - Math.round(pad * 1.1)}" height="${h - Math.round(pad * 1.1)}" fill="none" stroke="${palette.rule}" stroke-width="1"/>`)
  } else if (chosen === 'mist') {
    parts.push(`<rect x="${pad}" y="${pad}" width="${Math.round(titleSize * 0.9)}" height="6" fill="${palette.accent}"/>`)
  } else {
    parts.push(`<rect x="${pad}" y="${Math.round(pad * 0.55)}" width="${w - pad * 2}" height="2" fill="${palette.rule}"/>`)
  }

  const titleLines = wrapTitle(title, perLine, maxTitleLines)
  const subtitleText = text(subtitle)
  const subSize = Math.max(18, Math.round(titleSize * 0.4))
  const subLines = subtitleText === '' ? [] : wrapTitle(subtitleText, landscape ? 32 : 20, 2)
  // 竖版沿用原来的偏上构图；横版按标题+副标题总高度算垂直居中，避免贴边。
  const blockHeight = titleLines.length * lineHeight
    + (subLines.length > 0 ? Math.round(titleSize * 0.35) + subLines.length * Math.round(subSize * 1.5) : 0)
  let y = landscape
    ? Math.max(pad + titleSize + 8, Math.round((h - blockHeight) / 2) + titleSize)
    : Math.round(h * 0.34)
  for (const line of titleLines) {
    parts.push(`<text class="title" x="${pad}" y="${y}" font-family='${FONT}' font-size="${titleSize}" font-weight="700" fill="${palette.fg}" letter-spacing="2">${escapeXml(line)}</text>`)
    y += lineHeight
  }

  if (subLines.length > 0) {
    y += Math.round(titleSize * 0.35)
    for (const line of subLines) {
      parts.push(`<text class="subtitle" x="${pad}" y="${y}" font-family='${FONT}' font-size="${subSize}" font-weight="400" fill="${palette.muted}" letter-spacing="1">${escapeXml(line)}</text>`)
      y += Math.round(subSize * 1.5)
    }
  }

  const footerY = h - Math.round(pad * 0.8)
  const tagSize = Math.max(16, Math.round(titleSize * 0.32))
  parts.push(`<rect x="${pad}" y="${footerY - Math.round(titleSize * 0.9)}" width="${Math.round(titleSize * 0.6)}" height="2" fill="${palette.line}"/>`)
  const tagText = (Array.isArray(tags) ? tags : [tags]).map(text).filter(Boolean).slice(0, 4).join(' · ')
  if (tagText !== '') {
    parts.push(`<text class="tags" x="${pad}" y="${footerY}" font-family='${FONT}' font-size="${tagSize}" font-weight="400" fill="${palette.muted}" letter-spacing="2">${escapeXml(tagText)}</text>`)
  }
  parts.push('</svg>')
  return `${parts.join('\n')}\n`
}

/** 文章的资源目录，缺失时明确报错而不是写进当前目录。 */
function assetsDir(post) {
  const dir = post?.paths?.assets
  if (typeof dir !== 'string' || dir === '') throw new Error('缺少文章资源目录，无法保存图片')
  return dir
}

/** 生成并写入 `assets/cover-<theme>.svg`，返回路径、文件名与 SVG 文本。 */
export async function saveCover(post, { theme = 'ink' } = {}) {
  const chosen = THEMES[theme] ? theme : 'ink'
  const svg = coverSvg({
    title: post?.title ?? '',
    subtitle: firstParagraph(post),
    tags: Array.isArray(post?.tags) ? post.tags : [],
    theme: chosen,
  })
  const dir = assetsDir(post)
  await mkdir(dir, { recursive: true })
  const name = `cover-${chosen}.svg`
  const path = join(dir, name)
  await writeFile(path, svg, 'utf8')
  return { path, name, svg }
}

/** 保存一段图片字节（浏览器光栅化结果或生图结果）。 */
export async function saveImageBytes(post, { buffer, ext, slot = 'ai' } = {}) {
  const format = String(ext ?? '').toLowerCase()
  if (!IMAGE_EXTS.includes(format)) {
    throw new Error(`图片格式 ${format || '未知'} 不受支持；只允许 png、jpg、jpeg、webp、svg`)
  }
  if (!buffer || typeof buffer.length !== 'number' || buffer.length === 0) {
    throw new Error('图片数据为空，无法保存')
  }
  const dir = assetsDir(post)
  await mkdir(dir, { recursive: true })
  const requested = String(slot ?? '')
  const safeSlot = /^[a-z0-9][a-z0-9-]{0,31}$/.test(requested) ? requested : 'ai'
  const name = `${safeSlot}-${Date.now()}.${format}`
  const path = join(dir, name)
  await writeFile(path, buffer)
  return { path, name }
}

function extensionFromType(value) {
  const type = String(value ?? '').toLowerCase().split(';')[0].trim()
  if (type === 'image/png') return 'png'
  if (type === 'image/jpeg' || type === 'image/jpg') return 'jpg'
  if (type === 'image/webp') return 'webp'
  return ''
}

function extensionFromUrl(value) {
  const path = String(value ?? '').split(/[?#]/)[0].toLowerCase()
  const match = /\.(png|jpe?g|webp|svg)$/.exec(path)
  if (!match) return ''
  return match[1] === 'jpeg' ? 'jpg' : match[1]
}

async function responseText(response) {
  try {
    return await response.text()
  } catch {
    return ''
  }
}

/** 上游把某个可选参数判为「不认识」时的提示特征。 */
const UNSUPPORTED_PARAM = /response_format|unknown (parameter|field)|unrecognized|unexpected|invalid_request_error/i

/** 生图失败时拼一句可执行的下一步，本机网关与远程服务商的排查方向不同。 */
function describeFailure(status, detail, endpoint) {
  const trimmed = String(detail ?? '').replace(/\s+/g, ' ').slice(0, 300)
  if (isLoopbackEndpoint(endpoint) && status >= 500) {
    return `生图接口返回 ${status}：${trimmed}\n（本机网关转发失败，通常是网关里那个生图 provider 不可用或出网被拦；请在网关里换一个可用的生图模型，或给该 provider 配上代理）`
  }
  if (status === 401 || status === 403) {
    return `生图接口返回 ${status}：${trimmed}\n（密钥或权限不对；本机网关可留空密钥，远程服务商需要有效 key）`
  }
  return `生图接口返回 ${status}：${trimmed}`
}

export function isImageConfigured({image}=readConfig()) {
  const endpoint = image.endpoint.trim()
  return image.provider !== 'none' && !!endpoint && !!image.model.trim()
    && (!!image.credentialId || !!image.apiKey.trim() || isLoopbackEndpoint(endpoint))
}

function geminiRatio(size) {
  if (['1:1','16:9','9:16','3:2','2:3'].includes(size))return size
  const [w,h]=String(size).split('x').map(Number)
  if (!w || !h || w===h)return '1:1'
  return w>h ? (w/h>1.65?'16:9':'3:2') : (h/w>1.65?'9:16':'2:3')
}

function decodeImage(data,ext) {
  const buffer=Buffer.from(data,'base64')
  if(!buffer.length)throw new Error('生图接口返回了空的图片数据')
  return {buffer,ext:ext||'png'}
}

/** 调用配置里的生图接口，返回 `{ buffer, ext }`。
 *
 * 不同上游对可选参数的容忍度不同：`gpt-image-1/2` 一系不接受 `response_format`
 * （总是返回 b64_json），部分聚合网关还会拒绝不认识的 `size`。所以这里按
 * 「带全部可选参数 → 去掉 response_format → 再去掉 size」逐级退让重试，
 * 只有上游明确报「参数不认识」时才退让，其它错误照常抛出。
 */
export async function generateImage({ prompt, size } = {}, { fetchImpl = fetch } = {}) {
  const { image } = readConfig()
  const endpoint = String(image.endpoint ?? '').trim()
  if (!isImageConfigured({image})) {
    throw new Error('尚未配置 AI 生图接口，请在「设置 → LLM 配置」中设置生图模型。')
  }
  const apiKey=await resolveModelKey('image',image)
  const direct=image.route==='direct'
  const resolvedSize=String((direct && image.outputSize) || size || image.size || '1024x1024')
  const timeout=direct?180000:TIMEOUT_MS
  if (direct && image.protocol==='gemini') {
    const parts=await geminiParts(image,apiKey,{text:prompt,generationConfig:{
      responseModalities:['TEXT','IMAGE'],imageConfig:{aspectRatio:geminiRatio(resolvedSize)},
    }},fetchImpl,timeout)
    for(const part of parts){
      const inline=part.inlineData||part.inline_data
      const ext=extensionFromType(inline?.mimeType||inline?.mime_type)
      if(ext && typeof inline?.data==='string')return decodeImage(inline.data,ext)
    }
    throw new Error('Gemini 没有返回图片，请确认所选模型支持图片生成。')
  }

  const url = `${endpoint.replace(/\/+$/, '')}/images/generations`
  const base = { model: image.model.trim(), prompt: String(prompt ?? ''), n: 1 }
  if (direct && image.quality)base.quality=image.quality
  const official=direct && image.protocol==='openai'
  const gptImage=/^gpt-image/i.test(base.model)
  // The native GPT Image API returns base64 and does not accept response_format.
  const attempts = official ? [{...base,size:gptImage && resolvedSize==='1792x1024'?'1536x1024':resolvedSize}] : [
    { ...base, size: resolvedSize, response_format: 'b64_json' },
    { ...base, size: resolvedSize },
    { ...base },
  ]

  let response = null
  let detail = ''
  const headers = { 'content-type': 'application/json' }
  if (apiKey !== '') headers.authorization = `Bearer ${apiKey}`
  for (let index = 0; index < attempts.length; index += 1) {
    response = await modelRequest(fetchImpl,url, {
      method: 'POST',
      headers,
      body: JSON.stringify(attempts[index]),
      signal: AbortSignal.timeout(timeout),
    })
    if (response.ok) break
    detail = await responseText(response)
    const retryable = (response.status === 400 || response.status === 422)
      && UNSUPPORTED_PARAM.test(detail)
      && index < attempts.length - 1
    if (!retryable) {
      if (direct || image.credentialId) throw providerError(response.status)
      throw new Error(describeFailure(response.status, detail, endpoint))
    }
  }
  if (!response?.ok) {
    throw new Error(describeFailure(response?.status ?? '未知', detail, endpoint))
  }

  const payload = await response.json().catch(() => null)
  const first = payload?.data?.[0]
  if (!first) throw new Error('生图接口没有返回图片数据')

  if (typeof first.b64_json === 'string' && first.b64_json !== '') {
    return decodeImage(first.b64_json,extensionFromType(response.headers.get('content-type')))
  }

  if (typeof first.url === 'string' && first.url !== '') {
    let target
    try { target=new URL(first.url) } catch { throw new Error('生图接口返回的图片地址无效。') }
    if (target.username || target.password || !(target.protocol==='https:' || (target.protocol==='http:' && isLoopbackEndpoint(endpoint) && isLoopbackEndpoint(target)))) {
      throw new Error('生图接口返回的图片地址不安全。')
    }
    const download = await modelRequest(fetchImpl,first.url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!download.ok) throw new Error(`下载生成的图片失败：HTTP ${download.status}`)
    const buffer = Buffer.from(await download.arrayBuffer())
    if (buffer.length === 0) throw new Error('下载生成的图片为空')
    const ext = extensionFromType(download.headers.get('content-type'))
      || extensionFromUrl(first.url)
      || 'png'
    return { buffer, ext }
  }

  throw new Error('生图接口没有返回图片数据')
}

/**
 * 灵感收集与选题流转库（Ideas & Web Clipper）。
 *
 * 所有灵感存储在内容库根目录下的 `ideas.json`（原子写入）。
 * 删除操作仅标记 `status: 'trashed'` 并记录 `trashedAt`，永不物理抹除用户想法。
 * 支持粘贴外部网页链接一键抓取标题、摘要与正文核心段落作为创作素材。
 */

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { createPost, libraryRoot } from './store.js'

const VALID_STAGES = ['inbox', 'planned', 'drafted']
const CLIP_TIMEOUT_MS = 15000
const MAX_HTML_BYTES = 1024 * 1024 * 2

export function ideasPath() {
  return join(libraryRoot(), 'ideas.json')
}

async function readStore() {
  try {
    const raw = await readFile(ideasPath(), 'utf8')
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed?.ideas) ? parsed.ideas : []
  } catch {
    return []
  }
}

async function writeStore(ideas) {
  const path = ideasPath()
  await mkdir(dirname(path), { recursive: true })
  const temp = `${path}.${process.pid}-${randomUUID().slice(0, 8)}.tmp`
  await writeFile(temp, `${JSON.stringify({ version: 1, ideas }, null, 2)}\n`, 'utf8')
  try {
    await rename(temp, path)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

function normalizeTags(tags) {
  if (!Array.isArray(tags)) return []
  return [...new Set(tags.map((t) => String(t ?? '').trim().replace(/^#+/, '')).filter(Boolean))].slice(0, 12)
}

function extractInlineTags(text) {
  const matches = String(text ?? '').match(/#([\p{L}\p{N}_-]{1,20})/gu) || []
  return matches.map((m) => m.slice(1))
}

/** 解码常见 HTML 实体并剥离标签。 */
export function htmlToReadableText(html) {
  const source = String(html ?? '')
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(source)
  const ogTitleMatch = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(source)
    || /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i.exec(source)
  const descMatch = /<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']+)["']/i.exec(source)
    || /<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["'](?:description|og:description)["']/i.exec(source)

  const decode = (str) => String(str ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code) || 32))

  // 优先抽取 article 或 main 区域，回退到 body。
  const mainMatch = /<(article|main)\b[^>]*>([\s\S]*?)<\/\1>/i.exec(source)
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(source)
  let region = mainMatch ? mainMatch[2] : (bodyMatch ? bodyMatch[1] : source)

  region = region
    .replace(/<(script|style|noscript|svg|iframe|nav|footer|header|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, inner) => `\n${'#'.repeat(Number(level))} ${decode(inner.replace(/<[^>]+>/g, '')).trim()}\n`)
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `\n- ${decode(inner.replace(/<[^>]+>/g, '')).trim()}`)
    .replace(/<(p|div|section|blockquote|br|tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')

  const lines = decode(region)
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)

  // 去重相邻完全一致的导航噪音行
  const deduped = []
  for (const line of lines) {
    if (deduped[deduped.length - 1] !== line) deduped.push(line)
  }

  const title = decode((ogTitleMatch?.[1] || titleMatch?.[1] || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
  const description = decode(descMatch?.[1] || '').replace(/\s+/g, ' ').trim()
  const content = deduped.join('\n\n').slice(0, 12000)

  return { title, description, content }
}

/** 校验待抓取的外部网址，拒绝非 http(s) 协议。 */
export function validateClipUrl(rawUrl) {
  const text = String(rawUrl ?? '').trim()
  if (!text) throw new Error('请输入有效的 http(s) 网页链接')
  let parsed
  try {
    parsed = new URL(text)
  } catch {
    throw new Error('链接格式不正确，请输入完整的 http(s) 网址')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持抓取 http 或 https 网页链接')
  }
  return parsed.href
}

/** 抓取网页标题与可读正文（用于灵感剪藏与爆款拆解）。 */
export async function clipWebPage(rawUrl, { fetchImpl = fetch } = {}) {
  const url = validateClipUrl(rawUrl)
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: {
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36',
      accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(CLIP_TIMEOUT_MS),
  })
  if (!response.ok) {
    throw new Error(`抓取网页失败：HTTP ${response.status}`)
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  const html = buffer.subarray(0, MAX_HTML_BYTES).toString('utf8')
  const extracted = htmlToReadableText(html)
  return {
    url,
    title: extracted.title || new URL(url).hostname,
    description: extracted.description,
    content: extracted.content,
  }
}

/** 列出所有未移入回收备份的灵感，按更新时间倒序，支持标签与阶段过滤。 */
export async function listIdeas({ stage = '', tag = '' } = {}) {
  const all = await readStore()
  return all
    .filter((item) => item && item.status !== 'trashed')
    .filter((item) => !stage || item.stage === stage)
    .filter((item) => !tag || (Array.isArray(item.tags) && item.tags.includes(tag)))
    .sort((a, b) => String(b.updated || b.created).localeCompare(String(a.updated || a.created)))
}

/** 新建一条灵感速记（支持纯想法记录或附带剪藏正文）。 */
export async function createIdea({
  title = '',
  text = '',
  sourceUrl = '',
  excerpt = '',
  tags = [],
  stage = 'inbox',
} = {}) {
  const cleanText = String(text ?? '').trim()
  const cleanTitle = String(title ?? '').trim()
  const cleanExcerpt = String(excerpt ?? '').trim()
  if (!cleanText && !cleanTitle && !cleanExcerpt) {
    throw new Error('灵感内容不能为空')
  }
  const cleanUrl = sourceUrl ? validateClipUrl(sourceUrl) : ''
  const mergedTags = normalizeTags([...tags, ...extractInlineTags(cleanText)])
  const now = new Date().toISOString()
  const id = `idea-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`
  const resolvedTitle = cleanTitle
    || cleanText.split(/\r?\n/)[0].replace(/^#+\s*/, '').slice(0, 48)
    || '未命名灵感'

  const item = {
    id,
    title: resolvedTitle,
    text: cleanText,
    sourceUrl: cleanUrl,
    excerpt: cleanExcerpt.slice(0, 4000),
    tags: mergedTags,
    stage: VALID_STAGES.includes(stage) ? stage : 'inbox',
    status: 'active',
    linkedPostId: '',
    created: now,
    updated: now,
  }

  const ideas = await readStore()
  ideas.push(item)
  await writeStore(ideas)
  return item
}

/** 更新灵感内容、标签或选题阶段（inbox -> planned -> drafted）。 */
export async function updateIdea(id, patch = {}) {
  const targetId = String(id ?? '').trim()
  const ideas = await readStore()
  const index = ideas.findIndex((item) => item.id === targetId && item.status !== 'trashed')
  if (index === -1) throw new Error(`未找到灵感 ${targetId}`)
  const current = ideas[index]
  const next = {
    ...current,
    title: patch.title !== undefined ? String(patch.title).trim() || current.title : current.title,
    text: patch.text !== undefined ? String(patch.text).trim() : current.text,
    tags: patch.tags !== undefined ? normalizeTags(patch.tags) : current.tags,
    stage: patch.stage !== undefined && VALID_STAGES.includes(patch.stage) ? patch.stage : current.stage,
    linkedPostId: patch.linkedPostId !== undefined ? String(patch.linkedPostId) : current.linkedPostId,
    updated: new Date().toISOString(),
  }
  ideas[index] = next
  await writeStore(ideas)
  return next
}

/** 将灵感移入可恢复回收状态，不销毁原始记录。 */
export async function trashIdea(id) {
  const targetId = String(id ?? '').trim()
  const ideas = await readStore()
  const index = ideas.findIndex((item) => item.id === targetId && item.status !== 'trashed')
  if (index === -1) throw new Error(`未找到灵感 ${targetId}`)
  ideas[index] = {
    ...ideas[index],
    status: 'trashed',
    trashedAt: new Date().toISOString(),
  }
  await writeStore(ideas)
  return { id: targetId, trashed: true }
}

/** 一键把灵感立项为内容库文章草稿，自动填入素材背景与初始结构。 */
export async function promoteIdeaToPost(id) {
  const ideas = await readStore()
  const idea = ideas.find((item) => item.id === String(id ?? '').trim() && item.status !== 'trashed')
  if (!idea) throw new Error(`未找到灵感 ${id}`)

  const sections = []
  if (idea.text) sections.push(idea.text)
  if (idea.sourceUrl || idea.excerpt) {
    sections.push('## 素材与参考摘录')
    if (idea.sourceUrl) sections.push(`> 来源链接：${idea.sourceUrl}`)
    if (idea.excerpt) sections.push(`> ${idea.excerpt.slice(0, 600).replace(/\n+/g, '\n> ')}`)
  }
  sections.push('## 核心观点\n\n在这里展开你的主论点…\n\n## 案例与拆解\n\n补充具体场景与细节…\n\n## 总结与互动\n\n用一句金句收尾。')

  const post = await createPost({
    title: idea.title || '新选题草稿',
    markdown: sections.join('\n\n') + '\n',
    tags: idea.tags || [],
    summary: idea.text ? idea.text.slice(0, 80) : '',
  })

  await updateIdea(idea.id, { stage: 'drafted', linkedPostId: post.id })
  return { ideaId: idea.id, post }
}

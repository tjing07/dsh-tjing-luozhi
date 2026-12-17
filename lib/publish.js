/**
 * 发布编排：先把渲染结果落成一份就绪的发布包，账号配置齐全时再直接调平台接口。
 *
 * 渲染始终是本地纯变换；只有 publishWechat / publishX 会发出网络请求，
 * 它们只读 lib/config.js 里的账号配置，不在代码里硬编码任何密钥。
 * 单个平台失败不影响其它平台：结果里逐条带 ok 与 error。
 */

import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'

import { readConfig } from './config.js'
import { blocksToParagraphs, countChars, inlineText, parseBlocks, truncateChars } from './markdown.js'
import { PLATFORM_IDS, getPlatform } from './platforms.js'
import {
  renderDouyin,
  renderThread,
  renderToutiao,
  renderWechatHtml,
  renderXiaohongshu,
} from './render.js'
import { postPaths, readPost } from './store.js'
import { readPostMeta } from './metrics.js'

/** 公众号与 X 的默认接口地址，账号配置里的 apiBase 优先。 */
const DEFAULT_WECHAT_API = 'https://api.weixin.qq.com'
const DEFAULT_X_API = 'https://api.x.com'

/** 能直接放进发布包的图片扩展名。 */
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg'])

/** 上传素材时按扩展名声明 MIME，公众号只认这几种。 */
const IMAGE_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
}

/**
 * 平台的交付方式。
 * @param {string} platformId - 平台 id。
 * @returns {string} `api`、`export` 或 `file`。
 */
export function deliveryOf(platformId) {
  return getPlatform(platformId).delivery
}

/** 接受文章对象或文章 id，统一成文章对象。 */
async function ensurePost(input) {
  if (typeof input === 'string') return readPost(input)
  if (!input || typeof input !== 'object' || !input.id) {
    throw new Error('发布需要一篇文章：请传文章对象或文章 id')
  }
  return input
}

/** 文章目录。 */
function postDirOf(post) {
  return post.paths?.dir ?? postPaths(post.id).dir
}

/** 文章的资源目录。 */
function assetsDirOf(post) {
  return post.paths?.assets ?? join(postDirOf(post), 'assets')
}

/** 发布包目录，顺带建好 images/。 */
async function ensureBundleDir(post) {
  const dir = join(postDirOf(post), 'publish')
  await mkdir(join(dir, 'images'), { recursive: true })
  return dir
}

/** 去掉与标题重复的一级标题，和工具侧保持同一规则。 */
function stripTitleHeading(blocks, title) {
  const first = blocks[0]
  if (first && first.type === 'heading' && first.level === 1
    && first.text.trim() === String(title ?? '').trim()) {
    return blocks.slice(1)
  }
  return blocks
}

/** 渲染发布包用到的六个平台版本（支持叠加单平台微调覆盖）。 */
function renderedVariants(post, overrides = {}) {
  const blocks = stripTitleHeading(parseBlocks(post.body), post.title)
  const meta = { title: post.title, tags: Array.isArray(post.tags) ? post.tags : [] }
  const variants = {
    wechat: { html: renderWechatHtml(blocks) },
    xiaohongshu: renderXiaohongshu(blocks, meta),
    x: renderThread(blocks, meta),
    toutiao: renderToutiao(blocks, meta),
    douyin: renderDouyin(blocks, meta),
    blog: { markdown: post.body },
  }
  for (const id of ['xiaohongshu', 'toutiao', 'douyin']) {
    const ov = overrides?.[id]
    if (ov && (ov.title || ov.body)) {
      const title = ov.title || variants[id].title
      const body = ov.body || variants[id].body
      const tail = id === 'xiaohongshu' && variants[id].tags?.length ? [variants[id].tags.join(' ')] : []
      variants[id] = {
        ...variants[id],
        title,
        body,
        text: [title, body, ...tail].filter((part) => part && part.trim() !== '').join('\n\n'),
      }
    }
  }
  return { blocks, meta, variants }
}

/** 一个平台在发布包里的文件名与内容。 */
function bundleFile(platformId, variant, post) {
  switch (platformId) {
    case 'wechat':
      return { name: 'wechat.html', content: variant.html }
    case 'xiaohongshu':
      return { name: 'xiaohongshu.txt', content: variant.text }
    case 'x':
      return { name: 'x-thread.txt', content: variant.text }
    case 'toutiao':
      return { name: 'toutiao.txt', content: variant.text }
    case 'douyin':
      return { name: 'douyin.txt', content: variant.text }
    case 'blog':
      return { name: 'blog.md', content: post.body }
    default:
      return null
  }
}

/** 一段中文的长度说明，写进发布说明。 */
function lengthNote(platformId, variant) {
  switch (platformId) {
    case 'wechat':
      return `HTML ${countChars(variant.html)} 字`
    case 'xiaohongshu':
      return `标题 ${countChars(variant.title)} 字 · 正文 ${countChars(variant.body)} 字 · 标签 ${variant.tags.length} 个`
    case 'x':
      return `${variant.tweets.length} 条线程 · 最长 ${Math.max(0, ...variant.tweets.map(countChars))} 字`
    case 'toutiao':
      return `标题 ${countChars(variant.title)} 字 · 正文 ${countChars(variant.body)} 字`
    case 'douyin':
      return `标题 ${countChars(variant.title)} 字 · 正文 ${countChars(variant.body)} 字`
    case 'blog':
      return `Markdown ${countChars(variant.markdown)} 字`
    default:
      return ''
  }
}

/** 逐平台列出「文件、字数、注意事项」的中文说明。 */
function bundleReadme({ post, dir, files, images, variants }) {
  const lines = [
    `# 发布说明 · ${post.title}`,
    '',
    `生成时间：${new Date().toISOString()}`,
    `发布包目录：${dir}`,
    `图片：${images.length} 张（在 publish/images/ 下，文件名即发布顺序）`,
    '',
    '每个平台一个文件：文案直接复制，图片按文件名顺序上传。',
    '',
  ]
  for (const row of files) {
    const platform = getPlatform(row.platform)
    lines.push(`## ${platform.label}（${platform.id}）`, '')
    lines.push(`- 文件：${row.name}`)
    lines.push(`- 字数：${lengthNote(row.platform, variants[row.platform])}`)
    lines.push(`- 交付方式：${platform.delivery === 'api' ? '接口发布（也可手动粘贴）' : '导出包裹'}`)
    lines.push('- 注意事项：')
    for (const note of platform.notes) lines.push(`  - ${note}`)
    lines.push('')
  }
  return lines.join('\n')
}

/** assets 下能直接发布的图片名，按文件名排序。 */
async function listAssetImages(post) {
  let entries = []
  try {
    entries = await readdir(assetsDirOf(post), { withFileTypes: true })
  } catch {
    return []
  }
  return entries
    .filter((entry) => entry.isFile() && IMAGE_EXTENSIONS.has(extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b))
}

/** publish/images 下已有的图片名，按文件名排序。 */
async function listBundleImages(dir) {
  let entries = []
  try {
    entries = await readdir(join(dir, 'images'), { withFileTypes: true })
  } catch {
    return []
  }
  return entries
    .filter((entry) => entry.isFile() && IMAGE_EXTENSIONS.has(extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b))
}

/**
 * 生成发布包：六个平台的文案、assets 里的图片副本、一份中文发布说明。
 * @param {object|string} post - 文章对象或文章 id。
 * @returns {Promise<{ dir: string, files: Array<{ platform: string, label: string, name: string, path: string }>, images: number, readme: string }>}
 */
export async function prepareBundle(post) {
  const article = await ensurePost(post)
  const dir = await ensureBundleDir(article)
  const postMeta = await readPostMeta(article.id)
  const { variants } = renderedVariants(article, postMeta.overrides)

  const files = []
  for (const platformId of PLATFORM_IDS) {
    const file = bundleFile(platformId, variants[platformId], article)
    if (!file) continue
    const path = join(dir, file.name)
    await writeFile(path, String(file.content ?? ''), 'utf8')
    files.push({
      platform: platformId,
      label: getPlatform(platformId).label,
      name: file.name,
      path,
    })
  }

  const images = await listAssetImages(article)
  for (const name of images) {
    await copyFile(join(assetsDirOf(article), name), join(dir, 'images', name))
  }

  const readme = join(dir, '发布说明.md')
  await writeFile(readme, bundleReadme({ post: article, dir, files, images, variants }), 'utf8')

  return { dir, files, images: images.length, readme }
}

/** 把接口地址收尾的斜杠去掉。 */
function apiBaseOf(account, fallback) {
  return String(account?.apiBase || fallback).trim().replace(/\/+$/, '')
}

/** 读响应体；非 2xx 直接抛错，其余交给调用方检查 errcode。 */
async function jsonOrThrow(response, action) {
  let data = {}
  try {
    data = await response.json()
  } catch {
    data = {}
  }
  if (!response.ok) throw new Error(`${action}失败：HTTP ${response.status}`)
  return data
}

/** 取公众号 access_token，顺便完成账号配置校验。 */
async function wechatToken(account, fetchImpl) {
  const appId = String(account?.appId ?? '').trim()
  const appSecret = String(account?.appSecret ?? '').trim()
  if (appId === '' || appSecret === '') throw new Error('未配置公众号 AppID/AppSecret')
  const base = apiBaseOf(account, DEFAULT_WECHAT_API)
  const url = `${base}/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(appSecret)}`
  const response = await fetchImpl(url, { method: 'GET' })
  const data = await jsonOrThrow(response, '获取公众号 access_token')
  if (data.errcode) {
    throw new Error(`获取公众号 access_token 失败：errcode ${data.errcode} ${data.errmsg ?? ''}`.trim())
  }
  const token = String(data.access_token ?? '')
  if (token === '') throw new Error('获取公众号 access_token 失败：响应里没有 access_token')
  return token
}

/** 上传第一张图作封面，返回素材 media_id。 */
async function uploadCover(dir, token, base, fetchImpl) {
  const images = await listBundleImages(dir)
  if (images.length === 0) throw new Error('公众号草稿需要封面图，请先生成封面')
  // 微信素材库只收位图；SVG 只能当预览，不能当封面。
  const raster = images.filter((name) => !name.toLowerCase().endsWith('.svg'))
  if (raster.length === 0) throw new Error('封面只有 SVG 预览，请先在配图面板另存 PNG 再发布')
  const name = raster[0]
  const buffer = await readFile(join(dir, 'images', name))
  const type = IMAGE_MIME[extname(name).toLowerCase()] || 'application/octet-stream'
  const form = new FormData()
  form.append('media', new Blob([buffer], { type }), name)
  const url = `${base}/cgi-bin/material/add_material?access_token=${encodeURIComponent(token)}&type=image`
  const response = await fetchImpl(url, { method: 'POST', body: form })
  const data = await jsonOrThrow(response, '上传公众号封面素材')
  if (data.errcode) {
    throw new Error(`上传公众号封面素材失败：errcode ${data.errcode} ${data.errmsg ?? ''}`.trim())
  }
  const mediaId = String(data.media_id ?? '')
  if (mediaId === '') throw new Error('上传公众号封面素材失败：响应里没有 media_id')
  return mediaId
}

/** 解析 HTML `src` 指向的本机笔记附件文件名（仅单层安全位图文件名）。 */
function resolveLocalAssetName(src) {
  const raw = String(src ?? '').trim().replace(/&amp;/g, '&')
  if (!raw) return ''
  let candidate = ''
  if (raw.includes('/api/luozhi/asset')) {
    try {
      const u = new URL(raw, 'http://127.0.0.1')
      candidate = u.searchParams.get('name') || ''
    } catch {
      candidate = ''
    }
  } else if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    const clean = raw.replace(/^\.?\//, '').replace(/^assets\//, '')
    if (!clean.includes('/') && !clean.includes('\\')) candidate = clean
  }
  if (!candidate || candidate.includes('..') || candidate.toLowerCase().endsWith('.svg')) return ''
  const ext = extname(candidate).toLowerCase()
  return IMAGE_EXTENSIONS.has(ext) ? candidate : ''
}

/**
 * 自动把公众号正文里引用的本机 `assets/` 配图上传至微信图文消息图床（`uploadimg`），并替换 `<img src>`。
 * 若正文中没有本机图片引用，则零网络请求原样返回。
 */
async function uploadWechatInlineImages(html, post, token, base, fetchImpl) {
  const imgSrcRegex = /(<img\b[^>]*?\bsrc=")([^"]+)(")/gi
  const matches = [...String(html ?? '').matchAll(imgSrcRegex)]
  if (matches.length === 0) return html

  const assetsDir = assetsDirOf(post)
  const uploadedUrlByAsset = new Map()
  for (const m of matches) {
    const assetName = resolveLocalAssetName(m[2])
    if (!assetName || uploadedUrlByAsset.has(assetName)) continue
    let buffer
    try {
      buffer = await readFile(join(assetsDir, assetName))
    } catch {
      continue
    }
    const type = IMAGE_MIME[extname(assetName).toLowerCase()] || 'image/png'
    const form = new FormData()
    form.append('media', new Blob([buffer], { type }), assetName)
    const url = `${base}/cgi-bin/media/uploadimg?access_token=${encodeURIComponent(token)}`
    const response = await fetchImpl(url, { method: 'POST', body: form })
    const data = await jsonOrThrow(response, `上传公众号正文图片 ${assetName}`)
    if (data.errcode) {
      throw new Error(`上传公众号正文图片失败：errcode ${data.errcode} ${data.errmsg ?? ''}`.trim())
    }
    if (typeof data.url === 'string' && data.url) {
      uploadedUrlByAsset.set(assetName, data.url)
    }
  }

  if (uploadedUrlByAsset.size === 0) return html
  return String(html).replace(imgSrcRegex, (full, prefix, src, suffix) => {
    const assetName = resolveLocalAssetName(src)
    const remoteUrl = assetName ? uploadedUrlByAsset.get(assetName) : ''
    return remoteUrl ? `${prefix}${remoteUrl}${suffix}` : full
  })
}

/**
 * 建一篇公众号草稿：先取 access_token，再上传封面素材，若有正文插图自动上传换链，最后写草稿。
 * 封面取 `publish/images/` 里按文件名排序的第一张，所以调用前先 prepareBundle。
 * @param {object|string} post - 文章对象或文章 id。
 * @param {object} account - `accounts.wechat`。
 * @param {{ fetchImpl?: Function }} [options] - 可注入的 fetch，便于测试。
 * @returns {Promise<{ ok: true, mediaId: string, draftId: string }>}
 */
export async function publishWechat(post, account = {}, { fetchImpl = fetch } = {}) {
  const article = await ensurePost(post)
  const token = await wechatToken(account, fetchImpl)
  const base = apiBaseOf(account, DEFAULT_WECHAT_API)
  const dir = join(postDirOf(article), 'publish')
  const thumbMediaId = await uploadCover(dir, token, base, fetchImpl)

  const postMeta = await readPostMeta(article.id)
  const wechatOverride = postMeta.overrides?.wechat || {}
  const { blocks, meta, variants } = renderedVariants(article, postMeta.overrides)
  const contentHtml = await uploadWechatInlineImages(variants.wechat.html, article, token, base, fetchImpl)
  const platform = getPlatform('wechat')
  const digest = wechatOverride.digest
    ? truncateChars(wechatOverride.digest, 100)
    : truncateChars(
        blocksToParagraphs(blocks).filter((line) => line !== inlineText(meta.title)).join('\n\n'),
        100,
      )
  const payload = {
    articles: [{
      title: truncateChars(inlineText(wechatOverride.title || article.title), platform.limits.titleMax),
      author: String(account?.author ?? '').trim(),
      digest,
      content: contentHtml,
      thumb_media_id: thumbMediaId,
      need_open_comment: 0,
      only_fans_can_comment: 0,
    }],
  }
  const response = await fetchImpl(`${base}/cgi-bin/draft/add?access_token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await jsonOrThrow(response, '创建公众号草稿')
  if (data.errcode) {
    throw new Error(`创建公众号草稿失败：errcode ${data.errcode} ${data.errmsg ?? ''}`.trim())
  }
  const draftId = String(data.media_id ?? '')
  if (draftId === '') throw new Error('创建公众号草稿失败：响应里没有 media_id')
  return { ok: true, mediaId: thumbMediaId, draftId }
}

/**
 * 逐条发送 X 线程，第二条起用 reply 串到上一条。
 * @param {object|string} post - 文章对象或文章 id。
 * @param {object} account - `accounts.x`。
 * @param {{ fetchImpl?: Function }} [options] - 可注入的 fetch，便于测试。
 * @returns {Promise<{ ok: true, ids: string[] }>}
 */
export async function publishX(post, account = {}, { fetchImpl = fetch } = {}) {
  const article = await ensurePost(post)
  const token = String(account?.bearerToken ?? '').trim()
  if (token === '') throw new Error('未配置 X Bearer Token')
  const base = apiBaseOf(account, DEFAULT_X_API)
  const tweets = renderedVariants(article).variants.x.tweets

  const ids = []
  for (let index = 0; index < tweets.length; index += 1) {
    const body = { text: tweets[index] }
    if (index > 0) body.reply = { in_reply_to_tweet_id: ids[index - 1] }
    const response = await fetchImpl(`${base}/2/tweets`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    let data = {}
    try {
      data = await response.json()
    } catch {
      data = {}
    }
    if (!response.ok) {
      throw new Error(`X 第 ${index + 1} 条发送失败（已发 ${ids.length} 条）：HTTP ${response.status}`)
    }
    const id = String(data?.data?.id ?? '')
    if (id === '') {
      throw new Error(`X 第 ${index + 1} 条发送失败（已发 ${ids.length} 条）：响应里没有推文 id`)
    }
    ids.push(id)
  }
  return { ok: true, ids }
}

/**
 * 发布一篇：导出型平台生成发布包，接口型平台在非预演时真的发送。
 * 单个平台失败不影响其它平台，失败原因写在 results[].error 里。
 * @param {object|string} post - 文章对象或文章 id。
 * @param {{ platforms?: string[], dryRun?: boolean }} [options] - 目标平台与预演开关。
 * @returns {Promise<{ ok: boolean, results: Array<{ platform: string, label: string, mode: string, ok: boolean, detail: string, error?: string }> }>}
 */
export async function publishPost(post, { platforms = [], dryRun = false } = {}) {
  const article = await ensurePost(post)
  const requested = Array.isArray(platforms) ? platforms.map(String) : []
  const list = requested.length > 0
    ? [...new Set(requested)]
    : Array.isArray(article.platforms) && article.platforms.length > 0
      ? [...new Set(article.platforms)]
      : [...PLATFORM_IDS]

  let bundle = null
  const bundleOnce = async () => {
    if (!bundle) bundle = await prepareBundle(article)
    return bundle
  }

  let config = null
  const accountOf = async (platformId) => {
    if (!config) config = await readConfig()
    return config?.accounts?.[platformId] ?? {}
  }

  const results = []
  for (const platformId of list) {
    let platform
    try {
      platform = getPlatform(platformId)
    } catch (error) {
      results.push({
        platform: platformId,
        label: platformId,
        mode: 'export',
        ok: false,
        detail: '',
        error: String(error?.message ?? error),
      })
      continue
    }

    const mode = platform.delivery === 'api' ? 'api' : 'export'
    try {
      const built = await bundleOnce()
      if (mode === 'export') {
        results.push({
          platform: platformId,
          label: platform.label,
          mode,
          ok: true,
          detail: `已生成发布包：${built.dir}`,
        })
        continue
      }
      if (dryRun) {
        results.push({
          platform: platformId,
          label: platform.label,
          mode,
          ok: true,
          detail: '预演：未发送',
        })
        continue
      }
      if (platformId === 'wechat') {
        const sent = await publishWechat(article, await accountOf(platformId))
        results.push({
          platform: platformId,
          label: platform.label,
          mode,
          ok: true,
          detail: `已创建公众号草稿 ${sent.draftId}`,
        })
      } else if (platformId === 'x') {
        const sent = await publishX(article, await accountOf(platformId))
        results.push({
          platform: platformId,
          label: platform.label,
          mode,
          ok: true,
          detail: `已发送 ${sent.ids.length} 条线程`,
        })
      } else {
        throw new Error(`暂不支持 ${platform.label} 的接口发布`)
      }
    } catch (error) {
      results.push({
        platform: platformId,
        label: platform.label,
        mode,
        ok: false,
        detail: '',
        error: String(error?.message ?? error),
      })
    }
  }

  return { ok: results.every((row) => row.ok), results }
}

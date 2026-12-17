/**
 * 单篇文章的扩展元数据：平台差异化文案微调覆盖（overrides）与发布效果复盘（metrics）。
 *
 * 保存在 `<postDir>/meta.json`，与 `post.md` 母本解耦：
 * - 母本专注保留最干净的原始 Markdown；
 * - 各平台微调（如小红书专属 18 字短标题、公众号专属摘要）与发后阅读/点赞/收藏复盘记录存放在 `meta.json`。
 * - 删除笔记时整个 `<postDir>` 原子移入 `trash/`，所有复盘资产完整保留。
 */

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { assertSlug, postDir } from './store.js'
import { PLATFORM_IDS } from './platforms.js'

export function postMetaPath(slug) {
  return join(postDir(assertSlug(slug)), 'meta.json')
}

export async function readPostMeta(slug) {
  const path = postMetaPath(slug)
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'))
    return {
      overrides: parsed?.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
      metrics: Array.isArray(parsed?.metrics) ? parsed.metrics : [],
    }
  } catch {
    return { overrides: {}, metrics: [] }
  }
}

async function writePostMeta(slug, meta) {
  const path = postMetaPath(slug)
  await mkdir(dirname(path), { recursive: true })
  const temp = `${path}.${process.pid}-${randomUUID().slice(0, 8)}.tmp`
  await writeFile(temp, `${JSON.stringify(meta, null, 2)}\n`, 'utf8')
  try {
    await rename(temp, path)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

/** 保存某个平台的独立标题/正文/摘要覆盖文案（传空字符串可清除覆盖回退母本）。 */
export async function savePlatformOverride(slug, platformId, patch = {}) {
  if (!PLATFORM_IDS.includes(platformId)) {
    throw new Error(`不支持的平台 ${platformId}`)
  }
  const meta = await readPostMeta(slug)
  const current = meta.overrides[platformId] || {}
  const next = {
    title: patch.title !== undefined ? String(patch.title).trim() : (current.title || ''),
    body: patch.body !== undefined ? String(patch.body).trim() : (current.body || ''),
    digest: patch.digest !== undefined ? String(patch.digest).trim() : (current.digest || ''),
  }
  if (!next.title && !next.body && !next.digest) {
    delete meta.overrides[platformId]
  } else {
    meta.overrides[platformId] = next
  }
  await writePostMeta(slug, meta)
  return meta
}

/** 记录或更新某个平台的发布后数据复盘（阅读/播放量、点赞、收藏、评论、链接与复盘心得）。 */
export async function recordPostMetric(slug, entry = {}) {
  const platform = String(entry.platform || 'wechat').trim()
  if (!PLATFORM_IDS.includes(platform)) {
    throw new Error(`不支持的平台 ${platform}`)
  }
  const toNonNegInt = (v) => {
    const n = Number(v)
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0
  }
  const record = {
    id: entry.id ? String(entry.id) : `m-${Date.now().toString(36)}`,
    platform,
    url: String(entry.url || '').trim().slice(0, 500),
    views: toNonNegInt(entry.views),
    likes: toNonNegInt(entry.likes),
    saves: toNonNegInt(entry.saves),
    comments: toNonNegInt(entry.comments),
    note: String(entry.note || '').trim().slice(0, 600),
    recordedAt: new Date().toISOString(),
  }
  const meta = await readPostMeta(slug)
  const existingIdx = meta.metrics.findIndex((m) => m.platform === platform)
  if (existingIdx !== -1) meta.metrics[existingIdx] = record
  else meta.metrics.push(record)
  await writePostMeta(slug, meta)
  return meta
}

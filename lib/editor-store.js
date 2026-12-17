/**
 * Lightweight persistence helpers for the sidebar editor.
 * Mutations still flow through the Host's existing luozhi tool so the plugin has
 * one audit path for writes; this module only formats request payloads.
 */

export const EDITOR_PLATFORMS = ['wechat', 'xiaohongshu', 'x', 'douyin']

export function cleanPlatforms(value) {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((id) => EDITOR_PLATFORMS.includes(id)))]
}

export function editorPayload({ id, title, markdown, tags, platforms, status, summary }) {
  const payload = {
    action: 'update',
    id,
    title: String(title ?? '').trim(),
    markdown: String(markdown ?? ''),
    tags: Array.isArray(tags) ? tags : [],
    platforms: cleanPlatforms(platforms),
  }
  if (status) payload.status = status
  if (summary !== undefined) payload.summary = String(summary)
  return payload
}

export function createPayload({ title, markdown, tags, platforms, summary }) {
  return {
    action: 'create',
    title: String(title ?? '').trim(),
    markdown: String(markdown ?? ''),
    tags: Array.isArray(tags) ? tags : [],
    platforms: cleanPlatforms(platforms),
    summary: String(summary ?? ''),
  }
}

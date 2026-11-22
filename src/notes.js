// Browser draft operations are separate from Host disk-library operations.
// Keep a recoverable copy before removing any draft; never silently erase data.
export function backupDraft(storage, note, now = new Date().toISOString()) {
  if (!storage) throw new Error('浏览器存储不可用，无法备份笔记；未执行删除。')
  const key = `luozhi:trash:${note.id}`
  try { storage.setItem(key, JSON.stringify({ ...note, deletedAt: now })) }
  catch (error) { throw new Error(`无法创建回收备份，未执行删除：${error?.message ?? error}`) }
  return key
}

export function removeDraft(storage, id) {
  if (!storage) throw new Error('浏览器存储不可用，未删除本机草稿。')
  try { storage.removeItem(`luozhi:draft:${id}`) }
  catch (error) { throw new Error(`本机草稿移除失败，原文和回收备份仍保留：${error?.message ?? error}`) }
}

// 记住「最后打开的那篇」，切走侧栏或刷新页面回来时还停在原处。
// 只记 id；正文仍由本机草稿或内容库文件负责，避免两份正文互相覆盖。
export const LAST_ACTIVE_KEY = 'luozhi:last-active'

export function readLastActive(storage) {
  try { return storage?.getItem(LAST_ACTIVE_KEY) || '' } catch { return '' }
}

export function writeLastActive(storage, id) {
  if (!storage || typeof id !== 'string' || !id) return false
  try { storage.setItem(LAST_ACTIVE_KEY, id); return true } catch { return false }
}

export function clearLastActive(storage) {
  try { storage?.removeItem(LAST_ACTIVE_KEY) } catch { /* 存储不可用时无需清理。 */ }
}

/** 空白新笔记没有可恢复的内容，不值得占用「上次打开」的位置。 */
export function isBlankDraft(note) {
  if (!note || typeof note.id !== 'string' || !note.id.startsWith('draft-')) return false
  return !String(note.title ?? '').trim() && !String(note.body ?? '').trim()
}

/** 只在值得恢复时记下当前笔记；存储不可用时静默跳过（页面内仍可用）。 */
export function rememberActiveNote(storage, note) {
  if (!note || typeof note.id !== 'string' || !note.id) return false
  if (isBlankDraft(note)) return false
  return writeLastActive(storage, note.id)
}

export function isLibraryNote(note, posts) {
  return posts.some((post) => post.id === note.id) || note.libraryNote === true || (note.libraryNote !== false && !note.id.startsWith('draft-'))
}

export async function noteRequest(path, options = {}, fetcher = fetch) {
  const response = await fetcher(path, {
    credentials: 'same-origin', cache: 'no-store', ...options,
    headers: { accept: 'application/json', ...options.headers },
  })
  let body
  try { body = await response.json() } catch { /* A missing route may return HTML or no content. */ }
  if (!response.ok) {
    let message = body?.error || `读取内容库失败（HTTP ${response.status}）`
    if (response.status === 404 && path.split('?')[0].endsWith('/posts'))
      message = '落纸的服务端没有加载（接口 404），已存笔记暂时读不到；本机草稿仍可编辑。请在「设置 → 插件」确认落纸是已启用，或重启 DSH 后再点重试。'
    if (response.status === 404 && path.split('?')[0].endsWith('/trash'))
      message = '删除接口没有加载（接口 404）；未移除本机草稿，请重启 DSH 后再试。'
    if (response.status === 401) message = 'DSH 连接已过期，请刷新页面后重试；本机草稿仍保留。'
    if (response.status === 403) message = '请求未通过访问校验，请刷新 DSH 页面后重试；未移除本机草稿。'
    const error = new Error(message)
    error.status = response.status
    throw error
  }
  if (!body || typeof body !== 'object') throw new Error('落纸接口返回内容异常，请重启 DSH 后重试。')
  return body
}

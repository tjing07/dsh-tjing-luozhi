import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export const DEFAULT_POSTS_ROOT = join(homedir(), '.dsh', 'luozhi', 'posts')

/** Normalize an optional configured posts directory. */
export function configuredPostsRoot(value = process.env.LUOZHI_POSTS) {
  const custom = String(value || '').trim()
  return custom ? resolve(custom) : DEFAULT_POSTS_ROOT
}

let runtimePostsRoot

/** Apply the active plugin configuration to settings reporting. */
export function configureSettings({ postsRoot } = {}) {
  runtimePostsRoot = String(postsRoot || '').trim() || undefined
}

export function settingsInfo(value = runtimePostsRoot ?? process.env.LUOZHI_POSTS) {
  const custom = String(value || '').trim()
  return { postsRoot: configuredPostsRoot(value), defaultPostsRoot: DEFAULT_POSTS_ROOT, customized: Boolean(custom) }
}

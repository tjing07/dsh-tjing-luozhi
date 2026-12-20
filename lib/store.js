/**
 * The on-disk content library.
 *
 * One directory per post holds the single Markdown master copy, its metadata,
 * and every derived platform variant. The Markdown file is the only source of
 * truth: variants are disposable output that any render can rebuild.
 */

import { lstat, mkdir, readFile, readdir, realpath, rename, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'

/** Runtime overrides supplied by the active DSH plugin config. */
let runtimePostsRoot

/** Apply an optional posts directory override for this plugin activation. */
export function configureStore({ postsRoot } = {}) {
  runtimePostsRoot = String(postsRoot || '').trim() || undefined
}

/** Library root: `LUOZHI_HOME`, else `~/.dsh/luozhi`. */
export function libraryRoot() {
  return process.env.LUOZHI_HOME || join(homedir(), '.dsh', 'luozhi')
}

/** The configured Markdown post directory. The default is ~/.dsh/luozhi/posts. */
export function postsRoot() {
  return runtimePostsRoot || process.env.LUOZHI_POSTS || join(libraryRoot(), 'posts')
}

/** Absolute directory of one post. */
export function postDir(slug) {
  return join(postsRoot(), slug)
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/

/** Reject a slug that could escape the library. */
export function assertSlug(slug) {
  const value = String(slug ?? '')
  if (!SLUG.test(value)) {
    throw new Error(`invalid post id ${JSON.stringify(value)}; ids are lowercase letters, digits and dashes`)
  }
  return value
}

/**
 * Build a filesystem-safe id from a title, falling back to a date stamp for
 * titles with no Latin characters (most Chinese titles).
 */
export function makeSlug(title) {
  const latin = String(title ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  if (latin.length >= 3) return latin
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const rand = Math.random().toString(36).slice(2, 6)
  return `${stamp}-${rand}`
}

/** Pick an id that is not taken yet. */
async function uniqueSlug(base) {
  let candidate = base
  let n = 2
  for (;;) {
    try {
      await stat(postDir(candidate))
      candidate = `${base}-${n}`
      n += 1
    } catch {
      return candidate
    }
  }
}

/** Minimal YAML front matter: scalars and inline `[a, b]` arrays. */
export function parseFrontMatter(source) {
  const text = String(source ?? '').replace(/\r\n?/g, '\n')
  if (!text.startsWith('---\n')) return { data: {}, body: text }
  const end = text.indexOf('\n---', 4)
  if (end === -1) return { data: {}, body: text }

  const data = {}
  for (const line of text.slice(4, end).split('\n')) {
    const match = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line)
    if (!match) continue
    const [, key, rawValue] = match
    const value = rawValue.trim()
    if (value === '') {
      data[key] = ''
    } else if (value.startsWith('[') && value.endsWith(']')) {
      data[key] = value.slice(1, -1).split(',').map((item) => item.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
    } else {
      data[key] = value.replace(/^['"]|['"]$/g, '')
    }
  }

  let body = text.slice(end + 4)
  if (body.startsWith('\n')) body = body.slice(1)
  return { data, body }
}

/** Serialize front matter, quoting only values that need it. */
export function stringifyFrontMatter(data, body) {
  const lines = ['---']
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) {
      if (value.length === 0) continue
      lines.push(`${key}: [${value.map((item) => String(item)).join(', ')}]`)
    } else {
      lines.push(`${key}: ${String(value)}`)
    }
  }
  lines.push('---', '')
  return lines.join('\n') + String(body ?? '').replace(/^\n+/, '')
}

/** Write a file, creating parent directories. */
async function writeFileEnsured(path, content) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content, 'utf8')
}

/** Post file paths. */
export function postPaths(slug) {
  const dir = postDir(slug)
  return {
    dir,
    markdown: join(dir, 'post.md'),
    variants: join(dir, 'variants'),
    assets: join(dir, 'assets'),
  }
}

/** List posts, newest first. */
export async function listPosts() {
  const root = postsRoot()
  let entries = []
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return []
  }

  const posts = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !SLUG.test(entry.name)) continue
    try {
      const post = await readPost(entry.name)
      posts.push({
        id: post.id,
        title: post.title,
        status: post.status,
        platforms: post.platforms,
        updated: post.updated,
        chars: post.chars,
      })
    } catch {
      // A half-written or hand-edited directory is skipped rather than failing the list.
    }
  }
  return posts.sort((a, b) => String(b.updated).localeCompare(String(a.updated)))
}

/** Read one post with its front matter and body. */
export async function readPost(slug) {
  const id = assertSlug(slug)
  const paths = postPaths(id)
  const source = await readFile(paths.markdown, 'utf8')
  const { data, body } = parseFrontMatter(source)
  return {
    id,
    title: data.title || id,
    tags: Array.isArray(data.tags) ? data.tags : [],
    platforms: Array.isArray(data.platforms) ? data.platforms : [],
    status: data.status || 'draft',
    summary: data.summary || '',
    created: data.created || '',
    updated: data.updated || '',
    body,
    chars: [...body].length,
    paths,
  }
}

/** Create a post and return it. */
export async function createPost({ title, markdown, tags = [], platforms = [], summary = '' }) {
  const cleanTitle = String(title ?? '').trim()
  if (cleanTitle === '') throw new Error('a post needs a non-empty title')
  const id = await uniqueSlug(makeSlug(cleanTitle))
  const now = new Date().toISOString()
  const data = {
    title: cleanTitle,
    status: 'draft',
    tags,
    platforms,
    summary,
    created: now,
    updated: now,
  }
  const paths = postPaths(id)
  await mkdir(paths.variants, { recursive: true })
  await mkdir(paths.assets, { recursive: true })
  await writeFileEnsured(paths.markdown, stringifyFrontMatter(data, String(markdown ?? '')))
  return readPost(id)
}

/** Patch a post's metadata and/or body. */
export async function updatePost(slug, patch = {}) {
  const post = await readPost(slug)
  const data = {
    title: patch.title !== undefined ? String(patch.title).trim() || post.title : post.title,
    status: patch.status !== undefined ? String(patch.status) : post.status,
    tags: patch.tags !== undefined ? patch.tags : post.tags,
    platforms: patch.platforms !== undefined ? patch.platforms : post.platforms,
    summary: patch.summary !== undefined ? String(patch.summary) : post.summary,
    created: post.created,
    updated: new Date().toISOString(),
  }
  const body = patch.markdown !== undefined ? String(patch.markdown) : post.body
  await writeFileEnsured(postPaths(post.id).markdown, stringifyFrontMatter(data, body))
  return readPost(post.id)
}

/** Write one variant file and return its path. */
export async function writeVariant(slug, filename, content) {
  const path = join(postPaths(assertSlug(slug)).variants, filename)
  await writeFileEnsured(path, content)
  return path
}

/**
 * Move a post directory into the library's recoverable trash area.
 * No recursive delete is performed; the original Markdown and assets remain
 * intact under one unique child directory of `trash/`.
 */
export async function trashPost(slug) {
  const id = assertSlug(slug)
  const source = postDir(id)
  const postsRootPath = resolve(postsRoot())
  const trashRoot = resolve(join(libraryRoot(), 'trash'))
  const sourceResolved = resolve(source)
  if (sourceResolved !== join(postsRootPath, id) || !sourceResolved.startsWith(postsRootPath + sep)) {
    throw new Error('post path escapes library')
  }
  const info = await lstat(source)
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('post is not a regular directory')
  // 与 postsRoot 的 realpath 对齐比较：tmpdir 之类的祖先目录本身是符号链接时
  // （macOS 的 /var → /private/var），resolve 与 realpath 前缀不同，
  // 直接比较会把合法笔记误判成「逃逸」。
  const postsReal = await realpath(postsRootPath)
  const realSource = await realpath(source)
  if (realSource !== join(postsReal, id) || !realSource.startsWith(postsReal + sep)) {
    throw new Error('post path escapes library')
  }
  try {
    const trashInfo = await lstat(trashRoot)
    if (!trashInfo.isDirectory() || trashInfo.isSymbolicLink()) throw new Error('trash path is not a regular directory')
    // 同样与 libraryRoot 的 realpath 对齐，避免祖先符号链接误判。
    const libraryReal = await realpath(resolve(libraryRoot()))
    const trashReal = await realpath(trashRoot)
    if (trashReal !== join(libraryReal, 'trash') || !trashReal.startsWith(libraryReal + sep)) {
      throw new Error('trash path escapes library')
    }
  } catch (error) {
    if (error?.code === 'ENOENT') await mkdir(trashRoot, { recursive: true })
    else throw error
  }
  const destination = join(trashRoot, `${id}-${Date.now()}-${randomUUID().slice(0, 8)}`)
  const destinationResolved = resolve(destination)
  if (destinationResolved === trashRoot || !destinationResolved.startsWith(trashRoot + sep)) {
    throw new Error('trash path escapes library')
  }
  await rename(source, destination)
  return { id, path: destination, trashed: true }
}

/**
 * The HTTP surface the sidebar panel talks to.
 *
 * GET/HEAD routes are read-only. POST routes mutate plugin-owned state: the
 * recoverable trash, the settings file, the post's image assets, and outbound
 * publishing. Every POST needs the same-origin check plus the `x-luozhi-request`
 * header so a cross-site form post cannot reach it.
 */

import { parseBlocks } from './markdown.js'
import { join } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { PLATFORM_IDS, getPlatform } from './platforms.js'
import { renderDouyin, renderRichHtml, renderThread, renderToutiao, renderWechatHtml, renderXiaohongshu, THEME_IDS, validateVariant } from './render.js'
import { assertSlug, createPost, libraryRoot, listPosts, postPaths, readPost, trashPost, updatePost } from './store.js'
import { applyConfig, publicSettings, readConfig, saveConfig } from './config.js'
import { VISUAL_STYLES, coverSvg, generateImage, insertImageAtAnchor, planImages, saveCover, saveImageBytes } from './images.js'
import { prepareBundle, publishPost } from './publish.js'
import { clipWebPage, createIdea, listIdeas, promoteIdeaToPost, trashIdea, updateIdea } from './ideas.js'
import { analyzeViralArticle, createPostFromTeardown, listTeardowns, trashTeardown } from './viral.js'
import { askVideo, summarizeVideo } from './video.js'
import { expandOutline, generateTitles, polishMarkdown } from './ai-assistant.js'
import { modelInfo, listModels, selectModel, configureLocalModel } from './model-settings.js'
import { modelConfiguration, previewModels, saveModelConfiguration } from './model-routes.js'
import { ensureDefaultLlmModel } from './model-defaults.js'
import { checkCompliance } from './compliance.js'
import { CARD_THEMES, renderPostCards, savePostCardsSvg } from './cards.js'
import { readPostMeta, recordPostMetric, savePlatformOverride } from './metrics.js'
import { planDeck, renderDeckDocument, renderSlide, resolveDeckTheme } from './deck.js'
import { presentationOptions, planPresentation, reportOptions, savePresentation, saveReport, presentationFile } from './presentation.js'
import { listDeckProjects, readDeckProject, saveDeckProject, trashDeckProject } from './deck-projects.js'
import { listReportProjects, readReportProject, saveReportProject, trashReportProject } from './report-projects.js'
import { generateReport } from './report-writer.js'
import { reviseSlide } from './deck-writer.js'
import { AGENT_ROLES, dispatchTask, listTasks, readTask, recordTask, removeTask, taskPrompt } from './agents.js'

/** Route prefix; the client requests `<prefix>/posts` and `<prefix>/post`. */
export const API_PREFIX = '/api/luozhi'

/** Routes that change state and therefore require the guarded POST envelope. */
export const POST_ROUTES = [
  `${API_PREFIX}/post`,
  `${API_PREFIX}/post/meta`,
  `${API_PREFIX}/trash`,
  `${API_PREFIX}/settings`,
  `${API_PREFIX}/settings/model`,
  `${API_PREFIX}/settings/image-model`,
  `${API_PREFIX}/settings/llm`,
  `${API_PREFIX}/images/cover`,
  `${API_PREFIX}/images/save`,
  `${API_PREFIX}/images/generate`,
  `${API_PREFIX}/images/insert`,
  `${API_PREFIX}/publish`,
  `${API_PREFIX}/ideas`,
  `${API_PREFIX}/teardowns`,
  `${API_PREFIX}/video`,
  `${API_PREFIX}/assistant`,
  `${API_PREFIX}/cards`,
  `${API_PREFIX}/deck/save`,
  `${API_PREFIX}/deck/outline`,
  `${API_PREFIX}/deck/revise`,
  `${API_PREFIX}/deck/project`,
  `${API_PREFIX}/deck/trash`,
  `${API_PREFIX}/deck/export`,
  `${API_PREFIX}/report/outline`,
  `${API_PREFIX}/report/project`,
  `${API_PREFIX}/report/trash`,
  `${API_PREFIX}/report/export`,
  `${API_PREFIX}/agents`,
]

/** Read-only routes; HEAD is answered with headers only. */
export const GET_ROUTES = [
  `${API_PREFIX}/posts`,
  `${API_PREFIX}/post`,
  `${API_PREFIX}/settings`,
  `${API_PREFIX}/settings/model`,
  `${API_PREFIX}/settings/image-model`,
  `${API_PREFIX}/settings/llm`,
  `${API_PREFIX}/render`,
  `${API_PREFIX}/deck`,
  `${API_PREFIX}/deck/options`,
  `${API_PREFIX}/deck/projects`,
  `${API_PREFIX}/deck/project`,
  `${API_PREFIX}/deck/file`,
  `${API_PREFIX}/report/options`,
  `${API_PREFIX}/report/projects`,
  `${API_PREFIX}/report/project`,
  `${API_PREFIX}/agents`,
  `${API_PREFIX}/images/plan`,
  `${API_PREFIX}/asset`,
  `${API_PREFIX}/ideas`,
  `${API_PREFIX}/teardowns`,
  `${API_PREFIX}/cards`,
]

/** Drop a leading `# Title` that repeats the post title (same rule as the tool). */
function stripTitleHeading(blocks, title) {
  const first = blocks[0]
  if (first && first.type === 'heading' && first.level === 1
    && first.text.trim() === String(title ?? '').trim()) {
    return blocks.slice(1)
  }
  return blocks
}

/** Render one platform variant of a post. */
function renderOne(platformId, post, options = {}) {
  const theme = typeof options === 'string' ? options : options?.theme
  const blocks = stripTitleHeading(parseBlocks(post.body), post.title)
  const meta = { title: post.title, tags: post.tags }
  // 只有面板预览（/render 路由）需要可视化 HTML；给 model 的 variants 摘要不生成它。
  const wantPreview = options?.preview === true
  const richOptions = { theme: theme ?? 'ink' }
  const withPreview = (variant) => (wantPreview ? { ...variant, html: renderRichHtml(blocks, meta, richOptions) } : variant)
  switch (platformId) {
    case 'wechat': return { html: renderWechatHtml(blocks, { theme, footnotes: options?.footnotes, macCode: options?.macCode }) }
    case 'xiaohongshu': return withPreview(renderXiaohongshu(blocks, meta))
    case 'x': return renderThread(blocks, meta)
    case 'toutiao': return withPreview(renderToutiao(blocks, meta))
    case 'douyin': return withPreview(renderDouyin(blocks, meta))
    case 'blog': return wantPreview ? { markdown: post.body, html: renderRichHtml(blocks, meta, richOptions) } : { markdown: post.body }
    default: throw new Error(`unknown platform ${JSON.stringify(platformId)}`)
  }
}

/**
 * Render every platform variant of one post, without writing files.
 * @param {object} post - the loaded post.
 * @param {object} [overrides] - optional per-platform title/body overrides.
 * @returns {Record<string, object>} variant per platform id.
 */
function renderAll(post, overrides = {}) {
  const variants = {}
  for (const platformId of PLATFORM_IDS) {
    let variant = renderOne(platformId, post)
    const ov = overrides?.[platformId]
    if (ov && ['xiaohongshu', 'toutiao', 'douyin'].includes(platformId) && (ov.title || ov.body)) {
      const title = ov.title || variant.title
      const body = ov.body || variant.body
      const tail = platformId === 'xiaohongshu' && variant.tags?.length ? [variant.tags.join(' ')] : []
      variant = { ...variant, title, body, text: [title, body, ...tail].filter((p) => p && p.trim() !== '').join('\n\n') }
    }
    const effectiveTitle = ov?.title || post.title
    variants[platformId] = {
      label: getPlatform(platformId).label,
      delivery: getPlatform(platformId).delivery,
      limits: getPlatform(platformId).limits,
      issues: validateVariant(platformId, variant, { title: effectiveTitle, tags: post.tags }),
      ...variant,
    }
  }
  return variants
}

/** A JSON response that no cache may reuse. */
function json(payload, status = 200, head = false) {
  return new Response(head ? null : JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

/** Additional safeguards for direct, unadmitted calls. Production routes are
 * exact Connection contributions: its carrier authenticates the owning Peer
 * and applies browser Host/Origin policy before dispatching this code.
 */
function hostName(request) {
  const host = request.headers.get('host') ?? ''
  return host.startsWith('[')
    ? host.slice(1, host.indexOf(']'))
    : host.split(':')[0]
}

function hostAllowed(request) {
  const name = hostName(request).toLowerCase()
  return name === 'localhost' || name === '127.0.0.1' || name === '::1'
}

function sameOrigin(request) {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    const parsed = new URL(origin)
    const requestUrl = new URL(request.url)
    const host = request.headers.get('host') || requestUrl.host
    const hostParts = host.startsWith('[') ? host.match(/^\[([^\]]+)\](?::(\d+))?$/) : host.match(/^([^:]+)(?::(\d+))?$/)
    const hostNameValue = hostParts?.[1] || requestUrl.hostname
    const hostPort = hostParts?.[2] || requestUrl.port || (requestUrl.protocol === 'https:' ? '443' : '80')
    return parsed.protocol === requestUrl.protocol
      && parsed.hostname.toLowerCase() === hostNameValue.toLowerCase()
      && (parsed.port || (parsed.protocol === 'https:' ? '443' : '80')) === hostPort
  } catch {
    return false
  }
}

/** Decode the `data:image/...;base64,` payload the browser canvas sends. */
function decodeDataUrl(dataUrl) {
  const match = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(dataUrl ?? ''))
  if (!match) throw new Error('图片数据格式不支持；只接受 canvas 导出的 base64 PNG/JPEG/WebP')
  const ext = match[1] === 'svg+xml' ? 'svg' : match[1] === 'jpg' ? 'jpeg' : match[1]
  return { buffer: Buffer.from(match[2], 'base64'), ext }
}

/** Load a post by id, turning a bad id into a 400 and a missing post into a 404. */
async function loadPost(id) {
  const value = String(id ?? '')
  if (value === '') {
    const error = new Error('missing id')
    error.status = 400
    throw error
  }
  try {
    return await readPost(value)
  } catch (error) {
    const message = String(error?.message ?? error)
    const wrapped = new Error(message)
    wrapped.status = /invalid post id/.test(message) ? 400 : 404
    throw wrapped
  }
}

/**
 * Answer one API request.
 * @param {Request} request - the incoming fetch request.
 * @returns {Promise<Response>} the response.
 */
export async function handleRequest(request, { admitted = false } = {}) {
  const method = request.method.toUpperCase()
  const respond = (payload, status = 200) => json(payload, status, method === 'HEAD')
  if (!admitted && !hostAllowed(request)) return respond({ error: 'forbidden host' }, 403)
  if (!['GET', 'HEAD', 'POST'].includes(method)) {
    return respond({ error: 'method not allowed' }, 405)
  }

  const url = new URL(request.url, 'http://localhost')
  const route = url.pathname.slice(API_PREFIX.length).replace(/\/+$/, '')

  if (method === 'POST') {
    const path = `${API_PREFIX}${route}`
    if (!POST_ROUTES.includes(path)) return respond({ error: 'method not allowed' }, 405)
    if (!admitted && !sameOrigin(request)) return respond({ error: 'forbidden origin' }, 403)
    if (request.headers.get('x-luozhi-request') !== '1') return respond({ error: 'missing request header' }, 403)
    if (((request.headers.get('content-type') || '').toLowerCase().split(';')[0].trim()) !== 'application/json') {
      return respond({ error: 'content type must be application/json' }, 415)
    }
    let payload
    try { payload = await request.json() } catch { return respond({ error: 'invalid json' }, 400) }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return respond({ error: 'invalid json' }, 400)
    }
    try {
      switch (route) {
        case '/post': {
          const body = String(payload.body ?? '')
          const title = String(payload.title ?? '').trim()
            || body.split('\n').map((line) => line.trim()).find((line) => line !== '')?.replace(/^#+\s*/, '').slice(0, 60)
            || '未命名'
          const tags = Array.isArray(payload.tags) ? payload.tags.map(String).filter(Boolean).slice(0, 20) : undefined
          const id = typeof payload.id === 'string' ? payload.id.trim() : ''
          if (id !== '' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) {
            const existing = await readPost(id)
            const updated = await updatePost(id, { title, markdown: body, ...(tags ? { tags } : {}) })
            return respond({
              ok: true,
              created: false,
              post: { id: updated.id, title: updated.title, chars: updated.chars, updated: updated.updated, path: updated.paths.markdown },
            })
          }
          const created = await createPost({ title, markdown: body, tags: tags || [], summary: String(payload.summary ?? '') })
          return respond({
            ok: true,
            created: true,
            post: { id: created.id, title: created.title, chars: created.chars, updated: created.updated, path: created.paths.markdown },
          })
        }
        case '/trash': {
          if (typeof payload.id !== 'string') return respond({ error: 'missing id' }, 400)
          try {
            return respond({ ok: true, ...(await trashPost(payload.id)) })
          } catch (error) {
            const message = String(error?.message ?? error)
            return respond({ error: message }, /invalid post id/.test(message) ? 400 : 404)
          }
        }
        case '/settings/llm': {
          if (payload.op==='models') return respond(await previewModels(payload.kind,payload.draft))
          if (payload.op==='save') return respond(await saveModelConfiguration(payload.changes))
          return respond({error:'不支持的配置操作。'},400)
        }
        case '/settings/model':
        case '/settings/image-model': {
          const kind = route === '/settings/model' ? 'llm' : 'image'
          if (payload.op === 'models') return respond(await listModels(kind))
          if (payload.op === 'connect-local') return respond({[kind]:await configureLocalModel(kind,payload.endpoint,payload.model)})
          if (payload.op === 'set-model') return respond({ [kind]: await selectModel(kind,payload.model,payload.previous) })
          return respond({error:'不支持的模型操作。'},400)
        }
        case '/settings': {
          if (payload.llm?.apiKey || payload.image?.apiKey) return respond({error:'请在「LLM 配置」中保存模型密钥。'},400)
          const settings = await saveConfig(payload)
          applyConfig()
          return respond({ ok: true, settings })
        }
        case '/images/cover': {
          const post = await loadPost(payload.id)
          const theme = ['ink', 'mist', 'paper'].includes(payload.theme) ? payload.theme : 'ink'
          return respond({ ok: true, ...(await saveCover(post, { theme })) })
        }
        case '/images/save': {
          const post = await loadPost(payload.id)
          const { buffer, ext } = decodeDataUrl(payload.dataUrl)
          if (buffer.length === 0) return respond({ error: '图片数据为空' }, 400)
          if (buffer.length > 8 * 1024 * 1024) return respond({ error: '图片超过 8MB，请压缩后再保存' }, 413)
          const saved = await saveImageBytes(post, { buffer, ext, slot: payload.slot })
          return respond({ ok: true, ...saved })
        }
        case '/images/generate': {
          const post = await loadPost(payload.id)
          const prompt = String(payload.prompt ?? '').trim()
          if (prompt === '') return respond({ error: '缺少生图提示词' }, 400)
          const image = await generateImage({ prompt, size: payload.size })
          const saved = await saveImageBytes(post, { buffer: image.buffer, ext: image.ext, slot: payload.slot || 'ai' })
          return respond({ ok: true, ...saved })
        }
        case '/images/insert': {
          const post = await loadPost(payload.id)
          const name = String(payload.name ?? '').trim()
          if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(name) || name.includes('..')) {
            return respond({ error: 'invalid asset name' }, 400)
          }
          const { access } = await import('node:fs/promises')
          const { join } = await import('node:path')
          try { await access(join(postPaths(post.id).assets, name)) } catch {
            return respond({ error: '找不到这张配图，请重新生成后再插入' }, 404)
          }
          const anchorHeading = String(payload.anchorHeading ?? '').trim()
          // 落点优先级：封面走文首 → 指定段落序号 → 小节锚点 → 文末。
          const position = payload.position === 'top' ? 'top' : ''
          const afterParagraph = Number.isInteger(payload.afterParagraph) ? payload.afterParagraph : 0
          // alt 默认留空：不写替代文本，正文里就不会冒出和文章无关的字样。
          const alt = String(payload.alt ?? '').trim()
          const assetUrl = `${API_PREFIX}/asset?id=${encodeURIComponent(post.id)}&name=${encodeURIComponent(name)}`
          const hasAnchor = anchorHeading !== '' && post.body.split('\n')
            .some((line) => /^##(?!#)\s+(.+?)\s*#*\s*$/.test(line) && line.replace(/^##\s+/, '').replace(/#+\s*$/, '').trim() === anchorHeading)
          const placed = position === 'top' ? 'top'
            : afterParagraph > 0 ? 'paragraph'
              : hasAnchor ? 'anchor' : 'tail'
          const nextBody = insertImageAtAnchor(post.body, assetUrl, { anchorHeading, position, afterParagraph, alt })
          const updated = await updatePost(post.id, { markdown: nextBody })
          return respond({
            ok: true,
            body: updated.body,
            name,
            anchorHeading: placed === 'anchor' ? anchorHeading : '',
            afterParagraph: placed === 'paragraph' ? afterParagraph : 0,
            placed,
            chars: updated.chars,
          })
        }
        case '/publish': {
          const post = await loadPost(payload.id)
          const platforms = Array.isArray(payload.platforms) ? payload.platforms.map(String) : []
          for (const id of platforms) getPlatform(id)
          const result = await publishPost(post, { platforms, dryRun: payload.dryRun === true })
          return respond(result)
        }
        case '/post/meta': {
          const post = await loadPost(payload.id)
          const op = String(payload.op || 'override')
          if (op === 'override') {
            const meta = await savePlatformOverride(post.id, String(payload.platform || ''), {
              title: payload.title,
              body: payload.body,
              digest: payload.digest,
            })
            return respond({ ok: true, meta, variants: renderAll(post, meta.overrides) })
          }
          if (op === 'metric') {
            const meta = await recordPostMetric(post.id, payload)
            return respond({ ok: true, meta })
          }
          return respond({ error: `unknown post/meta op ${op}` }, 400)
        }
        case '/ideas': {
          const op = String(payload.op || 'create')
          if (op === 'create') {
            const idea = await createIdea({
              title: payload.title,
              text: payload.text,
              sourceUrl: payload.sourceUrl,
              excerpt: payload.excerpt,
              tags: payload.tags,
              stage: payload.stage,
            })
            return respond({ ok: true, idea })
          }
          if (op === 'clip') {
            const clipped = await clipWebPage(payload.url)
            if (payload.save !== false) {
              const idea = await createIdea({
                title: clipped.title,
                text: String(payload.note || clipped.description || '').trim(),
                sourceUrl: clipped.url,
                excerpt: clipped.content,
                tags: payload.tags || ['网页剪藏'],
              })
              return respond({ ok: true, clipped, idea })
            }
            return respond({ ok: true, clipped })
          }
          if (op === 'update') {
            const idea = await updateIdea(payload.id, payload)
            return respond({ ok: true, idea })
          }
          if (op === 'trash') {
            return respond({ ok: true, ...(await trashIdea(payload.id)) })
          }
          if (op === 'promote') {
            const promoted = await promoteIdeaToPost(payload.id)
            return respond({
              ok: true,
              ideaId: promoted.ideaId,
              post: {
                id: promoted.post.id,
                title: promoted.post.title,
                body: promoted.post.body,
                tags: promoted.post.tags,
                chars: promoted.post.chars,
                updated: promoted.post.updated,
              },
            })
          }
          return respond({ error: `unknown ideas op ${op}` }, 400)
        }
        case '/teardowns': {
          const op = String(payload.op || 'analyze')
          if (op === 'analyze') {
            const teardown = await analyzeViralArticle({
              url: payload.url,
              title: payload.title,
              text: payload.text,
              save: payload.save !== false,
            })
            return respond({ ok: true, teardown })
          }
          if (op === 'trash') {
            return respond({ ok: true, ...(await trashTeardown(payload.id)) })
          }
          if (op === 'create-post') {
            const built = await createPostFromTeardown(payload.id, { customTitle: payload.title })
            return respond({
              ok: true,
              teardownId: built.teardownId,
              post: {
                id: built.post.id,
                title: built.post.title,
                body: built.post.body,
                tags: built.post.tags,
                chars: built.post.chars,
              },
            })
          }
          return respond({ error: `unknown teardowns op ${op}` }, 400)
        }
        case '/video': {
          const op = String(payload.op || 'summarize')
          if (op === 'summarize') {
            const video = await summarizeVideo(String(payload.url ?? ''))
            return respond({ ok: true, video })
          }
          if (op === 'ask') {
            const answer = await askVideo({ url: String(payload.url ?? ''), question: String(payload.question ?? '') })
            return respond({ ok: true, answer })
          }
          return respond({ error: `unknown video op ${op}` }, 400)
        }
        case '/assistant': {
          const op = String(payload.op || 'compliance')
          const title = String(payload.title ?? '')
          const body = String(payload.body ?? '')
          if (op === 'compliance') {
            return respond({ ok: true, ...checkCompliance({ title, body }) })
          }
          if (op === 'titles') {
            return respond({ ok: true, ...(await generateTitles({ title, body })) })
          }
          if (op === 'polish') {
            return respond({ ok: true, ...(await polishMarkdown({ markdown: body, instruction: payload.instruction })) })
          }
          if (op === 'outline') {
            return respond({ ok: true, ...(await expandOutline({ topic: payload.topic || title || body.slice(0, 120), platform: payload.platform })) })
          }
          return respond({ error: `unknown assistant op ${op}` }, 400)
        }
        case '/cards': {
          const post = await loadPost(payload.id)
          const author = readConfig().accounts?.wechat?.author || ''
          const saved = await savePostCardsSvg(post, { theme: payload.theme, author })
          return respond({ ok: true, ...saved })
        }
        case '/agents': {
          const op = String(payload.op || 'dispatch')
          if (op === 'dispatch') {
            const task = await dispatchTask({ goal: payload.goal, role: payload.role, stages: payload.stages })
            return respond({ ok: true, task, prompt: taskPrompt(task) })
          }
          if (op === 'record') {
            const task = await recordTask(payload.id, {
              status: payload.status, stageIndex: payload.stageIndex,
              stageState: payload.stageState, log: payload.log,
            })
            return respond({ ok: true, task })
          }
          if (op === 'read') {
            return respond({ ok: true, task: await readTask(payload.id), prompt: taskPrompt(await readTask(payload.id)) })
          }
          if (op === 'remove') {
            return respond({ ok: true, ...(await removeTask(payload.id)) })
          }
          return respond({ error: `unknown agents op ${op}` }, 400)
        }
        case '/deck/outline':
          return respond({ ok: true, ...(await planPresentation(payload)) })
        case '/deck/revise':
          return respond({ ok: true, slide: await reviseSlide(payload) })
        case '/deck/project':
          return respond({ ok: true, project: await saveDeckProject(payload) })
        case '/deck/trash':
          return respond({ ok: true, ...(await trashDeckProject(payload)) })
        case '/deck/export': {
          const {id,name,total,format}=await savePresentation(payload)
          return respond({ok:true,id,name,total,format})
        }
        case '/report/outline': {
          const post = payload.id
            ? await loadPost(payload.id).catch(() => { throw new Error('参考文稿不可用，请重新选择，或直接输入要求。') })
            : null
          const result = await generateReport({
            post, prompt: payload.prompt, material: payload.material, audience: payload.audience,
            purpose: payload.purpose, sections: payload.sections ?? 6, mode: payload.mode ?? 'ai', density: payload.density,
          })
          return respond({ ok: true, ...result })
        }
        case '/report/project':
          return respond({ ok: true, project: await saveReportProject(payload) })
        case '/report/trash':
          return respond({ ok: true, ...(await trashReportProject(payload)) })
        case '/report/export': {
          const { id, name, total, palette } = await saveReport({ report: payload.report, palette: payload.palette })
          return respond({ ok: true, id, name, total, palette, format: 'report' })
        }
        case '/deck/save': {
          // 讲稿整份文档写进 variants/deck.html，幂等可重复调用。
          const post = await loadPost(payload.id)
          const theme = resolveDeckTheme(payload.theme)
          const slideNumber = payload.slideNumber !== false
          const doc = renderDeckDocument(post, { theme, slideNumber })
          const target = join(post.paths.variants, 'deck.html')
          await mkdir(post.paths.variants, { recursive: true })
          await writeFile(target, doc.html, 'utf8')
          return respond({ ok: true, path: target, theme, total: doc.meta.total }, 200)
        }
        default:
          return respond({ error: 'not found' }, 404)
      }
    } catch (error) {
      const message = String(error?.message ?? error)
      return respond({ error: message }, error?.status || 400)
    }
  }

  if (route === '/settings') return respond({ settings: publicSettings() }, 200)
  if (route === '/settings/llm') {
    // 文本模型从未配置、本机 Magpie 网关在线时，自动补一个默认文本模型。
    await ensureDefaultLlmModel().catch(() => {})
    return respond(modelConfiguration())
  }
  if (route === '/settings/model') return respond({ llm: modelInfo('llm') })
  if (route === '/settings/image-model') return respond({ image: modelInfo('image') })

  if (route === '/ideas') {
    const stage = url.searchParams.get('stage') || ''
    const tag = url.searchParams.get('tag') || ''
    return respond({ ideas: await listIdeas({ stage, tag }) }, 200)
  }

  if (route === '/teardowns') {
    return respond({ teardowns: await listTeardowns() }, 200)
  }

  if (route === '/cards') {
    try {
      const post = await loadPost(url.searchParams.get('id'))
      const theme = CARD_THEMES[url.searchParams.get('theme')] ? url.searchParams.get('theme') : 'paper'
      const author = readConfig().accounts?.wechat?.author || ''
      return respond(renderPostCards(post, { theme, author }), 200)
    } catch (error) {
      return respond({ error: String(error?.message ?? error) }, error?.status || 400)
    }
  }

  if (route === '/posts') {
    const posts = await listPosts()
    return respond({ library: libraryRoot(), posts }, 200)
  }

  if (route === '/post') {
    const id = url.searchParams.get('id')
    if (!id) return respond({ error: 'missing id' }, 400)
    try {
      const post = await readPost(id)
      const meta = await readPostMeta(post.id)
      return respond({
        post: {
          id: post.id,
          title: post.title,
          status: post.status,
          tags: post.tags,
          platforms: post.platforms,
          chars: post.chars,
          updated: post.updated,
          body: post.body,
          summary: post.summary,
        },
        meta,
        variants: renderAll(post, meta.overrides),
      }, 200)
    } catch (error) {
      return respond({ error: String(error?.message ?? error) }, 404)
    }
  }

  if (route === '/agents') {
    // GET：任务清单 + 角色目录（UI 编队选择用）。
    const tasks = await listTasks({ includeDone: url.searchParams.get('all') === '1' })
    return respond({ tasks, roles: AGENT_ROLES }, 200)
  }

  if (route === '/deck/options') return respond(presentationOptions())
  if (route === '/report/options') return respond(reportOptions())
  if (route === '/report/projects' || route === '/report/project') {
    try {
      return route === '/report/projects'
        ? respond({ projects: await listReportProjects() })
        : respond({ project: await readReportProject(url.searchParams.get('projectId')) })
    } catch (error) { return respond({ error: error.message }, error.status || 400) }
  }
  if (route === '/deck/projects' || route === '/deck/project') {
    try {
      return route === '/deck/projects'
        ? respond({ projects: await listDeckProjects() })
        : respond({ project: await readDeckProject(url.searchParams.get('projectId')) })
    } catch (error) { return respond({ error: error.message }, error.status || 400) }
  }
  if (route === '/deck/file') {
    try { return await presentationFile(url.searchParams.get('id'), method === 'HEAD') }
    catch { return respond({ error: '找不到导出文件，请重新导出。' }, 404) }
  }

  // Legacy read-only Markdown conversion. It never calls a model. The studio
  // uses /deck/outline and /deck/export and doesn't reparse the source on save.
  if (route === '/deck') {
    try {
      const post = await loadPost(url.searchParams.get('id'))
      const theme = resolveDeckTheme(url.searchParams.get('theme'))
      const slideNumber = url.searchParams.get('slideNumber') !== '0'
      const { slides, meta } = planDeck(post)
      return respond({
        theme,
        slides,
        meta,
        // 逐页 HTML：客户端按需拼装，避免一次性传整份文档。
        html: slides.map((slide, index) => renderSlide(slide, { theme, index, total: slides.length, slideNumber })),
      }, 200)
    } catch (error) {
      return respond({ error: String(error?.message ?? error) }, error?.status || 400)
    }
  }

  if (route === '/render') {
    try {
      const post = await loadPost(url.searchParams.get('id'))
      const platformId = url.searchParams.get('platform') || 'wechat'
      const platform = getPlatform(platformId)
      const theme = THEME_IDS.includes(url.searchParams.get('theme')) ? url.searchParams.get('theme') : 'ink'
      const footnotes = url.searchParams.get('footnotes') === '1'
      const macCode = url.searchParams.get('macCode') === '1'
      const variant = renderOne(platformId, post, { theme, footnotes, macCode, preview: true })
      return respond({
        platform: platformId,
        label: platform.label,
        delivery: platform.delivery,
        limits: platform.limits,
        issues: validateVariant(platformId, variant, { title: post.title, tags: post.tags }),
        variant,
      }, 200)
    } catch (error) {
      return respond({ error: String(error?.message ?? error) }, error?.status || 400)
    }
  }

  if (route === '/images/plan') {
    try {
      const post = await loadPost(url.searchParams.get('id'))
      const styleParam = url.searchParams.get('style') || ''
      const plan = planImages(post, styleParam && VISUAL_STYLES[styleParam] ? { visualStyle: styleParam } : {})
      return respond({
        style: plan.style,
        title: post.title,
        // 风格元数据：客户端画风选择器直接用，不必再硬编码一份。
        styles: VISUAL_STYLES,
        slots: Array.isArray(plan) ? plan : plan.slots || [],
      }, 200)
    } catch (error) {
      return respond({ error: String(error?.message ?? error) }, error?.status || 400)
    }
  }

  if (route === '/asset') {
    try {
      const id = assertSlug(url.searchParams.get('id'))
      const name = String(url.searchParams.get('name') || '')
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(name) || name.includes('..')) {
        return respond({ error: 'invalid asset name' }, 400)
      }
      const { readFile } = await import('node:fs/promises')
      const { join } = await import('node:path')
      const file = join(postPaths(id).assets, name)
      const bytes = await readFile(file)
      const ext = name.toLowerCase().split('.').pop()
      const type = ext === 'svg' ? 'image/svg+xml'
        : ext === 'png' ? 'image/png'
          : ext === 'webp' ? 'image/webp'
            : ext === 'gif' ? 'image/gif'
              : 'image/jpeg'
      return new Response(method === 'HEAD' ? null : bytes, {
        status: 200,
        headers: { 'content-type': type, 'cache-control': 'no-store' },
      })
    } catch (error) {
      return respond({ error: '未找到该图片' }, 404)
    }
  }

  return respond({ error: 'not found' }, 404)
}

/**
 * Register the routes on the client connection bridge, if this deployment
 * has one. The bridge authenticates the owning Peer, so its admitted calls
 * skip the Host/Origin checks; direct calls keep them for tests.
 * @param {object} ctx - plugin context.
 * @returns {boolean} whether the routes were registered.
 */
export function registerApi(ctx) {
  const mount = (scope) => {
    const connection = scope.connection
    if (!connection?.fetch?.register) return false
    const entries = new Map()
    for (const path of GET_ROUTES) entries.set(path, [...(entries.get(path) || []), 'GET', 'HEAD'])
    for (const path of POST_ROUTES) entries.set(path, [...(entries.get(path) || []), 'POST'])
    for (const [path, methods] of entries) {
      // One Context-owned effect per contribution preserves asynchronous
      // disposal and prevents an earlier route leaking if a later one collides.
      scope.effect(() => connection.fetch.register({
        path, methods, requestBody: 'buffered',
        fetch: (request) => handleRequest(request, { admitted: true }),
      }), `luozhi: ${path}`)
    }
    return true
  }
  if (typeof ctx.inject === 'function') {
    ctx.inject(['connection'], (scope) => { mount(scope) })
    return true
  }
  return mount(ctx)
}

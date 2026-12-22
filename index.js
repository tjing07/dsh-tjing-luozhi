/**
 * Luo Zhi (落纸) — write once in Markdown, derive each platform's shape.
 *
 * The Host half owns the content library and the renderers; the model reaches
 * them through one tool with a stable schema. Rendering is a pure local
 * transform: nothing here contacts a platform, so a render can never publish.
 *
 * @module dsh-tjing-luozhi
 */

import { parseBlocks, countChars } from './lib/markdown.js'
import { PLATFORM_IDS, getPlatform, platformRows } from './lib/platforms.js'
import { registerApi } from './lib/api.js'
import { planPresentation, presentationOptions, reportOptions, savePresentation, saveReport } from './lib/presentation.js'
import { listDeckProjects, readDeckProject, saveDeckProject, trashDeckProject } from './lib/deck-projects.js'
import { listReportProjects, readReportProject, saveReportProject, trashReportProject } from './lib/report-projects.js'
import { generateReport } from './lib/report-writer.js'
import { PALETTES, reportFromSlides } from './lib/report.js'
import { reviseSlide } from './lib/deck-writer.js'
import { modelInfo, listModels, selectModel } from './lib/model-settings.js'
import { bindModelKeys } from './lib/model-keys.js'
import { modelConfiguration } from './lib/model-routes.js'
import { DESIGNS, LAYOUTS } from './lib/slide-design.js'
import {
  previewDocument,
  renderDouyin,
  renderThread,
  renderToutiao,
  renderWechatHtml,
  renderXiaohongshu,
  validateVariant,
} from './lib/render.js'
import {
  configureStore,
  createPost,
  libraryRoot,
  listPosts,
  readPost,
  trashPost,
  updatePost,
  writeVariant,
} from './lib/store.js'
import { configureSettings } from './lib/settings.js'
import { applyConfig, readConfig, setRuntimePostsRoot } from './lib/config.js'

export const name = 'tjing-luozhi'
// 只注入必需服务：配置写在自己的 settings.json 里，不依赖 configEditor，
// 免得某些 profile 缺这个服务时整个插件不激活、侧边栏入口消失。
export const inject = ['tools']

// 这里刻意不导出 Config：Cordis 只接受 schemastery 形状的 schema
// （内部读 Config['~standard'].validate），普通对象会让插件在激活前就抛
// “Cannot read properties of undefined (reading 'validate')”，
// 整个 Host 半区不加载，侧边栏面板就只能显示接口未就绪。
// 本插件没有运行时依赖，拿不到 schemastery，因此改用 apply 里的就地校验。

const ACTIONS = [
  'platforms', 'list', 'read', 'create', 'update', 'render', 'preview',
  'publish', 'trash', 'settings', 'images', 'ideas', 'viral', 'assistant', 'cards', 'metrics', 'agents', 'deck',
  'report',
]

/**
 * Drop a leading `# Title` that merely repeats the post title: every platform
 * takes the title in its own field, so repeating it in the body would publish
 * the same line twice.
 */
function stripTitleHeading(blocks, title) {
  const first = blocks[0]
  if (first && first.type === 'heading' && first.level === 1
    && first.text.trim() === String(title ?? '').trim()) {
    return blocks.slice(1)
  }
  return blocks
}

/** Render one platform variant without writing anything. */
function renderOne(platformId, post, options = {}) {
  const blocks = stripTitleHeading(parseBlocks(post.body), post.title)
  const meta = { title: post.title, tags: post.tags }
  switch (platformId) {
    case 'wechat':
      return { platform: platformId, html: renderWechatHtml(blocks, options) }
    case 'xiaohongshu':
      return { platform: platformId, ...renderXiaohongshu(blocks, meta) }
    case 'x':
      return { platform: platformId, ...renderThread(blocks, meta) }
    case 'toutiao':
      return { platform: platformId, ...renderToutiao(blocks, meta) }
    case 'douyin':
      return { platform: platformId, ...renderDouyin(blocks, meta) }
    case 'blog':
      return { platform: platformId, markdown: post.body }
    default:
      throw new Error(`no renderer for platform ${JSON.stringify(platformId)}`)
  }
}

/** The variant's file name and serialized content. */
function variantFile(platformId, variant) {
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
      return { name: 'blog.md', content: variant.markdown }
    default:
      throw new Error(`no variant file for ${JSON.stringify(platformId)}`)
  }
}

/** A one-line length summary for the model, so it need not re-read the body. */
function lengthSummary(platformId, variant) {
  switch (platformId) {
    case 'wechat':
      return `HTML ${variant.html.length} 字节`
    case 'xiaohongshu':
      return `标题 ${countChars(variant.title)} 字 · 正文 ${countChars(variant.body)} 字 · 标签 ${variant.tags.length} 个`
    case 'x':
      return `${variant.tweets.length} 条线程 · 最长 ${Math.max(0, ...variant.tweets.map(countChars))} 字`
    case 'toutiao':
      return `标题 ${countChars(variant.title)} 字 · 正文 ${countChars(variant.body)} 字`
    case 'douyin':
      return `标题 ${countChars(variant.title)} 字 · 文案 ${countChars(variant.body)} 字`
    case 'blog':
      return `Markdown ${countChars(variant.markdown)} 字`
    default:
      return ''
  }
}

/**
 * Resolve the platforms to render: the requested set, else the post's saved
 * set, else every platform the catalog knows.
 */
function resolvePlatforms(requested, post) {
  const list = Array.isArray(requested) && requested.length > 0
    ? requested
    : Array.isArray(post.platforms) && post.platforms.length > 0
      ? post.platforms
      : PLATFORM_IDS
  for (const id of list) getPlatform(id)
  return [...new Set(list)]
}

const deckSlide = {
  type: 'object', additionalProperties: false, required: ['kind', 'title'], properties: {
    kind: { type: 'string', enum: Object.keys(LAYOUTS) }, title: { type: 'string', maxLength: 30 },
    subtitle: { type: 'string', maxLength: 64 }, notes: { type: 'string', maxLength: 600 },
    items: { type: 'array', maxItems: 3, items: { type: 'object', additionalProperties: false, required: ['label'], properties: {
      label: { type: 'string', maxLength: 12 }, detail: { type: 'string', maxLength: 44 },
    } } },
  },
}

/** The tool definition. */
function definition() {
  return {
    name: 'luozhi',
    description:
      '落纸：写作与演示工作台。支持按要求生成 PPT 大纲和可编辑 PowerPoint (deck)、灵感收集与网页剪藏(ideas)、爆款文章拆解(viral)、'
      + 'AI标题工坊与去AI味润色/合规体检(assistant)、多平台排版(render/preview)、小红书3:4多页图文卡片(cards)、'
      + 'AI上下文配图与小节精准插入(images)、多端发布与公众号正文自动传图(publish)及效果复盘(metrics)。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: {
          type: 'string',
          enum: ACTIONS,
          description:
            'platforms 列出平台规范；list 列内容库；read 读一篇；create 新建；update 改标题/正文/标签；'
            + 'render 生成平台版本；preview 生成预览页；cards 生成小红书3:4多页卡片SVG；'
            + 'publish 生成发布包或调用平台接口（传 live=true 实际发接口）；'
            + 'ideas 灵感库（op=list|create|update|trash|clip|promote）；'
            + 'viral 爆款拆解（op=analyze|list|trash|create-post）；'
            + 'assistant 写作助手（op=titles|polish|outline|compliance）；'
            + 'images 配图（op=plan|cover|generate|insert）；'
            + 'metrics 平台微调与发布复盘（op=read|override|record）；'
            + 'agents Agent 任务台账（op=dispatch|list|read|record|remove），执行 Agent 用 record 回报阶段与日志；'
            + 'deck 独立演示文稿：op=options|outline|revise|list|read|save|trash|export。outline 仅需 prompt，id 可选指参考文章。revise 用 slide、page、pages 和 instruction 只改一页，返回候选，不自动覆盖。仅用户要求调用写作模型时传 mode=ai。list/read 查看演示库；save 保存完整 draft，更新和 trash 需 projectId 与 revision；export 用 slides 或 projectId。'
            + 'report 讲解稿（长文档 HTML）：op=options|outline|list|read|save|trash|export|from-deck。outline 用 prompt（可选 id 指参考文章、material 粘贴原文、sections 章节数 3–16、density）生成完整文档；默认 mode=local 原文直出，仅用户要求调用写作模型时传 mode=ai。save 保存完整 draft（含 report 文档模型），更新和 trash 需 projectId 与 revision；export 用 report 或 projectId 导出单文件 HTML；from-deck 把演示 slides 或 projectId 转成讲解稿初稿。'
            + 'trash 移入可恢复备份；settings 查看配置状态，op=connections 查看文本与生图的接入方式。文本模型 op=model|models|set-model，生图模型 op=image-model|image-models|set-image-model，分别查询当前、读取候选、切换模型。仅用户明确要求时切换。接入授权与密钥仅由用户在 LLM 配置中操作。',
        },
        id: {
          type: 'string',
          description: '内容/灵感/爆款拆解 id。',
        },
        op: {
          type: 'string',
          description: '子操作类型（用于 images / ideas / viral / assistant / metrics）。',
        },
        theme: {
          type: 'string',
          enum: ['ink', 'mist', 'paper', 'jade', 'sunset'],
          description: '排版/封面/卡片风格，默认 ink。',
        },
        visualStyle: {
          type: 'string',
          enum: ['editorial', 'minimal-flat', 'warm-film', 'tech-diagram'],
          description: '全文统一 AI 配图画风预设。',
        },
        anchorHeading: {
          type: 'string',
          description: '配图精准插入的目标二级标题文本（省略时插入文末）。',
        },
        afterParagraph: {
          type: 'number',
          description: '配图插到正文第 n 段之后（只数普通段落，跳过标题/列表/引用/代码/表格）；用于在文章中间任意段落配图。',
        },
        model: { type: 'string', maxLength: 256, description: 'settings 的 set-model 或 set-image-model 使用：落纸相应网关的完整模型 ID。' },
        prompt: { type: 'string', description: 'PPT 主题或生成要求、生图提示词或改写指令。' },
        audience: { type: 'string', description: 'PPT 受众。' },
        purpose: { type: 'string', description: 'PPT 场景或目标。' },
        duration: { type: 'integer', minimum: 0, maximum: 120, description: '演讲分钟数，0 为自动。' },
        projectId: { type: 'string', description: '演示项目 UUID，与文章 id 无关。' },
        revision: { type: 'integer', minimum: 0, description: '新建为 0，更新用 read 返回的 revision。' },
        draft: { type: 'object', additionalProperties: true, description: '演示草稿：prompt 或 slides，及可选 name、design、purpose、audience、duration、pages、mode、step 等。更新传完整草稿。' },
        instruction: { type: 'string', description: '仅对当前页的修改要求。' },
        slide: deckSlide,
        page: { type: 'integer', minimum: 1, maximum: 12, description: '从 1 开始的页码。' },
        pages: { type: 'integer', minimum: 3, maximum: 12 },
        density: { type: 'string', enum: ['concise', 'regular'] },
        design: { type: 'string', enum: Object.keys(DESIGNS) },
        format: { type: 'string', enum: ['pptx', 'html'] },
        mode: { type: 'string', enum: ['ai', 'local'] },
        slides: { type: 'array', minItems: 3, maxItems: 12, items: deckSlide },
        sections: { type: 'integer', minimum: 3, maximum: 16, description: '讲解稿章节数（report outline）。' },
        material: { type: 'string', description: '讲解稿的粘贴原文（report outline 的 mode=local 使用）。' },
        palette: { type: 'string', enum: Object.keys(PALETTES), description: '讲解稿配色，默认 teal。' },
        report: { type: 'object', additionalProperties: true, description: '讲解稿文档模型：{ title, subtitle, chips, sections:[{ title, lead, blocks }] }。' },
        url: { type: 'string', description: '用于灵感网页剪藏、爆款拆解抓取或发布链接记录的 http(s) 网址。' },
        text: { type: 'string', description: '灵感正文或待拆解的爆款文章原文。' },
        stage: { type: 'string', enum: ['inbox', 'planned', 'drafted'], description: '灵感阶段。' },
        platform: { type: 'string', enum: PLATFORM_IDS, description: '单个目标平台 id。' },
        size: { type: 'string', description: '生图尺寸，例如 1024x1024。' },
        live: {
          type: 'boolean',
          description: 'publish 时设为 true 则真实调用公众号草稿/X 接口发送。',
        },
        dryRun: {
          type: 'boolean',
          description: 'publish 时只生成发布包与检查结果，不向外部平台发送。',
        },
        views: { type: 'number', description: '复盘阅读/播放量。' },
        likes: { type: 'number', description: '复盘点赞数。' },
        saves: { type: 'number', description: '复盘收藏数。' },
        comments: { type: 'number', description: '复盘评论数。' },
        title: { type: 'string', description: '标题。create 必填；update 用于改标题。' },
        markdown: {
          type: 'string',
          description: 'Markdown 正文。create 时为新正文，update 时为整篇替换。',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: '标签，不带 # 号。小红书会转成 #话题 并受数量上限约束。',
        },
        platforms: {
          type: 'array',
          items: { type: 'string', enum: PLATFORM_IDS },
          description: '目标平台。render/preview 省略时用该内容已保存的平台，再省略则用全部平台。',
        },
        summary: { type: 'string', description: '一句话摘要，用于列表展示或平台摘要微调。' },
        status: {
          type: 'string',
          enum: ['draft', 'ready', 'published'],
          description: '内容状态。draft 草稿，ready 可发，published 已发。',
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['ok', 'summary'],
        properties: {
          ok: { type: 'boolean' },
          summary: { type: 'string' },
          data: { type: 'object', additionalProperties: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: value.summary }],
    },
    async execute(args) {
      switch (args.action) {
        case 'deck': {
          if (!args.op || args.op === 'options') return { ok: true, summary: `PPT 模板：${Object.keys(DESIGNS).join(' / ')}。`, data: presentationOptions() }
          if (args.op === 'outline') {
            const data = await planPresentation({ ...args, mode: args.mode || 'local' })
            return { ok: true, summary: `已生成 ${data.slides.length} 页大纲（${data.mode}）。${data.warning}\n${JSON.stringify(data.slides)}`, data }
          }
          if (args.op === 'revise') {
            const slide = await reviseSlide(args)
            return { ok: true, summary: `第 ${args.page} 页候选（未写入）：${JSON.stringify(slide)}`, data: { slide } }
          }
          if (args.op === 'list') {
            const projects = await listDeckProjects()
            const rows = projects.map(p => `${p.title} · ${p.total} 页 · ${p.projectId} · v${p.revision}`)
            return { ok: true, summary: rows.join('\n') || '还没有演示文稿。', data: { projects } }
          }
          if (args.op === 'read' || args.op === 'save') {
            const data = args.op === 'read' ? await readDeckProject(args.projectId) : await saveDeckProject(args)
            const info = `${data.title} · ${data.projectId} · v${data.revision}`
            return { ok: true, summary: args.op === 'save' ? `已存入演示库：${info}` : `${info}\n${JSON.stringify(data.draft)}`, data }
          }
          if (args.op === 'trash') {
            const data = await trashDeckProject(args)
            return { ok: true, summary: '已将演示项目移至本机回收备份，已导出的文件不受影响。', data }
          }
          if (args.op === 'export') {
            const draft = args.projectId && !args.slides ? (await readDeckProject(args.projectId)).draft : args
            const data = await savePresentation({ slides: draft.slides, design: args.design ?? draft.design, format: args.format })
            return { ok: true, summary: `已导出 ${data.total} 页：${data.path}`, data }
          }
          throw new Error('未知的 PPT 操作。')
        }
        case 'report': {
          if (!args.op || args.op === 'options') return { ok: true, summary: `讲解稿配色：${Object.keys(PALETTES).join(' / ')}。`, data: reportOptions() }
          if (args.op === 'outline') {
            const post = args.id ? await readPost(args.id).catch(() => { throw new Error('参考文稿不可用，请重新选择，或直接输入要求。') }) : null
            const data = await generateReport({
              post, prompt: args.prompt, material: args.material, audience: args.audience,
              purpose: args.purpose, sections: args.sections ?? 6, mode: args.mode || 'local', density: args.density,
            })
            return { ok: true, summary: `已生成 ${data.report.sections.length} 章讲解稿（${data.mode}）。${data.warning}\n${JSON.stringify(data.report)}`, data }
          }
          if (args.op === 'list') {
            const projects = await listReportProjects()
            const rows = projects.map(p => `${p.title} · ${p.total} 章 · ${p.chars} 字 · ${p.projectId} · v${p.revision}`)
            return { ok: true, summary: rows.join('\n') || '还没有讲解稿。', data: { projects } }
          }
          if (args.op === 'read' || args.op === 'save') {
            const data = args.op === 'read' ? await readReportProject(args.projectId) : await saveReportProject(args)
            const info = `${data.title} · ${data.projectId} · v${data.revision}`
            return { ok: true, summary: args.op === 'save' ? `已存入讲解稿库：${info}` : `${info}\n${JSON.stringify(data.draft)}`, data }
          }
          if (args.op === 'trash') {
            const data = await trashReportProject(args)
            return { ok: true, summary: '已将讲解稿移至本机回收备份，已导出的文件不受影响。', data }
          }
          if (args.op === 'export') {
            const draft = args.projectId && !args.report ? (await readReportProject(args.projectId)).draft : { report: args.report, palette: args.palette }
            const data = await saveReport({ report: draft.report, palette: args.palette ?? draft.palette })
            return { ok: true, summary: `已导出讲解稿（${data.total} 章）：${data.path}`, data }
          }
          if (args.op === 'from-deck') {
            const draft = args.projectId && !args.slides ? (await readDeckProject(args.projectId)).draft : args
            const report = reportFromSlides(draft.slides)
            return { ok: true, summary: `已把 ${draft.slides.length} 页演示转成讲解稿初稿（${report.sections.length} 章），可在块编辑器里继续扩写。\n${JSON.stringify(report)}`, data: { report } }
          }
          throw new Error('未知的讲解稿操作。')
        }
        case 'platforms':
          return {
            ok: true,
            summary: `落纸支持 ${PLATFORM_IDS.length} 个平台：${platformRows().map((row) => `${row.id}(${row.label})`).join('、')}。`,
            data: { library: libraryRoot(), platforms: platformRows() },
          }

        case 'list': {
          const posts = await listPosts()
          return {
            ok: true,
            summary: posts.length === 0
              ? `内容库为空（${libraryRoot()}）。用 create 新建第一篇。`
              : `${posts.length} 篇内容：\n` + posts
                .map((post) => `- ${post.id} · ${post.title} · ${post.status} · ${post.chars} 字`)
                .join('\n'),
            data: { library: libraryRoot(), posts },
          }
        }

        case 'read': {
          const post = await readPost(args.id)
          return {
            ok: true,
            summary: `${post.id} · ${post.title} · ${post.status} · ${post.chars} 字\n\n${post.body.slice(0, 4000)}`,
            data: {
              id: post.id,
              title: post.title,
              status: post.status,
              tags: post.tags,
              platforms: post.platforms,
              chars: post.chars,
              body: post.body,
              path: post.paths.markdown,
            },
          }
        }

        case 'create': {
          const post = await createPost({
            title: args.title,
            markdown: args.markdown ?? '',
            tags: args.tags ?? [],
            platforms: args.platforms ?? [],
            summary: args.summary ?? '',
          })
          return {
            ok: true,
            summary: `已新建 ${post.id} · ${post.title}（${post.chars} 字），原文在 ${post.paths.markdown}。`,
            data: { id: post.id, title: post.title, path: post.paths.markdown },
          }
        }

        case 'update': {
          const post = await updatePost(args.id, {
            title: args.title,
            markdown: args.markdown,
            tags: args.tags,
            platforms: args.platforms,
            summary: args.summary,
            status: args.status,
          })
          return {
            ok: true,
            summary: `已更新 ${post.id} · ${post.title}（${post.chars} 字，${post.status}）。`,
            data: { id: post.id, title: post.title, chars: post.chars, status: post.status },
          }
        }

        case 'render': {
          const post = await readPost(args.id)
          const platforms = resolvePlatforms(args.platforms, post)
          const results = []
          for (const platformId of platforms) {
            const variant = renderOne(platformId, post)
            const issues = validateVariant(platformId, variant, { title: post.title, tags: post.tags })
            const file = variantFile(platformId, variant)
            const path = await writeVariant(post.id, file.name, file.content)
            results.push({
              platform: platformId,
              label: getPlatform(platformId).label,
              path,
              issues,
              length: lengthSummary(platformId, variant),
            })
          }
          if (args.platforms && args.platforms.length > 0) {
            await updatePost(post.id, { platforms })
          }
          const problems = results.filter((row) => row.issues.length > 0)
          return {
            ok: problems.length === 0,
            summary: `已渲染 ${post.id} 的 ${results.length} 个平台版本：\n`
              + results.map((row) => `- ${row.label}：${row.length}${row.issues.length > 0 ? ' ⚠ ' + row.issues.join('；') : ''}`).join('\n'),
            data: { id: post.id, variants: results },
          }
        }

        case 'preview': {
          const post = await readPost(args.id)
          const platforms = resolvePlatforms(args.platforms, post)
          const pages = []
          for (const platformId of platforms) {
            const variant = renderOne(platformId, post)
            const document = previewDocument(platformId, variant, { title: post.title, tags: post.tags })
            const path = await writeVariant(post.id, `preview-${platformId}.html`, document)
            pages.push({ platform: platformId, label: getPlatform(platformId).label, path })
          }
          return {
            ok: true,
            summary: `已生成 ${pages.length} 个预览页，用浏览器打开即可看到该平台排版：\n`
              + pages.map((page) => `- ${page.label}：${page.path}`).join('\n'),
            data: { id: post.id, previews: pages },
          }
        }

        case 'publish': {
          const post = await readPost(args.id)
          const platforms = resolvePlatforms(args.platforms, post)
          const packages = []
          for (const platformId of platforms) {
            const variant = renderOne(platformId, post)
            const issues = validateVariant(platformId, variant, { title: post.title, tags: post.tags })
            const file = variantFile(platformId, variant)
            const path = await writeVariant(post.id, `publish-${file.name}`, file.content)
            packages.push({ platform: platformId, label: getPlatform(platformId).label, path, issues, delivery: getPlatform(platformId).delivery })
          }
          const blocked = packages.filter((row) => row.issues.length > 0)
          if (blocked.length === 0) await updatePost(post.id, { platforms, status: 'ready' })

          if (args.live === true || typeof args.dryRun === 'boolean') {
            const { publishPost } = await import('./lib/publish.js')
            const dispatched = await publishPost(post, {
              platforms,
              dryRun: args.dryRun === true && args.live !== true,
            })
            return {
              ok: dispatched.ok && blocked.length === 0,
              summary: dispatched.results
                .map((row) => `- ${row.label || row.platform}：${row.ok ? (row.error || row.detail || '完成') : '失败 · ' + (row.error || '')}`)
                .join('\n'),
              data: {
                id: post.id,
                status: blocked.length === 0 ? 'ready' : post.status,
                packages,
                results: dispatched.results,
              },
            }
          }

          return {
            ok: blocked.length === 0,
            summary: blocked.length === 0
              ? `已准备 ${packages.length} 个平台发布包，文章已标记为可发。`
              : `发布包已生成，但有 ${blocked.length} 个平台需要修正超限问题。`,
            data: { id: post.id, status: blocked.length === 0 ? 'ready' : post.status, packages },
          }
        }

        case 'trash': {
          const moved = await trashPost(args.id)
          return {
            ok: true,
            summary: `已把 ${moved.id} 移入可恢复备份 ${moved.path}；原文与资源完整保留，未永久删除。`,
            data: { id: moved.id, path: moved.path, trashed: true },
          }
        }

        case 'settings': {
          if (args.op === 'connections') {
            const config=modelConfiguration()
            const data={keyStore:config.keyStore}
            for (const kind of ['llm','image']) {
              const {route}=config[kind]
              const {model,protocol}=config[kind][route]
              data[kind]={route,protocol,model,configured:modelInfo(kind).configured}
            }
            const name=entry=>!entry.configured?'未配置':entry.route==='magpie'?'Magpie':`直连 (${entry.protocol})`
            return {ok:true,summary:`文本：${name(data.llm)}；生图：${name(data.image)}；凭据服务：${data.keyStore?'可用':'不可用'}`,data}
          }
          const kind = ['image-model','image-models','set-image-model'].includes(args.op) ? 'image' : 'llm'
          if (args.op === 'models' || args.op === 'image-models') {
            const data = await listModels(kind)
            return {ok:true,summary:data.models.join('\n'),data}
          }
          if (['model','set-model','image-model','set-image-model'].includes(args.op)) {
            const info = args.op.startsWith('set-') ? await selectModel(kind,args.model) : modelInfo(kind)
            return {ok:true,summary:`落纸${kind==='image'?'生图':'文本'}模型：${info.configured ? info.model : '未启用'}`,data:{[kind]:info}}
          }
          const { publicSettings } = await import('./lib/config.js')
          const settings = publicSettings()
          return {
            ok: true,
            summary: `当前笔记保存目录：${settings.postsRoot}${settings.customized ? '（自定义）' : '（默认）'}；`
              + `AI 写作模型：${modelInfo('llm').configured ? settings.llm.model : '未启用'}；`
              + `AI 生图：${modelInfo('image').configured ? settings.image.model : '未配置'}；`
              + `公众号：${settings.accounts.wechat.hasSecret ? '已配置' : '未配置'}。`,
            data: { settings },
          }
        }

        case 'images': {
          const post = await readPost(args.id)
          const op = String(args.op || 'plan')
          if (op === 'plan') {
            const { planImages } = await import('./lib/images.js')
            const plan = planImages(post, args.visualStyle ? { visualStyle: args.visualStyle } : {})
            const slots = Array.isArray(plan) ? plan : plan.slots || []
            return {
              ok: true,
              summary: `配图建议 ${slots.length} 个（画风：${plan.style || 'editorial'}）：\n`
                + slots.map((slot) => `- ${slot.role}（${slot.ratio}${slot.anchorHeading ? ` · 锚点:${slot.anchorHeading}` : ''}）：${slot.prompt}`).join('\n'),
              data: { id: post.id, style: plan.style, slots },
            }
          }
          if (op === 'cover') {
            const { saveCover } = await import('./lib/images.js')
            const saved = await saveCover(post, { theme: args.theme || 'ink' })
            return { ok: true, summary: `已生成封面 ${saved.path}`, data: { id: post.id, ...saved } }
          }
          if (op === 'generate') {
            const { generateImage, insertImageAtAnchor, saveImageBytes } = await import('./lib/images.js')
            const image = await generateImage({ prompt: String(args.prompt || post.title), size: args.size })
            const saved = await saveImageBytes(post, { buffer: image.buffer, ext: image.ext, slot: 'ai' })
            if (args.anchorHeading !== undefined || args.afterParagraph !== undefined) {
              const assetUrl = `/api/luozhi/asset?id=${encodeURIComponent(post.id)}&name=${encodeURIComponent(saved.name)}`
              const nextBody = insertImageAtAnchor(post.body, assetUrl, {
                anchorHeading: args.anchorHeading || '',
                afterParagraph: Number(args.afterParagraph) || 0,
                alt: '',
              })
              await updatePost(post.id, { markdown: nextBody })
            }
            return { ok: true, summary: `已生成配图 ${saved.path}`, data: { id: post.id, ...saved } }
          }
          if (op === 'insert') {
            const { insertImageAtAnchor } = await import('./lib/images.js')
            const name = String(args.prompt || '').trim()
            if (!name) throw new Error('images op=insert 需要通过 prompt 传入已保存的图片文件名')
            const assetUrl = `/api/luozhi/asset?id=${encodeURIComponent(post.id)}&name=${encodeURIComponent(name)}`
            const afterParagraph = Number(args.afterParagraph) || 0
            const nextBody = insertImageAtAnchor(post.body, assetUrl, {
              anchorHeading: args.anchorHeading || '',
              afterParagraph,
              alt: '',
            })
            const updated = await updatePost(post.id, { markdown: nextBody })
            const where = afterParagraph > 0 ? `第 ${afterParagraph} 段之后` : args.anchorHeading || '文末'
            return { ok: true, summary: `已将配图 ${name} 插入文章（${where}）。`, data: { id: updated.id, chars: updated.chars } }
          }
          throw new Error(`unknown images op ${JSON.stringify(op)}; expected plan, cover, generate or insert`)
        }

        case 'cards': {
          const post = await readPost(args.id)
          const { savePostCardsSvg } = await import('./lib/cards.js')
          const saved = await savePostCardsSvg(post, { theme: args.theme || 'paper' })
          return {
            ok: true,
            summary: `已生成 ${saved.total} 张 3:4 图文卡片（主题：${saved.theme}），保存在文章附件目录。`,
            data: { id: post.id, ...saved },
          }
        }

        case 'ideas': {
          const { clipWebPage, createIdea, listIdeas, promoteIdeaToPost, trashIdea, updateIdea } = await import('./lib/ideas.js')
          const op = String(args.op || 'list')
          if (op === 'list') {
            const ideas = await listIdeas({ stage: args.stage })
            return {
              ok: true,
              summary: ideas.length === 0
                ? '灵感库为空，可用 op=create 或 op=clip 收集第一条灵感。'
                : `共 ${ideas.length} 条灵感：\n` + ideas.map((i) => `- ${i.id} [${i.stage}] ${i.title}`).join('\n'),
              data: { ideas },
            }
          }
          if (op === 'create') {
            const idea = await createIdea({ title: args.title, text: args.text || args.markdown, sourceUrl: args.url, tags: args.tags, stage: args.stage })
            return { ok: true, summary: `已收集灵感 ${idea.id} · ${idea.title}`, data: { idea } }
          }
          if (op === 'clip') {
            const clipped = await clipWebPage(args.url)
            const idea = await createIdea({
              title: clipped.title,
              text: args.text || clipped.description,
              sourceUrl: clipped.url,
              excerpt: clipped.content,
              tags: args.tags || ['网页剪藏'],
            })
            return { ok: true, summary: `已剪藏网页并存入灵感库：${idea.id} · ${idea.title}`, data: { idea, clipped } }
          }
          if (op === 'update') {
            const idea = await updateIdea(args.id, { title: args.title, text: args.text, tags: args.tags, stage: args.stage })
            return { ok: true, summary: `已更新灵感 ${idea.id}（${idea.stage}）`, data: { idea } }
          }
          if (op === 'trash') {
            const moved = await trashIdea(args.id)
            return { ok: true, summary: `已将灵感 ${moved.id} 移入回收备份`, data: moved }
          }
          if (op === 'promote') {
            const promoted = await promoteIdeaToPost(args.id)
            return {
              ok: true,
              summary: `已将灵感 ${promoted.ideaId} 立项为文章草稿 ${promoted.post.id} · ${promoted.post.title}`,
              data: { ideaId: promoted.ideaId, postId: promoted.post.id, path: promoted.post.paths.markdown },
            }
          }
          throw new Error(`unknown ideas op ${JSON.stringify(op)}`)
        }

        case 'viral': {
          const { analyzeViralArticle, createPostFromTeardown, listTeardowns, trashTeardown } = await import('./lib/viral.js')
          const op = String(args.op || 'list')
          if (op === 'list') {
            const teardowns = await listTeardowns()
            return {
              ok: true,
              summary: teardowns.length === 0
                ? '暂无爆款拆解档案，可用 op=analyze 传入文章正文或链接。'
                : `共 ${teardowns.length} 份爆款拆解：\n` + teardowns.map((t) => `- ${t.id} · ${t.title}（${t.hook?.kind || ''}）`).join('\n'),
              data: { teardowns },
            }
          }
          if (op === 'analyze') {
            const teardown = await analyzeViralArticle({ url: args.url, title: args.title, text: args.text || args.markdown })
            return {
              ok: true,
              summary: `爆款拆解完成：${teardown.id} · 《${teardown.title}》\n- 钩子：${teardown.hook.kind}（${teardown.hook.analysis}）\n- 提炼标题公式：${teardown.titleFormulas.join(' / ')}`,
              data: { teardown },
            }
          }
          if (op === 'create-post') {
            const built = await createPostFromTeardown(args.id, { customTitle: args.title })
            return {
              ok: true,
              summary: `已按爆款骨架新建文章草稿 ${built.post.id} · ${built.post.title}`,
              data: { teardownId: built.teardownId, postId: built.post.id, path: built.post.paths.markdown },
            }
          }
          if (op === 'trash') {
            const res = await trashTeardown(args.id)
            return { ok: true, summary: `已归档爆款拆解 ${res.id}`, data: res }
          }
          throw new Error(`unknown viral op ${JSON.stringify(op)}`)
        }

        case 'assistant': {
          const { checkCompliance } = await import('./lib/compliance.js')
          const { expandOutline, generateTitles, polishMarkdown } = await import('./lib/ai-assistant.js')
          const op = String(args.op || 'compliance')
          const post = args.id ? await readPost(args.id) : null
          const title = args.title ?? post?.title ?? ''
          const body = args.markdown ?? args.text ?? post?.body ?? ''
          if (op === 'compliance') {
            const report = checkCompliance({ title, body })
            return {
              ok: report.clean,
              summary: `内容合规与完读率评分：${report.score}/100（预计阅读 ${report.stats.readingMinutes} 分钟，高危词 ${report.stats.highRiskCount} 处，AI套话 ${report.stats.aiFlavorCount} 处）`,
              data: report,
            }
          }
          if (op === 'titles') {
            const res = await generateTitles({ title, body })
            return {
              ok: true,
              summary: `已生成 ${res.candidates.length} 个备选标题：\n` + res.candidates.map((c) => `- [${c.angle}] ${c.title}（${c.chars}字 · ${c.fit}）`).join('\n'),
              data: res,
            }
          }
          if (op === 'polish') {
            const res = await polishMarkdown({ markdown: body, instruction: args.prompt })
            if (post && args.live === true) {
              await updatePost(post.id, { markdown: res.markdown })
            }
            return { ok: true, summary: res.summary, data: res }
          }
          if (op === 'outline') {
            const res = await expandOutline({ topic: args.prompt || title || body, platform: args.platform })
            return { ok: true, summary: `已生成大纲骨架（模式：${res.mode}）：\n\n${res.outline}`, data: res }
          }
          throw new Error(`unknown assistant op ${JSON.stringify(op)}`)
        }

        case 'metrics': {
          const post = await readPost(args.id)
          const { readPostMeta, recordPostMetric, savePlatformOverride } = await import('./lib/metrics.js')
          const op = String(args.op || 'read')
          if (op === 'read') {
            const meta = await readPostMeta(post.id)
            return { ok: true, summary: `已读取 ${post.id} 的平台覆盖(${Object.keys(meta.overrides).length})与复盘记录(${meta.metrics.length})。`, data: meta }
          }
          if (op === 'override') {
            const meta = await savePlatformOverride(post.id, args.platform || 'xiaohongshu', {
              title: args.title,
              body: args.markdown ?? args.text,
              digest: args.summary,
            })
            return { ok: true, summary: `已保存 ${args.platform || 'xiaohongshu'} 的定制发布文案覆盖。`, data: meta }
          }
          if (op === 'record') {
            const meta = await recordPostMetric(post.id, {
              platform: args.platform || 'wechat',
              url: args.url,
              views: args.views,
              likes: args.likes,
              saves: args.saves,
              comments: args.comments,
              note: args.summary || args.text,
            })
            return { ok: true, summary: `已记录 ${args.platform || 'wechat'} 的发布复盘数据。`, data: meta }
          }
          throw new Error(`unknown metrics op ${JSON.stringify(op)}`)
        }

        case 'agents': {
          const { dispatchTask, listTasks, readTask, recordTask, removeTask, taskPrompt, AGENT_ROLES } = await import('./lib/agents.js')
          const op = String(args.op || 'list')
          if (op === 'list') {
            const tasks = await listTasks({ includeDone: args.all === true })
            return { ok: true, summary: `台账共 ${tasks.length} 个未完成任务。`, data: { tasks, roles: AGENT_ROLES } }
          }
          if (op === 'dispatch') {
            const task = await dispatchTask({ goal: args.prompt || args.goal, role: args.role, stages: args.stages })
            return { ok: true, summary: `已创建任务 ${task.id}（${task.role}）：${task.goal}`, data: { task, prompt: taskPrompt(task) } }
          }
          if (op === 'read') {
            const task = await readTask(args.id)
            return { ok: true, summary: `任务 ${task.id} 状态 ${task.status}，阶段 ${task.stages.filter((s) => s.state === 'done').length}/${task.stages.length}。`, data: { task, prompt: taskPrompt(task) } }
          }
          if (op === 'record') {
            const task = await recordTask(args.id, {
              status: args.status, stageIndex: args.stageIndex, stageState: args.stageState,
              log: args.prompt || args.log || args.summary,
            })
            return { ok: true, summary: `已更新任务 ${task.id}：${task.status}`, data: task }
          }
          if (op === 'remove') {
            return { ok: true, summary: `已移除任务 ${args.id}。`, data: await removeTask(args.id) }
          }
          throw new Error(`unknown agents op ${JSON.stringify(op)}`)
        }

        default:
          throw new Error(`unknown action ${JSON.stringify(args.action)}`)      }
    },
  }
}

/**
 * Register the Luo Zhi tool and, when the deployment serves a browser, the
 * HTTP routes the sidebar panel reads through and uses for recoverable trash moves.
 * @param {object} ctx - plugin context carrying the tool registry.
 */
export function apply(ctx, config = {}) {
  // 配置文件优先；patch 里的 postsRoot 只在文件未设置时兜底。
  try { applyConfig() } catch { /* 配置读不出来时退回默认目录。 */ }
  const patchPostsRoot = typeof config?.postsRoot === 'string' ? config.postsRoot.trim() : ''
  if (patchPostsRoot !== '' && !readConfig().postsRoot) {
    configureStore({ postsRoot: patchPostsRoot })
    configureSettings({ postsRoot: patchPostsRoot })
    setRuntimePostsRoot(patchPostsRoot)
  }
  ctx.effect(() => {
    const unregister = ctx.tools.register(definition())
    const release = bindModelKeys(ctx)
    return () => { release(); return unregister?.() }
  }, 'luozhi: tool')
  registerApi(ctx)
}

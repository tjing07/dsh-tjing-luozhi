/**
 * 爆款文章解析与结构骨架沉淀引擎（lib/viral.js）。
 *
 * 支持直接粘贴爆款全文，或输入文章 URL 自动抓取正文后拆解：
 * 1. 开头钩子（Hook）识别：反常识冲突 / 痛点提问 / 数字冲击 / 故事场景 / 结果前置
 * 2. 章节结构与情绪节奏还原
 * 3. 金句高光提取
 * 4. 可直接套用的填空式标题公式（Title Formulas）
 * 5. 一键生成「仿写骨架 Markdown」立项新文章
 *
 * 拆解结果持久化在 `<libraryRoot>/teardowns.json`（原子写入，支持可恢复归档）。
 */

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { createPost, libraryRoot } from './store.js'
import { countChars, inlineText, parseBlocks, truncateChars } from './markdown.js'
import { clipWebPage } from './ideas.js'
import { buildVoiceSystemPrompt, chatComplete, extractJsonBlock, isLlmConfigured } from './ai-assistant.js'

export function teardownsPath() {
  return join(libraryRoot(), 'teardowns.json')
}

async function readStore() {
  try {
    const raw = await readFile(teardownsPath(), 'utf8')
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed?.teardowns) ? parsed.teardowns : []
  } catch {
    return []
  }
}

async function writeStore(teardowns) {
  const path = teardownsPath()
  await mkdir(dirname(path), { recursive: true })
  const temp = `${path}.${process.pid}-${randomUUID().slice(0, 8)}.tmp`
  await writeFile(temp, `${JSON.stringify({ version: 1, teardowns }, null, 2)}\n`, 'utf8')
  try {
    await rename(temp, path)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

/** 识别开篇前两段使用的钩子手法。 */
function detectHookType(title, opening) {
  const sample = `${title} ${opening}`
  if (/[?？]|为什么|凭什么|怎么才能|你是不是也/.test(sample)) {
    return {
      kind: '痛点提问型钩子',
      analysis: '开篇直接抛出读者高频遭遇的困惑或反问，瞬间建立“这说的就是我”的代入感。',
    }
  }
  if (/别再|不要再|骗局|真相|恰恰相反|其实大错特错|反直觉/.test(sample)) {
    return {
      kind: '反常识冲突型钩子',
      analysis: '挑战大众习以为常的做法，制造认知反差，迫使读者往下看你的解释。',
    }
  }
  if (/\d+\s*(个|条|天|年|万|%|倍|篇|小时)/.test(sample)) {
    return {
      kind: '具象数字承诺型钩子',
      analysis: '用具体数字量化成本或收益，降低阅读预期不确定性，点击转化极稳。',
    }
  }
  if (/我曾|那天|凌晨|三年前|朋友问我|去年/.test(sample)) {
    return {
      kind: '故事场景切入型钩子',
      analysis: '用具体时间、人物或真实经历开场，绕开说教防御心理，自然带出主题。',
    }
  }
  return {
    kind: '观点直给型钩子',
    analysis: '开宗明义亮出核心结论，节奏干脆利落，适合干货认知类受众。',
  }
}

/** 从原文提取高密度金句（引用块、加粗短句、转折对比句）。 */
function extractGoldenQuotes(blocks) {
  const quotes = []
  for (const block of blocks) {
    if (block.type === 'quote') {
      const q = inlineText(block.text).trim()
      if (q.length >= 6 && q.length <= 120) quotes.push(q)
    }
    if (block.type === 'paragraph') {
      const boldMatches = String(block.text || '').match(/\*\*([^*]{6,80})\*\*/g) || []
      for (const raw of boldMatches) quotes.push(raw.slice(2, -2).trim())
      const sentences = inlineText(block.text).split(/(?<=[。！？])/).map((s) => s.trim())
      for (const s of sentences) {
        if (s.length >= 10 && s.length <= 65 && /不是.*而是|与其.*不如|真正.*从来|越是.*越/.test(s)) {
          quotes.push(s)
        }
      }
    }
  }
  return [...new Set(quotes)].slice(0, 5)
}

/** 根据爆款标题推导可复用的填空式标题公式。 */
function deriveTitleFormulas(title) {
  const clean = inlineText(title).trim() || '爆款文章'
  const formulas = []
  if (/为什么/.test(clean)) {
    formulas.push('为什么你明明很努力做 [目标领域]，却依然 [典型痛点结果]？')
  }
  if (/\d+/.test(clean)) {
    formulas.push('死磕 [时间/数量] 后，我总结出这 [N] 条反直觉的 [领域] 铁律')
  }
  formulas.push(
    '别再盲目 [常见低效动作] 了：真正厉害的人都在用 [核心方法论]',
    '[人群/场景] 必看：从 0 到 1 跑通 [具体成果] 的极简指南',
    '研究了 50 个案例才发现：[领域核心痛点]，本质上只差这一步',
  )
  return [...new Set(formulas)].slice(0, 4)
}

/** 本地确定性拆解算法。 */
function heuristicAnalyze({ title, text, sourceUrl }) {
  const blocks = parseBlocks(text)
  const paragraphs = blocks.filter((b) => b.type === 'paragraph')
  const headings = blocks.filter((b) => b.type === 'heading').map((h) => inlineText(h.text).trim()).filter(Boolean)
  const resolvedTitle = String(title || '').trim()
    || headings[0]
    || (paragraphs[0] ? truncateChars(inlineText(paragraphs[0].text), 28) : '未命名爆款拆解')

  const opening = paragraphs.slice(0, 2).map((p) => inlineText(p.text)).join(' ')
  const hook = detectHookType(resolvedTitle, opening)
  const goldenQuotes = extractGoldenQuotes(blocks)
  const titleFormulas = deriveTitleFormulas(resolvedTitle)

  const totalChars = countChars(inlineText(text))
  const avgParaChars = paragraphs.length > 0
    ? Math.round(paragraphs.reduce((sum, p) => sum + countChars(inlineText(p.text)), 0) / paragraphs.length)
    : totalChars

  const sections = headings.length >= 2
    ? headings.slice(0, 6).map((h, idx) => ({
        step: `第 ${idx + 1} 幕`,
        heading: h,
        role: idx === 0 ? '痛点引入与破题' : idx === headings.length - 1 ? '价值升华与行动号召' : '核心论据/方法拆解',
      }))
    : [
        { step: '起（前 15%）', heading: '情绪钩子与反差开场', role: '用具体场景或反常识结论留住读者前 3 秒注意力' },
        { step: '承（中段 35%）', heading: '拆解核心症结与共鸣', role: '剖析表面现象背后的真实原因，拉满认同感' },
        { step: '转（后段 35%）', heading: '给出可落地的颗粒度方案', role: '分点列出步骤、对比表格或实操清单，提高收藏率' },
        { step: '合（收尾 15%）', heading: '金句点题与评论区互动', role: '浓缩成一句可截图传播的金句，引发转发与留言' },
      ]

  const templateLines = [
    `> 仿写参考拆解自：《${resolvedTitle}》${sourceUrl ? `（${sourceUrl}）` : ''}`,
    `> 推荐切入钩子：【${hook.kind}】—— 先用 2～3 句话描绘具体反差场景。`,
    '',
    ...sections.flatMap((sec, i) => [
      `## ${i + 1}. 【${sec.role}】替换成你的小节标题`,
      '',
      `在这里围绕「${sec.heading}」的节奏，填入你自己的真实案例、数据或步骤…`,
      '',
    ]),
    '> 【收尾金句位】：写一句不是……而是……的对比短句，方便读者划线收藏。',
  ]

  return {
    mode: 'local',
    title: resolvedTitle,
    sourceUrl: sourceUrl || '',
    pacing: {
      totalChars,
      paragraphCount: paragraphs.length,
      avgParaChars,
      rhythmLabel: avgParaChars <= 70 ? '短句快节奏（极适合手机竖屏扫读）' : avgParaChars <= 130 ? '中段叙事节奏（适合深度公众号长文）' : '长段密集论述（建议仿写时增加空行呼吸感）',
    },
    hook: {
      ...hook,
      excerpt: truncateChars(opening || resolvedTitle, 110),
    },
    structure: sections,
    goldenQuotes: goldenQuotes.length > 0 ? goldenQuotes : [truncateChars(opening || resolvedTitle, 60)],
    titleFormulas,
    templateMarkdown: templateLines.join('\n'),
  }
}

/**
 * 执行爆款文章拆解并默认存入拆解库。
 * @param {{ url?: string, title?: string, text?: string, save?: boolean }} input
 */
export async function analyzeViralArticle({ url = '', title = '', text = '', save = true } = {}, { fetchImpl = fetch } = {}) {
  let rawText = String(text ?? '').trim()
  let rawTitle = String(title ?? '').trim()
  let cleanUrl = String(url ?? '').trim()

  if (cleanUrl && !rawText) {
    const clipped = await clipWebPage(cleanUrl, { fetchImpl })
    cleanUrl = clipped.url
    if (!rawTitle) rawTitle = clipped.title
    rawText = clipped.content || clipped.description
  }

  if (!rawText || countChars(rawText) < 20) {
    throw new Error('需要至少 20 字的文章正文或可抓取的公开文章链接才能进行爆款拆解')
  }

  let report = heuristicAnalyze({ title: rawTitle, text: rawText, sourceUrl: cleanUrl })

  if (isLlmConfigured()) {
    try {
      const llmRaw = await chatComplete({
        system: buildVoiceSystemPrompt(),
        user: [
          '请对下面这篇爆款内容进行深度结构化拆解，必须严格返回 JSON 对象，字段如下：',
          '{',
          '  "title": "文章标题",',
          '  "hook": { "kind": "钩子类型名称", "analysis": "为什么开头抓人（50字内）", "excerpt": "原文钩子摘录" },',
          '  "structure": [{ "step": "阶段", "heading": "段落核心", "role": "在全文起到的情绪/转化作用" }],',
          '  "goldenQuotes": ["金句1", "金句2"],',
          '  "titleFormulas": ["填空式可复用标题公式1", "公式2", "公式3"],',
          '  "templateMarkdown": "脱胎于该爆款结构的全新可填空写作骨架 Markdown（含二级标题与写作提示）"',
          '}',
          `标题：${rawTitle || report.title}`,
          `正文：\n${rawText.slice(0, 5000)}`,
        ].join('\n'),
        temperature: 0.5,
      }, { fetchImpl })
      const parsed = extractJsonBlock(llmRaw)
      if (parsed && typeof parsed === 'object' && parsed.hook && Array.isArray(parsed.structure)) {
        report = {
          ...report,
          mode: 'llm',
          title: String(parsed.title || report.title),
          hook: {
            kind: String(parsed.hook.kind || report.hook.kind),
            analysis: String(parsed.hook.analysis || report.hook.analysis),
            excerpt: String(parsed.hook.excerpt || report.hook.excerpt),
          },
          structure: parsed.structure.slice(0, 8).map((s, idx) => ({
            step: String(s.step || `第 ${idx + 1} 节`),
            heading: String(s.heading || ''),
            role: String(s.role || ''),
          })),
          goldenQuotes: Array.isArray(parsed.goldenQuotes) && parsed.goldenQuotes.length > 0
            ? parsed.goldenQuotes.map(String).slice(0, 6)
            : report.goldenQuotes,
          titleFormulas: Array.isArray(parsed.titleFormulas) && parsed.titleFormulas.length > 0
            ? parsed.titleFormulas.map(String).slice(0, 5)
            : report.titleFormulas,
          templateMarkdown: String(parsed.templateMarkdown || report.templateMarkdown),
        }
      }
    } catch {
      // LLM 超时或格式异常时保留本地确定性拆解报告
    }
  }

  const record = {
    id: `viral-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
    created: new Date().toISOString(),
    status: 'active',
    ...report,
  }

  if (save) {
    const list = await readStore()
    list.push(record)
    await writeStore(list)
  }

  return record
}

/** 列出历史保存的爆款拆解档案。 */
export async function listTeardowns() {
  const list = await readStore()
  return list
    .filter((item) => item && item.status !== 'trashed')
    .sort((a, b) => String(b.created).localeCompare(String(a.created)))
}

/** 将某条拆解档案移入可恢复回收状态。 */
export async function trashTeardown(id) {
  const targetId = String(id ?? '').trim()
  const list = await readStore()
  const index = list.findIndex((item) => item.id === targetId && item.status !== 'trashed')
  if (index === -1) throw new Error(`未找到拆解档案 ${targetId}`)
  list[index] = { ...list[index], status: 'trashed', trashedAt: new Date().toISOString() }
  await writeStore(list)
  return { id: targetId, trashed: true }
}

/** 用某条爆款拆解的骨架模板一键创建新文章草稿。 */
export async function createPostFromTeardown(id, { customTitle = '' } = {}) {
  const list = await readStore()
  const item = list.find((row) => row.id === String(id ?? '').trim() && row.status !== 'trashed')
  if (!item) throw new Error(`未找到拆解档案 ${id}`)
  const postTitle = String(customTitle || '').trim() || `仿写草稿 · ${truncateChars(item.title, 20)}`
  const post = await createPost({
    title: postTitle,
    markdown: `${item.templateMarkdown}\n`,
    tags: ['爆款仿写'],
    summary: `借鉴《${item.title}》的「${item.hook?.kind || '结构骨架'}」创作`,
  })
  return { teardownId: item.id, post }
}

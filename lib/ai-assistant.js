/**
 * AI 文本大模型调用与自媒体创作助手（lib/ai-assistant.js）。
 *
 * 设计原则：
 * 1. 当用户在设置中配置了 OpenAI/DeepSeek 兼容的 `llm` 接口时，走真实大模型语义生成，
 *    自动注入用户的个人文风档案（`voice.persona`、`voice.styleRules`、`voice.bannedWords`）。
 * 2. 当用户尚未配置 `llm`（`provider === 'none'`）时，自动启用精心设计的本地启发式创作引擎，
 *    确保「标题工坊」「去 AI 味润色」「大纲扩写」开箱可用、确定可测，绝不报错卡死。
 */

import { isLoopbackEndpoint, readConfig } from './config.js'
import { resolveModelKey } from './model-keys.js'
import { geminiParts, modelRequest, providerError } from './model-request.js'
import { countChars, inlineText, parseBlocks, truncateChars } from './markdown.js'
import { AI_CLICHE_WORDS } from './compliance.js'

const LLM_TIMEOUT_MS = 45000

/** 检查当前是否已配置可用的外部文本大模型（本机接口不要求密钥）。 */
export function isLlmConfigured(config = readConfig()) {
  const llm = config?.llm || {}
  const endpoint = String(llm.endpoint || '').trim()
  return llm.provider !== 'none'
    && endpoint !== ''
    && String(llm.model || '').trim() !== ''
    && (!!llm.credentialId || String(llm.apiKey || '').trim() !== '' || isLoopbackEndpoint(endpoint))
}

/** 构造个人文风系统提示词片段。 */
export function buildVoiceSystemPrompt(voice = readConfig().voice) {
  const lines = ['你是一位资深的中文自媒体主编与内容策略专家，擅长写出真实、克制、有呼吸感、高完读率的中文内容。']
  if (voice?.persona) lines.push(`作者人设与定位：${voice.persona}`)
  if (voice?.styleRules) lines.push(`文风与句式偏好：${voice.styleRules}`)
  if (voice?.bannedWords) lines.push(`严格禁止出现以下词汇：${voice.bannedWords}`)
  lines.push('避免空洞套话（如“总而言之”“赋能”“抓手”“双刃剑”），多用具体细节、真实场景和短句节奏。')
  return lines.join('\n')
}

/** 只调用选中的文本接口，不把直连请求回退到网关。 */
export async function chatComplete({ system = '', user = '', temperature = 0.7 } = {}, { fetchImpl = fetch, timeoutMs = LLM_TIMEOUT_MS } = {}) {
  const config = readConfig()
  if (!isLlmConfigured(config)) {
    throw new Error('尚未配置 AI 文本模型接口，请在「设置 → LLM 配置」中设置文本模型。')
  }
  const { endpoint, model, route, protocol } = config.llm
  const apiKey=await resolveModelKey('llm',config.llm)
  if (route==='direct' && protocol==='gemini') {
    const parts=await geminiParts(config.llm,apiKey,{system,text:user,generationConfig:{temperature}},fetchImpl,timeoutMs)
    const text=parts.map(part=>typeof part.text==='string'?part.text:'').join('').trim()
    if (!text) throw new Error('Gemini 未返回文本内容。')
    return text
  }
  const messages = []
  if (system) messages.push({ role: 'system', content: system })
  messages.push({ role: 'user', content: user })

  const headers = { 'content-type': 'application/json' }
  if (apiKey.trim() !== '') headers.authorization = `Bearer ${apiKey.trim()}`

  const response = await modelRequest(fetchImpl,`${endpoint.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: model.trim(), messages, temperature }),
    signal: AbortSignal.timeout(timeoutMs),
  })

  if (!response.ok) throw providerError(response.status)
  const payload = await response.json().catch(() => null)
  const content = payload?.choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('AI 模型接口未返回有效文本内容')
  }
  return content.trim()
}

/** 从大模型返回文本中安全提取 JSON 对象或数组。 */
export function extractJsonBlock(text) {
  const raw = String(text ?? '').trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw)
  const candidate = fenced ? fenced[1].trim() : raw
  const objStart = candidate.indexOf('{')
  const arrStart = candidate.indexOf('[')
  let slice = candidate
  if (objStart !== -1 && (arrStart === -1 || objStart < arrStart)) {
    slice = candidate.slice(objStart, candidate.lastIndexOf('}') + 1)
  } else if (arrStart !== -1) {
    slice = candidate.slice(arrStart, candidate.lastIndexOf(']') + 1)
  }
  return JSON.parse(slice)
}

/** 本地启发式提取核心主题词与首句钩子。 */
function extractTopicEssence(title, body) {
  const cleanTitle = inlineText(title).trim()
  const blocks = parseBlocks(body)
  const headings = blocks.filter((b) => b.type === 'heading').map((b) => inlineText(b.text).trim()).filter(Boolean)
  const firstPara = blocks.find((b) => b.type === 'paragraph')
  const lead = firstPara ? inlineText(firstPara.text).split(/[。！？\n]/)[0].trim() : ''
  const topic = cleanTitle || headings[0] || truncateChars(lead, 14) || '高效创作实践'
  return { topic, headings, lead }
}

/**
 * 标题工坊：一次生成 6 个不同自媒体切入角度的备选标题，附平台字数合规标记。
 */
export async function generateTitles({ title = '', body = '' } = {}, { fetchImpl = fetch } = {}) {
  const { topic, headings, lead } = extractTopicEssence(title, body)

  if (isLlmConfigured()) {
    try {
      const raw = await chatComplete({
        system: buildVoiceSystemPrompt(),
        user: [
          '请根据以下文章草稿，生成 6 个不同切入角度的高点击率中文自媒体标题。',
          `原拟标题：${title || '（未命名）'}`,
          `正文摘要：${String(body || '').slice(0, 1800)}`,
          '必须严格返回 JSON 数组，每项格式为：{"angle":"切入角度名","title":"标题内容","fit":"适合平台（如公众号/小红书）","reason":"亮点一句话说明"}。',
          '其中至少包含 2 个不超过 18 字的小红书短标题。不要输出除 JSON 以外的任何解释。',
        ].join('\n'),
        temperature: 0.8,
      }, { fetchImpl })
      const parsed = extractJsonBlock(raw)
      if (Array.isArray(parsed) && parsed.length > 0) {
        return {
          mode: 'llm',
          candidates: parsed.slice(0, 8).map((item) => {
            const candidateTitle = String(item.title || '').trim()
            const chars = countChars(candidateTitle)
            return {
              angle: String(item.angle || '推荐角度'),
              title: candidateTitle,
              chars,
              xhsReady: chars > 0 && chars <= 20,
              fit: String(item.fit || (chars <= 20 ? '全平台通用' : '公众号/头条')),
              reason: String(item.reason || ''),
            }
          }).filter((item) => item.title),
        }
      }
    } catch {
      // LLM 异常时平滑降级到本地启发式引擎
    }
  }

  const core = truncateChars(topic.replace(/^[#*\s]+/, ''), 12)
  const sub = headings[0] ? truncateChars(headings[0], 10) : '真正有效的方法'
  const templates = [
    { angle: '反常识冲突', title: `别再盲目死磕了：关于「${core}」的真相`, fit: '公众号 / 头条', reason: '打破惯性认知，激发好奇点击' },
    { angle: '小红书短标题', title: truncateChars(`${core}｜亲测有用的3个改变`, 19), fit: '小红书 / 抖音', reason: '20字内痛点直给，适合竖屏首图搭配' },
    { angle: '痛点共鸣', title: `为什么研究了那么多${core}，依然做不好？`, fit: '公众号 / 知乎', reason: '精准戳中读者“收藏从未行动”的焦虑' },
    { angle: '极简干货卡', title: truncateChars(`把「${core}」做透：${sub}`, 19), fit: '全平台通用', reason: '结构清晰，明确交付阅读获得感' },
    { angle: '个人叙事', title: `实践 100 天后，我重新理解了${core}`, fit: '公众号 / 博客', reason: '真实第一人称视角，信任感与完读率高' },
    { angle: '金句提炼', title: lead ? truncateChars(lead, 24) : `${core}：少即是多，慢即是快`, fit: '公众号 / X', reason: '直接用正文最有力量的一句话做钩子' },
  ]

  return {
    mode: 'local',
    candidates: templates.map((item) => {
      const chars = countChars(item.title)
      return { ...item, chars, xhsReady: chars <= 20 }
    }),
  }
}

/** 本地确定性去 AI 味与排版呼吸感优化。 */
function localPolishMarkdown(markdown) {
  let out = String(markdown ?? '').replace(/\r\n?/g, '\n')
  const replacements = [
    [/总而言之[，,]\s*/g, '说到底，'],
    [/综上所述[，,]\s*/g, '回头看，'],
    [/值得注意的是[，,]\s*/g, '有个细节很关键：'],
    [/需要指出的是[，,]\s*/g, ''],
    [/毋庸置疑[，,]\s*/g, ''],
    [/在这个快节奏的时代[，,]\s*/g, '平时忙起来的时候，'],
    [/随着科技的飞速发展[，,]\s*/g, '这两年工具变化很快，'],
    [/赋能/g, '帮上忙'],
    [/抓手/g, '切入点'],
    [/闭环/g, '跑通'],
    [/底层逻辑/g, '核心原因'],
  ]
  let changedCount = 0
  for (const [pattern, target] of replacements) {
    out = out.replace(pattern, () => {
      changedCount += 1
      return target
    })
  }
  for (const word of AI_CLICHE_WORDS) {
    if (out.includes(word)) {
      out = out.replaceAll(word, '')
      changedCount += 1
    }
  }
  // 将超过 180 字的单行超长段落按句号适度拆行，改善手机阅读呼吸感
  const lines = out.split('\n')
  const breathed = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (countChars(trimmed) > 180 && !/^(#|[-*+]|\d+\.|>|\||```)/.test(trimmed)) {
      const sentences = trimmed.split(/(?<=[。！？])/)
      let chunk = ''
      const parts = []
      for (const s of sentences) {
        if (countChars(chunk + s) > 110 && chunk.trim()) {
          parts.push(chunk.trim())
          chunk = s
        } else {
          chunk += s
        }
      }
      if (chunk.trim()) parts.push(chunk.trim())
      if (parts.length > 1) changedCount += 1
      breathed.push(parts.join('\n\n'))
    } else {
      breathed.push(line)
    }
  }
  return { markdown: breathed.join('\n').replace(/\n{3,}/g, '\n\n'), changedCount }
}

/**
 * 去 AI 味润色 / 按个人文风改写正文。
 */
export async function polishMarkdown({ markdown = '', instruction = '去AI味，增强真人表达呼吸感' } = {}, { fetchImpl = fetch } = {}) {
  const source = String(markdown ?? '')
  if (!source.trim()) throw new Error('正文为空，请先写几句内容再润色')

  if (isLlmConfigured()) {
    const result = await chatComplete({
      system: buildVoiceSystemPrompt(),
      user: [
        `改写要求：${instruction}`,
        '请在不篡改核心事实与 Markdown 结构（保留原有的二级标题、列表、代码块与图片链接）的前提下，润色以下文章，直接输出润色后的 Markdown 原文，不要加代码块包裹或额外解释：',
        '',
        source,
      ].join('\n'),
      temperature: 0.6,
    }, { fetchImpl })
    return { mode: 'llm', markdown: result, summary: '已按你的个人文风档案与指令完成 AI 深度润色' }
  }

  const local = localPolishMarkdown(source)
  return {
    mode: 'local',
    markdown: local.markdown,
    summary: local.changedCount > 0
      ? `已完成本地去 AI 味与段落呼吸感优化（清理套话/拆长段 ${local.changedCount} 处）；配置 AI 写作模型后可解锁深度改写`
      : '当前文本很自然，未发现明显 AI 套话或超长压迫段落（配置 AI 模型后可按指令深度改写）',
  }
}

/**
 * 选题大纲扩写：根据一句话想法或标题生成自媒体高完读率写作骨架。
 */
export async function expandOutline({ topic = '', platform = 'wechat' } = {}, { fetchImpl = fetch } = {}) {
  const cleanTopic = String(topic ?? '').trim()
  if (!cleanTopic) throw new Error('请输入想要扩写的主题或一句话想法')

  if (isLlmConfigured()) {
    const result = await chatComplete({
      system: buildVoiceSystemPrompt(),
      user: [
        `目标平台：${platform}`,
        `核心选题：${cleanTopic}`,
        '请直接输出一份结构清晰、带写作提示占位符的 Markdown 文章大纲（含吸睛开头钩子、3个递进的 ## 二级标题小节、金句引用位与结尾互动问题），不要输出多余寒暄。',
      ].join('\n'),
      temperature: 0.7,
    }, { fetchImpl })
    return { mode: 'llm', outline: result }
  }

  const outline = [
    `> 开篇钩子：用一个具体生活/工作反差场景切入「${cleanTopic}」，3句话内点出读者最痛的误区。`,
    '',
    '## 一、为什么我们总在这件事上踩坑？',
    '',
    '- 常见误区 1：表面很努力，实际在重复低效动作',
    '- 常见误区 2：忽视了最关键的前提条件',
    '',
    `## 二、做好「${truncateChars(cleanTopic, 16)}」的三个实操步骤`,
    '',
    '1. **第一步（先跑通最小闭环）**：写下具体的做法与案例…',
    '2. **第二步（关键细节拆解）**：补充对比数据或亲身踩坑经历…',
    '3. **第三步（长期复利习惯）**：给读者今天就能立刻照做的动作…',
    '',
    '## 三、写在最后',
    '',
    '> 核心金句：先完成，再完美；真正拉开差距的从来不是收藏夹，而是行动。',
    '',
    '你平时是怎么处理这个问题的？欢迎在评论区聊聊你的做法。',
  ].join('\n')

  return { mode: 'local', outline }
}

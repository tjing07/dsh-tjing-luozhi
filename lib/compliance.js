/**
 * 自媒体内容合规体检、去 AI 味雷达与手机端完读率评估（lib/compliance.js）。
 *
 * 零外部依赖，支持叠加用户在 `settings.voice.bannedWords` 中配置的自定义词表。
 */

import { countChars, inlineText, parseBlocks } from './markdown.js'
import { readConfig } from './config.js'

/** 广告法极限词（易触发平台审核驳回或违规处罚）。 */
export const AD_LAW_WORDS = [
  '国家级', '世界级', '最高级', '全网第一', '销量第一', '行业第一', '全网最低',
  '史上最强', '史无前例', '绝无仅有', '万能', '100%有效', '百分之百有效',
  '永久有效', '根治', '包治', '零风险', '稳赚不赔', '顶级享受', '极致奢华',
]

/** 跨平台引流与限流高危词（小红书/抖音/头条等高敏检测词）。 */
export const TRAFFIC_RISK_WORDS = [
  '加微', '加V', '加v', '微信号', 'VX号', 'vx号', '私信领', '扫码进群',
  '免费领资料', '日入过万', '轻松月入', '躺赚', '暴利副业',
]

/** 典型 AI 腔调套话词（帮助作者保持真人表达质感）。 */
export const AI_CLICHE_WORDS = [
  '总而言之', '综上所述', '值得注意的是', '需要指出的是', '毋庸置疑',
  '在这个快节奏的时代', '随着科技的飞速发展', '是一把双刃剑',
  '赋能', '抓手', '闭环', '底层逻辑', '组合拳', '不仅如此，更重要的是',
]

function scanDictionary(fullText, words, category, severity, suggestion) {
  const hits = []
  for (const word of words) {
    const clean = String(word ?? '').trim()
    if (!clean) continue
    let pos = fullText.indexOf(clean)
    let count = 0
    let snippet = ''
    while (pos !== -1) {
      count += 1
      if (!snippet) {
        const start = Math.max(0, pos - 12)
        const end = Math.min(fullText.length, pos + clean.length + 12)
        snippet = (start > 0 ? '…' : '') + fullText.slice(start, end).replace(/\s+/g, ' ') + (end < fullText.length ? '…' : '')
      }
      pos = fullText.indexOf(clean, pos + clean.length)
    }
    if (count > 0) {
      hits.push({ word: clean, count, category, severity, snippet, suggestion })
    }
  }
  return hits
}

function parseCustomBannedWords(raw) {
  return String(raw ?? '')
    .split(/[,，;；\n]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

/**
 * 对文章标题与 Markdown 正文做全方位发布前体检。
 * @param {{ title?: string, body?: string, customBannedWords?: string }} input
 */
export function checkCompliance({ title = '', body = '', customBannedWords } = {}) {
  const configBanned = customBannedWords !== undefined
    ? customBannedWords
    : (readConfig().voice?.bannedWords || '')
  const customList = parseCustomBannedWords(configBanned)

  const plainTitle = inlineText(title)
  const blocks = parseBlocks(body)
  const plainBody = blocks
    .map((b) => inlineText(b.text || b.code || (b.items ? b.items.join(' ') : '')))
    .join('\n')
  const combined = `${plainTitle}\n${plainBody}`

  const findings = [
    ...scanDictionary(combined, AD_LAW_WORDS, '广告法极限词', 'high', '建议替换为客观具体的数据或真实体验描述'),
    ...scanDictionary(combined, TRAFFIC_RISK_WORDS, '引流/营销敏感词', 'high', '小红书/抖音易触发限流，建议改用评论区置顶或谐音软引导'),
    ...scanDictionary(combined, customList, '自定义禁用词', 'medium', '命中你在文风档案中设定的禁用词'),
    ...scanDictionary(combined, AI_CLICHE_WORDS, 'AI 腔调套话', 'low', '建议删去过渡套话，直接说具体事实或个人感受'),
  ]

  // 手机端阅读体验与完读率指标
  const totalChars = countChars(plainBody)
  const readingMinutes = Math.max(1, Math.ceil(totalChars / 380))
  const paragraphs = blocks.filter((b) => b.type === 'paragraph')
  const longParagraphs = paragraphs.filter((p) => countChars(inlineText(p.text)) > 150)
  const headings = blocks.filter((b) => b.type === 'heading')
  const images = blocks.filter((b) => b.type === 'image')

  const readabilityTips = []
  if (longParagraphs.length > 0) {
    readabilityTips.push(`有 ${longParagraphs.length} 个自然段超过 150 字，手机屏幕阅读容易产生文字墙压迫感，建议空行拆成 2～3 段。`)
  }
  if (totalChars >= 800 && headings.length === 0) {
    readabilityTips.push('正文超过 800 字但没有使用小标题（##），建议每 300～400 字加一个小节标题提升扫读完读率。')
  }
  if (totalChars >= 600 && images.length === 0) {
    readabilityTips.push('当前正文还没有插入配图，图文结合通常能显著提升停留时长。')
  }
  if (countChars(plainTitle) > 20) {
    readabilityTips.push(`当前标题 ${countChars(plainTitle)} 字，发小红书时需精简到 20 字以内。`)
  }

  const highRiskCount = findings.filter((f) => f.severity === 'high').length
  const aiFlavorCount = findings.filter((f) => f.category === 'AI 腔调套话').reduce((sum, f) => sum + f.count, 0)
  const score = Math.max(0, 100 - highRiskCount * 18 - (findings.length - highRiskCount) * 5 - longParagraphs.length * 4)

  return {
    score,
    clean: highRiskCount === 0,
    stats: {
      chars: totalChars,
      readingMinutes,
      paragraphs: paragraphs.length,
      longParagraphs: longParagraphs.length,
      headings: headings.length,
      images: images.length,
      highRiskCount,
      aiFlavorCount,
    },
    findings,
    readabilityTips,
  }
}

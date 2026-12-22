/**
 * 讲解稿：长文档形态的 HTML —— 左侧固定目录，右侧正文。
 *
 * 讲解稿是独立的内容类型，不是幻灯片的附属品：
 *   - 文档模型：sections[] → blocks[]，块可以是段落、清单、表格、卡片、
 *     对比栏、流程、指标、提示框、代码、小节标题。
 *   - 校验：normalizeReport 负责形状与长度，checkedReport 负责导出前的完整性。
 *   - 渲染：自包含的内联 CSS，不引用外部字体或脚本，单文件离线可打开、可打印。
 * 客户端编辑器直接复用这里的模型与渲染函数，所见即所得。
 */

import { escapeHtml, parseBlocks } from './markdown.js'

export const BLOCK_TYPES = ['sub', 'text', 'list', 'table', 'cards', 'compare', 'flow', 'metrics', 'callout', 'code']

export const LIMITS = {
  sections: 24, blocks: 40, chips: 8, chip: 24,
  title: 80, lead: 300, text: 2000, item: 400, lang: 24, code: 4000,
  cols: 8, rows: 40, cell: 400,
  cardTitle: 40, cardText: 400, stepTitle: 40, stepText: 300,
  metricValue: 24, metricText: 200, calloutTitle: 40, calloutText: 800,
}

export const PALETTES = {
  teal: { name: '青黛', en: 'Teal', accent: '#0b6e6e', deep: '#085858', soft: '#e6f4f4', heroA: 'rgba(11,110,110,.92)', heroB: 'rgba(26,55,95,.92)', glowA: '#d9f0ef', glowB: '#e8eef8' },
  ink: { name: '墨青', en: 'Ink', accent: '#2f4858', deep: '#1b2a36', soft: '#e8eef2', heroA: 'rgba(47,72,88,.94)', heroB: 'rgba(20,30,40,.94)', glowA: '#e1e9ee', glowB: '#eceff3' },
  cinnabar: { name: '朱砂', en: 'Cinnabar', accent: '#9a3412', deep: '#7c2d12', soft: '#fff1e7', heroA: 'rgba(154,52,18,.92)', heroB: 'rgba(58,32,24,.94)', glowA: '#fbe6d6', glowB: '#f3e9e4' },
}

const REPORT_CSS = `
:root{--ink:#1a2332;--ink-soft:#3d4a5c;--muted:#6b7a8d;--line:#d5dde8;--paper:#f7f9fc;--card:#fff;
--accent:#0b6e6e;--accent-deep:#085858;--accent-soft:#e6f4f4;--hero-a:rgba(11,110,110,.92);--hero-b:rgba(26,55,95,.92);
--glow-a:#d9f0ef;--glow-b:#e8eef8;
--warn:#b45309;--warn-soft:#fff7ed;--danger:#b42318;--danger-soft:#fef3f2;--ok:#067647;--ok-soft:#ecfdf3;
--shadow:0 10px 30px rgba(26,35,50,.06);--radius:14px;
--font-sans:"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC","Source Han Sans SC",sans-serif;
--font-display:"Songti SC","STSong","Noto Serif SC","Source Han Serif SC",serif;
--font-mono:"SF Mono","Cascadia Code",Consolas,"Courier New",monospace}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;color:var(--ink);font-family:var(--font-sans);line-height:1.7;background:
radial-gradient(1200px 600px at 10% -10%,var(--glow-a) 0%,transparent 55%),
radial-gradient(900px 500px at 100% 0%,var(--glow-b) 0%,transparent 50%),
linear-gradient(180deg,#eef3f8 0%,var(--paper) 28%,#f4f7fb 100%)}
a{color:var(--accent-deep);text-decoration:none}a:hover{text-decoration:underline}
.shell{max-width:1180px;margin:0 auto;padding:28px 20px 80px;display:grid;grid-template-columns:168px 1fr;gap:18px;align-items:start}
.toc{position:sticky;top:20px;background:rgba(255,255,255,.82);backdrop-filter:blur(10px);border:1px solid var(--line);
border-radius:var(--radius);padding:14px 10px;box-shadow:var(--shadow);animation:rise .6s ease both}
.toc h2{margin:0 0 12px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:700}
.toc ol{margin:0;padding:0;list-style:none;display:grid;gap:6px}
.toc a{display:block;padding:7px 8px;border-radius:8px;color:var(--ink-soft);font-size:13px;line-height:1.4;text-decoration:none;transition:background .2s ease,color .2s ease}
.toc a:hover,.toc a.active{background:var(--accent-soft);color:var(--accent-deep);text-decoration:none}
.main{min-width:0}
.hero{position:relative;overflow:hidden;border:1px solid var(--line);border-radius:20px;background:
linear-gradient(135deg,var(--hero-a),var(--hero-b)),
repeating-linear-gradient(45deg,rgba(255,255,255,.04) 0 12px,transparent 12px 24px);color:#fff;padding:42px 40px 36px;
box-shadow:var(--shadow);animation:rise .7s ease both}
.hero::after{content:"";position:absolute;right:-80px;top:-80px;width:280px;height:280px;border-radius:50%;
background:radial-gradient(circle,rgba(255,255,255,.18),transparent 70%);pointer-events:none}
.hero-brand{font-family:var(--font-display);font-size:clamp(30px,4.4vw,46px);line-height:1.15;margin:0 0 14px;letter-spacing:.02em;position:relative;z-index:1;animation:fade-up .8s ease .1s both}
.hero p{margin:0;max-width:680px;color:rgba(255,255,255,.88);font-size:15.5px;position:relative;z-index:1;animation:fade-up .8s ease .22s both}
.meta{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px;position:relative;z-index:1;animation:fade-up .8s ease .34s both}
.chip{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.14);
border:1px solid rgba(255,255,255,.22);font-size:13px;color:#fff}
section.block{margin-top:22px;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:28px 28px 24px;
box-shadow:var(--shadow);animation:rise .6s ease both}
section.block h2{margin:0 0 8px;font-size:24px;font-family:var(--font-display);color:var(--ink);letter-spacing:.01em}
section.block>.lead{margin:0 0 18px;color:var(--ink-soft);font-size:15px}
h3{margin:22px 0 10px;font-size:17px;color:var(--accent-deep)}
p{margin:0 0 12px;color:var(--ink-soft);white-space:pre-line}
ul,ol{margin:0 0 12px;padding-left:1.25em;color:var(--ink-soft)}li{margin:4px 0}
strong{color:var(--ink)}
.callout{border-left:4px solid var(--accent);background:var(--accent-soft);border-radius:0 10px 10px 0;padding:12px 14px;margin:14px 0;color:var(--ink-soft);white-space:pre-line}
.callout.warn{border-left-color:var(--warn);background:var(--warn-soft)}
.callout.danger{border-left-color:var(--danger);background:var(--danger-soft)}
.problem-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:14px}
.problem-card{border:1px solid var(--line);border-radius:12px;padding:16px;background:linear-gradient(180deg,#fff,#f8fafc);transition:transform .25s ease,box-shadow .25s ease}
.problem-card:hover{transform:translateY(-3px);box-shadow:0 12px 24px rgba(26,35,50,.08)}
.problem-card .num{width:28px;height:28px;border-radius:8px;display:grid;place-items:center;background:var(--danger-soft);color:var(--danger);font-weight:700;font-size:13px;margin-bottom:10px}
.problem-card h4{margin:0 0 6px;font-size:15px;color:var(--ink)}
.problem-card p{margin:0;font-size:13px;line-height:1.6}
.table-wrap{overflow-x:auto;margin:10px 0 6px}
table{width:100%;border-collapse:collapse;font-size:14px;overflow:hidden;border-radius:10px;border:1px solid var(--line)}
th,td{padding:10px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{background:#f0f4f8;color:var(--ink);font-weight:650;white-space:nowrap}
tr:last-child td{border-bottom:none}
tbody tr:hover td{background:#fafcff}
td.empty{color:var(--muted);font-style:italic}
.compare{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:12px}
.flow-panel{border:1px solid var(--line);border-radius:12px;padding:16px;background:#fcfdff}
.flow-panel.old{border-top:4px solid var(--danger)}
.flow-panel.new{border-top:4px solid var(--ok)}
.flow-panel h4{margin:0 0 12px;font-size:15px}
.flow-panel.old h4{color:var(--danger)}.flow-panel.new h4{color:var(--ok)}
.flow{display:flex;flex-direction:column;gap:8px}
.step{position:relative;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:#fff;font-size:13px;color:var(--ink-soft)}
.step strong{display:block;margin-bottom:2px}
.step.pain{background:var(--danger-soft);border-color:#fecdca;color:#7a271a}
.step.gain{background:var(--ok-soft);border-color:#abefc6;color:#085d3a}
.step.decision{background:var(--warn-soft);border-color:#f9dbaf;color:#93370d;border-radius:999px;text-align:center}
.arrow{align-self:center;color:var(--muted);font-size:12px;line-height:1}
.kw-strip{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin:14px 0 4px}
.kw-item{background:linear-gradient(180deg,#fff,#f4fcf7);border:1px solid #b8e3c6;border-left:4px solid var(--ok);border-radius:10px;padding:10px 12px}
.kw-item b{display:block;font-family:var(--font-display);font-size:20px;font-weight:700;letter-spacing:.06em;color:var(--accent-deep);margin-bottom:4px}
.kw-item span{display:block;font-size:12.5px;line-height:1.55;color:var(--muted)}
.codebox{font-family:var(--font-mono);font-size:12px;line-height:1.55;white-space:pre;overflow-x:auto;background:#0f1720;
color:#d7e2ef;border-radius:12px;padding:16px;margin:10px 0 4px}
.footer-note{margin-top:22px;color:var(--muted);font-size:13px;text-align:center}
@keyframes rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
@keyframes fade-up{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}
@media (max-width:960px){.shell{grid-template-columns:1fr}.toc{position:static}.problem-grid,.compare{grid-template-columns:1fr}.hero{padding:28px 22px}section.block{padding:22px 18px}}
@media print{body{background:#fff}.toc{display:none}.shell{display:block;padding:0}section.block,.hero{box-shadow:none;break-inside:avoid}
.table-wrap{overflow:visible}.hero{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`

const SECTION_NUMBER = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八']

/** 控制字符与零宽字符清掉，保留换行和制表符（段落与代码需要）。 */
function clean(value) {
  return String(value ?? '')
    .replace(/[\p{Cc}\p{Cs}\u200b\u202a-\u202e\u2066-\u2069\ufeff]/gu, (ch) => (ch === '\n' || ch === '\t' ? ch : ' '))
    .replace(/\r\n?/g, '\n')
    .trim()
}

function str(value, max, name) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new Error(`${name}必须是文本`)
  const text = clean(value)
  if ([...text].length > max) throw new Error(`${name}超过 ${max} 字`)
  return text
}

function arr(value, max, name) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new Error(`${name}必须是列表`)
  if (value.length > max) throw new Error(`${name}最多 ${max} 项`)
  return value
}

function pair(value, titleMax, textMax, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name}格式不正确`)
  return { title: str(value.title, titleMax, `${name}标题`), text: str(value.text, textMax, `${name}说明`) }
}

function side(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name}格式不正确`)
  return {
    title: str(value.title, LIMITS.cardTitle, `${name}标题`),
    items: arr(value.items, LIMITS.rows, `${name}条目`).map((item) => str(item, LIMITS.item, `${name}条目`)),
  }
}

/** 单个内容块：形状、长度与类型校验。 */
export function normalizeBlock(block) {
  if (!block || typeof block !== 'object' || Array.isArray(block)) throw new Error('内容块格式不正确')
  switch (block.type) {
    case 'sub':
      return { type: 'sub', title: str(block.title, LIMITS.title, '小节标题') }
    case 'text':
      return { type: 'text', text: str(block.text, LIMITS.text, '段落') }
    case 'list':
      return { type: 'list', ordered: block.ordered === true, items: arr(block.items, LIMITS.rows, '清单').map((item) => str(item, LIMITS.item, '清单项')) }
    case 'table': {
      const header = arr(block.header, LIMITS.cols, '表头').map((cell) => str(cell, LIMITS.cell, '表头'))
      if (!header.length) throw new Error('表格至少需要一列')
      const rows = arr(block.rows, LIMITS.rows, '表格行').map((row) => {
        const cells = arr(row, LIMITS.cols, '表格行').map((cell) => str(cell, LIMITS.cell, '单元格'))
        return Array.from({ length: header.length }, (_, index) => cells[index] ?? '')
      })
      return { type: 'table', header, rows }
    }
    case 'cards':
      return { type: 'cards', items: arr(block.items, LIMITS.rows, '卡片').map((item) => pair(item, LIMITS.cardTitle, LIMITS.cardText, '卡片')) }
    case 'compare':
      return { type: 'compare', left: side(block.left, '左侧'), right: side(block.right, '右侧') }
    case 'flow':
      return {
        type: 'flow',
        steps: arr(block.steps, LIMITS.rows, '流程步骤').map((step) => {
          const value = pair(step, LIMITS.stepTitle, LIMITS.stepText, '流程步骤')
          return { ...value, tone: ['pain', 'gain', 'decision'].includes(step?.tone) ? step.tone : 'plain' }
        }),
      }
    case 'metrics':
      return {
        type: 'metrics',
        items: arr(block.items, LIMITS.rows, '指标').map((item) => {
          const value = pair(item, LIMITS.metricValue, LIMITS.metricText, '指标')
          return { value: value.title, text: value.text }
        }),
      }
    case 'callout':
      return {
        type: 'callout',
        tone: ['warn', 'danger'].includes(block.tone) ? block.tone : 'info',
        title: str(block.title, LIMITS.calloutTitle, '提示标题'),
        text: str(block.text, LIMITS.calloutText, '提示内容'),
      }
    case 'code':
      return { type: 'code', lang: str(block.lang, LIMITS.lang, '代码语言'), code: str(block.code, LIMITS.code, '代码') }
    default:
      throw new Error(`不支持的内容块类型：${String(block.type)}`)
  }
}

/**
 * 讲解稿文档校验：形状、长度、块类型。
 * 草稿阶段允许空块（编辑器里正在输入），导出与 AI 结果再走 checkedReport。
 */
export function normalizeReport(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('讲解稿格式不正确')
  return {
    title: str(input.title, LIMITS.title, '讲解稿标题'),
    subtitle: str(input.subtitle, LIMITS.lead, '讲解稿副标题'),
    chips: arr(input.chips, LIMITS.chips, '标签').map((chip) => str(chip, LIMITS.chip, '标签')),
    sections: arr(input.sections, LIMITS.sections, '章节').map((section) => {
      if (!section || typeof section !== 'object' || Array.isArray(section)) throw new Error('章节格式不正确')
      return {
        title: str(section.title, LIMITS.title, '章节标题'),
        lead: str(section.lead, LIMITS.lead, '章节导语'),
        blocks: arr(section.blocks, LIMITS.blocks, '内容块').map(normalizeBlock),
      }
    }),
  }
}

function blockEmpty(block) {
  switch (block.type) {
    case 'sub': return !block.title
    case 'text': return !block.text
    case 'list': return block.items.every((item) => !item)
    case 'table': return !block.rows.length && block.header.every((cell) => !cell)
    case 'cards': return block.items.every((item) => !item.title && !item.text)
    case 'compare': return [block.left, block.right].every((part) => !part.title && part.items.every((item) => !item))
    case 'flow': return block.steps.every((step) => !step.title && !step.text)
    case 'metrics': return block.items.every((item) => !item.value && !item.text)
    case 'callout': return !block.text
    case 'code': return !block.code
    default: return true
  }
}

/** 导出与 AI 结果：不允许空文档、空章节、空块或占位符。 */
export function checkedReport(input) {
  const report = normalizeReport(input)
  if (!report.title) throw new Error('讲解稿还没有标题')
  if (!report.sections.length) throw new Error('讲解稿至少需要一个章节')
  const placeholder = /待(?:补充|填写|确认)|请在此填入|\b(?:TBD|TODO|XXX+)\b|占位符?/i
  report.sections.forEach((section, index) => {
    const label = `第 ${index + 1} 章`
    if (!section.title) throw new Error(`${label}缺少标题`)
    if (!section.blocks.some((block) => !blockEmpty(block))) throw new Error(`${label}还没有内容`)
    section.blocks.forEach((block) => {
      if (blockEmpty(block)) throw new Error(`${label}里有空的内容块`)
      for (const value of blockText(block)) if (placeholder.test(value)) throw new Error(`${label}里有占位符，请补全后再导出`)
    })
  })
  return report
}

/** 遍历一个块里的全部文本，供校验与统计使用。 */
export function blockText(block) {
  switch (block.type) {
    case 'sub': return [block.title]
    case 'text': return [block.text]
    case 'list': return block.items
    case 'table': return [...block.header, ...block.rows.flat()]
    case 'cards': return block.items.flatMap((item) => [item.title, item.text])
    case 'compare': return [block.left.title, ...block.left.items, block.right.title, ...block.right.items]
    case 'flow': return block.steps.flatMap((step) => [step.title, step.text])
    case 'metrics': return block.items.flatMap((item) => [item.value, item.text])
    case 'callout': return [block.title, block.text]
    case 'code': return [block.lang, block.code]
    default: return []
  }
}

export function emptyReport() {
  return { title: '', subtitle: '', chips: [], sections: [] }
}

/** 编辑器「添加内容块」用：按类型给一个空块。 */
export function blankBlock(type) {
  switch (type) {
    case 'sub': return { type, title: '' }
    case 'text': return { type, text: '' }
    case 'list': return { type, ordered: false, items: [''] }
    case 'table': return { type, header: ['列 1', '列 2'], rows: [['', '']] }
    case 'cards': return { type, items: [{ title: '', text: '' }] }
    case 'compare': return { type, left: { title: '', items: [''] }, right: { title: '', items: [''] } }
    case 'flow': return { type, steps: [{ title: '', text: '', tone: 'plain' }] }
    case 'metrics': return { type, items: [{ value: '', text: '' }] }
    case 'callout': return { type, tone: 'info', title: '', text: '' }
    case 'code': return { type, lang: '', code: '' }
    default: throw new Error(`不支持的内容块类型：${String(type)}`)
  }
}

export function reportStats(report) {
  const doc = report && typeof report === 'object' ? report : {}
  const sections = Array.isArray(doc.sections) ? doc.sections : []
  let blocks = 0
  let chars = 0
  for (const section of sections) {
    const list = Array.isArray(section?.blocks) ? section.blocks : []
    blocks += list.length
    chars += [...clean(section?.title ?? '')].length + [...clean(section?.lead ?? '')].length
    for (const block of list) for (const value of blockText(block)) chars += [...clean(value)].length
  }
  return { sections: sections.length, blocks, chars: chars + [...clean(doc.title ?? '')].length + [...clean(doc.subtitle ?? '')].length }
}

function blocksFromMarkdown(block) {
  switch (block.type) {
    case 'paragraph': return [{ type: 'text', text: clean(block.text) }]
    case 'quote': return [{ type: 'callout', tone: 'info', title: '', text: clean(block.text) }]
    case 'list': return [{ type: 'list', ordered: block.ordered === true, items: block.items.map(clean) }]
    case 'table': return [{ type: 'table', header: block.header.map(clean), rows: block.rows.map((row) => row.map(clean)) }]
    case 'code': return [{ type: 'code', lang: clean(block.lang), code: clean(block.code) }]
    case 'image': return [{ type: 'callout', tone: 'info', title: '配图', text: clean(block.alt) || '原文配图未随讲解稿导出' }]
    default: return []
  }
}

/**
 * 原文直出：把一篇文章的 Markdown 完整转成讲解稿，不做删减。
 * 章节按一、二级标题切分；三级及以下标题成为小节块。
 * @param {{title?:string, body?:string}} post
 */
export function reportFromMarkdown(post = {}) {
  const blocks = parseBlocks(String(post.body ?? ''))
  const sections = []
  let current = null
  let hasHeading = false
  let subtitle = ''
  const open = (title) => { current = { title, lead: '', blocks: [] }; sections.push(current) }
  for (const block of blocks) {
    if (block.type === 'heading') {
      if (block.level <= 2) { hasHeading = true; open(clean(block.text)); continue }
      if (!current) open(hasHeading ? '概述' : '正文')
      current.blocks.push({ type: 'sub', title: clean(block.text) })
      continue
    }
    const mapped = blocksFromMarkdown(block)
    if (!mapped.length) continue
    if (!current) {
      // 标题之前的内容：短的做文档副标题，其余归入「概述」。
      if (!subtitle && mapped[0].type === 'text' && [...mapped[0].text].length <= LIMITS.lead) { subtitle = mapped[0].text; mapped.shift() }
      if (!mapped.length) continue
      open(hasHeading ? '概述' : '正文')
    }
    current.blocks.push(...mapped)
  }
  // 章节开头的一句短段落提升为导语——前提是这一章还有别的正文块。
  // 如果整节只有这一段，它就是唯一的内容，不能把章节掏空。
  for (const section of sections) {
    if (section.lead || section.blocks.length < 2) continue
    const first = section.blocks[0]
    if (first.type === 'text' && [...first.text].length <= LIMITS.lead) {
      section.lead = first.text
      section.blocks.shift()
    }
  }
  const title = clean(post.title) || sections[0]?.title || '讲解稿'
  // 整篇只有一句导语时不能没有章节：把它放回「正文」一章。
  if (!sections.length) {
    sections.push({ title: '正文', lead: '', blocks: subtitle ? [{ type: 'text', text: subtitle }] : [] })
    subtitle = ''
  }
  return normalizeReport({
    title,
    subtitle,
    chips: ['原文直出', sections.length ? `${sections.length} 个章节` : '', '落纸 · 讲解稿'].filter(Boolean),
    sections,
  })
}

function slideToBlocks(slide) {
  const blocks = []
  const items = Array.isArray(slide?.items) ? slide.items : []
  if (slide?.kind === 'compare' && items.length === 2) {
    blocks.push({ type: 'compare', left: { title: clean(items[0].label), items: [clean(items[0].detail)] }, right: { title: clean(items[1].label), items: [clean(items[1].detail)] } })
  } else if (slide?.kind === 'process' && items.length) {
    blocks.push({ type: 'flow', steps: items.map((item) => ({ title: clean(item.label), text: clean(item.detail), tone: 'plain' })) })
  } else if (slide?.kind === 'metric' && items.length) {
    blocks.push({ type: 'metrics', items: items.map((item) => ({ value: clean(item.label), text: clean(item.detail) })) })
  } else if (items.length) {
    blocks.push({ type: 'cards', items: items.map((item) => ({ title: clean(item.label), text: clean(item.detail) })) })
  }
  if (slide?.notes) blocks.push({ type: 'callout', tone: 'warn', title: '讲稿要点', text: clean(slide.notes) })
  return blocks
}

/**
 * 从演示大纲起稿：只作为「转成讲解稿」的起点，内容随后可在块编辑器里扩写。
 * @param {Array} slides 幻灯片数据。
 */
export function reportFromSlides(slides = []) {
  const list = Array.isArray(slides) ? slides : []
  const head = list[0] || {}
  const sections = []
  for (const slide of list.slice(1)) {
    const heading = clean(slide?.title)
    if (!heading) continue
    sections.push({ title: heading, lead: clean(slide?.subtitle), blocks: slideToBlocks(slide) })
  }
  return normalizeReport({
    title: clean(head.title) || '讲解稿',
    subtitle: clean(head.subtitle),
    chips: ['由 PPT 转写', sections.length ? `${sections.length} 个章节` : '', '落纸 · 讲解稿'].filter(Boolean),
    sections,
  })
}

function renderBlocks(blocks) {
  const out = []
  for (const block of blocks || []) {
    if (blockEmpty(block)) continue
    if (block.type === 'text') out.push(`<p>${escapeHtml(block.text)}</p>`)
    else if (block.type === 'sub') out.push(`<h3>${escapeHtml(block.title)}</h3>`)
    else if (block.type === 'list') {
      const items = block.items.filter(Boolean).map((item) => `<li>${escapeHtml(item)}</li>`).join('')
      out.push(block.ordered ? `<ol>${items}</ol>` : `<ul>${items}</ul>`)
    } else if (block.type === 'callout') {
      const tone = block.tone === 'warn' || block.tone === 'danger' ? ` ${block.tone}` : ''
      const title = block.title ? `<strong>${escapeHtml(block.title)}：</strong>` : ''
      out.push(`<div class="callout${tone}">${title}${escapeHtml(block.text)}</div>`)
    } else if (block.type === 'cards') {
      const cards = block.items.map((item, index) => `<article class="problem-card"><div class="num">${index + 1}</div><h4>${escapeHtml(item.title)}</h4><p>${escapeHtml(item.text)}</p></article>`).join('')
      out.push(`<div class="problem-grid">${cards}</div>`)
    } else if (block.type === 'metrics') {
      const items = block.items.map((item) => `<div class="kw-item"><b>${escapeHtml(item.value)}</b><span>${escapeHtml(item.text)}</span></div>`).join('')
      out.push(`<div class="kw-strip">${items}</div>`)
    } else if (block.type === 'compare') {
      const panel = (part, tone) => `<div class="flow-panel ${tone}"><h4>${escapeHtml(part.title)}</h4><div class="flow">${part.items.filter(Boolean).map((item) => `<div class="step">${escapeHtml(item)}</div>`).join('')}</div></div>`
      out.push(`<div class="compare">${panel(block.left, 'old')}${panel(block.right, 'new')}</div>`)
    } else if (block.type === 'flow') {
      const steps = block.steps.map((step, index) => `${index ? '<div class="arrow">↓</div>' : ''}<div class="step${step.tone === 'plain' ? '' : ` ${step.tone}`}">${step.title ? `<strong>${escapeHtml(step.title)}</strong>` : ''}${escapeHtml(step.text)}</div>`).join('')
      out.push(`<div class="flow">${steps}</div>`)
    } else if (block.type === 'table') {
      const head = block.header.map((cell) => `<th>${escapeHtml(cell)}</th>`).join('')
      const rows = block.rows.map((row) => `<tr>${row.map((cell) => (cell ? `<td>${escapeHtml(cell)}</td>` : '<td class="empty">—</td>')).join('')}</tr>`).join('')
      out.push(`<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`)
    } else if (block.type === 'code') {
      out.push(`<pre class="codebox">${escapeHtml(block.code)}</pre>`)
    }
  }
  return out.join('\n')
}

function paletteCss(palette) {
  const tone = PALETTES[palette] || PALETTES.teal
  return `:root{--accent:${tone.accent};--accent-deep:${tone.deep};--accent-soft:${tone.soft};--hero-a:${tone.heroA};--hero-b:${tone.heroB};--glow-a:${tone.glowA};--glow-b:${tone.glowB}}`
}

// 标题自带「一、」「1.」这类序号时不再重复编号，目录与正文保持一致。
function numbered(title, index) {
  const value = clean(title) || '章节'
  if (/^(?:[一二三四五六七八九十百]+|\d+)\s*[、.．)）]/.test(value)) return value
  return `${SECTION_NUMBER[index] ? `${SECTION_NUMBER[index]}、` : `${index + 1}.`}${value}`
}

/**
 * 渲染讲解稿为独立 HTML 文档。
 * @param {object} report - 讲解稿文档模型。
 * @param {{palette?: string}} [options]
 * @returns {string} 完整 HTML 文档。
 */
export function renderReportHtml(report = {}, options = {}) {
  const doc = report && typeof report === 'object' ? report : {}
  const title = clean(doc.title) || '讲解稿'
  const subtitle = clean(doc.subtitle)
  const sections = Array.isArray(doc.sections) ? doc.sections : []
  const chips = (Array.isArray(doc.chips) ? doc.chips : []).filter(Boolean).map((chip) => `<span class="chip">${escapeHtml(chip)}</span>`).join('')
  const toc = sections.map((section, index) => `<li><a href="#s${index}">${escapeHtml(numbered(section?.title, index))}</a></li>`).join('')
  const body = sections.map((section, index) => `<section class="block" id="s${index}">
<h2>${escapeHtml(numbered(section?.title, index))}</h2>
${section?.lead ? `<p class="lead">${escapeHtml(clean(section.lead))}</p>` : ''}
${renderBlocks(section?.blocks)}
</section>`).join('\n')
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<style>${REPORT_CSS}${paletteCss(options.palette)}</style>
</head>
<body>
<div class="shell">
<nav class="toc" aria-label="目录">
<h2>目录</h2>
<ol>${toc}</ol>
</nav>
<div class="main">
<header class="hero">
<h1 class="hero-brand">${escapeHtml(title)}</h1>
${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
<div class="meta">${chips}</div>
</header>
${body}
<p class="footer-note">${escapeHtml(title)} · 离线可打开 · 支持打印</p>
</div>
</div>
<script>
(function () {
  const links = Array.from(document.querySelectorAll(".toc a"));
  const sections = links.map(a => document.querySelector(a.getAttribute("href"))).filter(Boolean);
  if (!sections.length) return;
  function setActive() {
    const y = window.scrollY + 120;
    let current = sections[0];
    for (const s of sections) if (s.offsetTop <= y) current = s;
    links.forEach(a => a.classList.toggle("active", a.getAttribute("href") === "#" + current.id));
  }
  window.addEventListener("scroll", setActive, { passive: true });
  setActive();
})();
</script>
</body>
</html>`
}

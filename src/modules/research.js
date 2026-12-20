// 落纸 v2 调研模块：问题输入 → 调研产出 → 沉淀为文稿。
//
// 数据与能力来自 Host 现成接口：
//   POST /assistant  op=outline   → 大纲扩写（可带 platform）
//   POST /teardowns  op=analyze   → 爆款拆解（URL 或全文粘贴）
//         op=create-post → 拆解骨架一键生成新文稿
//   GET  /teardowns               → 拆解历史
//   GET  /ideas                   → 灵感库（inbox/planned/drafted）
//   POST /ideas      op=promote   → 灵感升级为文稿
// 调研产出不是凭空生成：要么拆解真实爆款沉淀结构骨架，要么围绕
// 主题扩写大纲，两条路都落到 posts/ 内容库，与写作模块无缝衔接。
//
// 布局：与写作/图库/Agent 模块一致的全宽工作台 —— 左侧「调研方式」
// 竖排导航（264px），右侧内容区铺满剩余宽度；不再用窄居中列，
// 避免宽屏下两侧大片留白、标题与输入框错位。

import { uiStyles } from '../appearance.js'

export const RESEARCH_CSS = uiStyles(`
.lz-research{flex:1;min-height:0;display:grid;grid-template-columns:264px minmax(0,1fr);grid-template-rows:minmax(0,1fr) 30px;min-width:0;position:relative;background:var(--lz-bg)}
.lz-research-side{grid-row:1;grid-column:1;display:flex;flex-direction:column;min-height:0;background:var(--lz-bg);border-right:1px solid var(--lz-separator-soft)}
.lz-research-side-head{display:flex;align-items:baseline;gap:8px;padding:18px 18px 12px}
.lz-research-side-head b{font-size:15px;font-weight:700;color:var(--lz-label);font-family:var(--lz-content-font)}
.lz-research-tabs{display:flex;flex-direction:column;gap:6px;padding:0 12px}
.lz-research-tab{display:flex;align-items:center;gap:10px;border:0;background:none;font:inherit;text-align:left;padding:10px 12px;border-radius:12px;cursor:pointer;transition:background .15s,color .15s}
.lz-research-tab:hover{background:var(--lz-fill-2)}
.lz-research-tab[aria-selected="true"]{background:var(--lz-accent-soft)}
.lz-research-tab .ic{width:30px;height:30px;border-radius:9px;flex:none;display:flex;align-items:center;justify-content:center;background:var(--lz-fill-2);color:var(--lz-label-2)}
.lz-research-tab .ic svg{width:17px;height:17px}
.lz-research-tab[aria-selected="true"] .ic{background:var(--lz-accent);color:var(--lz-bg-cell)}
.lz-research-tab .t{display:block;font-size:13px;font-weight:600;color:var(--lz-label)}
.lz-research-tab[aria-selected="true"] .t{color:var(--lz-accent-text)}
.lz-research-main{grid-row:1;grid-column:2;display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--lz-bg-cell)}
.lz-research-scroll{flex:1;min-height:0;overflow:auto;padding:28px 32px 40px}
.lz-research-col{width:100%;max-width:1120px;margin:0 auto;display:flex;flex-direction:column;gap:16px}
.lz-research-head h2{font-size:21px;font-weight:700;color:var(--lz-label);margin:0;font-family:var(--lz-content-font)}
.lz-research-input{display:flex;flex-direction:column;border:1px solid var(--lz-separator);border-radius:16px;background:var(--lz-bg);box-shadow:var(--lz-shadow);overflow:hidden}
.lz-research-input textarea{flex:1;min-height:124px;resize:vertical;border:0;background:transparent;color:var(--lz-label);font:inherit;font-size:14.5px;line-height:1.8;padding:16px 18px 8px}
.lz-research-input textarea:focus{outline:none}
.lz-research-input:focus-within{border-color:var(--lz-accent);box-shadow:0 0 0 3px var(--lz-accent-soft)}
.lz-research-input-foot{display:flex;align-items:center;gap:10px;padding:10px 12px 12px 18px}
.lz-research-input-foot .hint{font-size:11px;color:var(--lz-label-3);letter-spacing:.02em}
.lz-research-input-foot select{margin-left:auto;border:1px solid var(--lz-separator);border-radius:10px;background:var(--lz-bg-cell);color:var(--lz-label);font:inherit;font-size:12px;padding:7px 10px}
.lz-research-url{display:flex;gap:10px;align-items:center;min-height:52px;padding:6px 8px 6px 18px;border:1px solid var(--lz-separator-soft);border-radius:26px !important;corner-shape:round;background:var(--lz-bg-cell);box-shadow:var(--lz-shadow)}
.lz-research-url input{flex:1;min-width:0;min-height:40px;border:0;background:transparent;color:var(--lz-label);font:inherit;font-size:13.5px;padding:0}
.lz-research-url input:focus{outline:none}
.lz-research-url input:focus-visible{outline:none}
.lz-research-url:focus-within{border-color:var(--lz-accent);box-shadow:0 0 0 3px var(--lz-accent-soft)}
.lz-research .lz-research-url-go{flex:none;width:36px;height:36px;padding:0;border-radius:50%;corner-shape:round;border:0;display:flex;align-items:center;justify-content:center;background:var(--lz-accent);color:var(--lz-bg-cell);cursor:pointer}
.lz-research .lz-research-url-go:disabled{background:var(--lz-fill);color:var(--lz-label-3);cursor:default}
.lz-research .lz-research-url-go:not(:disabled):hover{filter:brightness(1.06)}
.lz-research .lz-research-url-go:focus-visible{outline:2px solid var(--lz-accent);outline-offset:2px;border-radius:50%}
.lz-research-msg{font-size:12.5px;color:var(--lz-error-text);line-height:1.7;padding:0 2px}
.lz-research-result{border:1px solid var(--lz-separator-soft);border-radius:16px;background:var(--lz-bg);padding:22px 24px}
.lz-research-result-head{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.lz-research-result h3{font-size:16px;font-weight:700;color:var(--lz-label);margin:0;font-family:var(--lz-content-font)}
.lz-research-result .meta{font-size:11px;color:var(--lz-label-2);background:var(--lz-fill-2);border-radius:99px;padding:3px 10px}
.lz-research-result .actions{display:flex;gap:8px;margin-top:16px;flex-wrap:wrap}
.lz-research-qa{margin-top:18px;border-top:1px solid var(--lz-separator-soft);padding-top:16px;display:flex;flex-direction:column;gap:18px}
.lz-research-qa-item{display:flex;flex-direction:column;gap:10px}
.lz-research-qa-q{align-self:flex-end;max-width:78%;padding:10px 14px;border-radius:16px;border-bottom-right-radius:4px;background:var(--lz-accent-soft);color:var(--lz-label);font-size:13.5px;line-height:1.65;white-space:pre-wrap;word-break:break-word}
.lz-research-qa-a{align-self:flex-start;max-width:96%;width:auto}
.lz-research-qa-pending{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--lz-label-3);padding:4px 2px}
.lz-research-qa-pending .lz-research-busy{width:14px;height:14px;border-width:2px}
.lz-research-qa-error{align-self:flex-start;font-size:12.5px;color:var(--lz-error-text);line-height:1.7}
.lz-research-askbar{display:flex;align-items:center;gap:10px;min-height:52px;padding:6px 8px 6px 16px;border:1px solid var(--lz-separator-soft);border-radius:26px !important;corner-shape:round;background:var(--lz-bg-cell);box-shadow:var(--lz-shadow);position:relative}
.lz-research-askdock{flex:none;padding:0 32px 14px}
.lz-research-askdock-in{width:100%;max-width:1120px;margin:0 auto}
.lz-research-askbar:focus-within{border-color:var(--lz-accent);box-shadow:0 0 0 3px var(--lz-accent-soft)}
.lz-research-askbar input:focus-visible{outline:none}
.lz-research-askbar input{flex:1;min-width:0;border:0;background:transparent;color:var(--lz-label);font:inherit;font-size:13.5px;padding:8px 0;outline:none}
.lz-research .lz-research-askbar-ic{display:flex;flex:none;border:0;background:none;padding:5px;border-radius:9px;corner-shape:round;color:var(--lz-label-2);cursor:pointer}
.lz-research .lz-research-askbar-ic:hover{background:var(--lz-fill-2);color:var(--lz-label)}
.lz-research .lz-research-askbar-ic:focus-visible{outline:2px solid var(--lz-accent);outline-offset:1px;border-radius:9px}
.lz-research-askbar-src{flex:none;font-size:11.5px;color:var(--lz-label-3);white-space:nowrap}
.lz-research .lz-research-askbar-go{flex:none;width:36px;height:36px;padding:0;border-radius:50%;corner-shape:round;border:0;display:flex;align-items:center;justify-content:center;background:var(--lz-accent);color:var(--lz-bg-cell);cursor:pointer}
.lz-research .lz-research-askbar-go:disabled{background:var(--lz-fill);color:var(--lz-label-3);cursor:default}
.lz-research .lz-research-askbar-go:not(:disabled):hover{filter:brightness(1.06)}
.lz-research .lz-research-askbar-go:focus-visible{outline:2px solid var(--lz-accent);outline-offset:2px;border-radius:50%}
.lz-research-askmenu{position:absolute;left:14px;bottom:calc(100% + 6px);min-width:140px;display:flex;flex-direction:column;padding:6px;border:1px solid var(--lz-separator-soft);border-radius:12px;background:var(--lz-bg-cell);box-shadow:var(--lz-shadow);z-index:10}
.lz-research-askmenu-item{border:0;background:none;text-align:left;font:inherit;font-size:12.5px;color:var(--lz-label);padding:7px 10px;border-radius:8px;cursor:pointer}
.lz-research-askmenu-item:hover{background:var(--lz-fill-2)}
.lz-research-outline{background:var(--lz-bg-sunken);border-radius:12px;padding:16px 20px}
.lz-research-outline .md-h{font-size:14.5px;font-weight:700;color:var(--lz-label);margin:16px 0 6px;font-family:var(--lz-content-font)}
.lz-research-outline .md-h:first-child{margin-top:0}
.lz-research-outline p{margin:0 0 8px;font-size:13.5px;line-height:2;color:var(--lz-label)}
.lz-research-outline ul,.lz-research-outline ol{margin:0 0 8px;padding-left:20px}
.lz-research-outline li{font-size:13.5px;line-height:2;color:var(--lz-label)}
.lz-research-outline li::marker{color:var(--lz-accent-text)}
.lz-research-outline blockquote{margin:0 0 8px;padding:8px 14px;border-left:3px solid var(--lz-accent);border-radius:0 10px 10px 0;background:var(--lz-fill-2);color:var(--lz-label-2);font-size:13px;line-height:1.9}
.lz-research-outline strong{color:var(--lz-accent-text)}
.lz-research-outline code{font-family:ui-monospace,Consolas,monospace;font-size:12px;background:var(--lz-fill-2);padding:1px 6px;border-radius:6px}
.lz-research-samples{padding:2px 2px 0}
.lz-research-chips{display:flex;flex-wrap:wrap;gap:8px}
.lz-research-chip{border:1px solid var(--lz-separator-soft);background:var(--lz-bg);color:var(--lz-label-2);font:inherit;font-size:12px;line-height:1.5;padding:8px 13px;border-radius:11px;cursor:pointer;text-align:left;max-width:100%}
.lz-research-chip:hover{border-color:var(--lz-accent);color:var(--lz-accent-text);background:var(--lz-accent-soft)}
.lz-research-hist{margin-top:2px}
.lz-research-hist .lbl{font-size:11.5px;color:var(--lz-label-2);letter-spacing:.03em;margin-bottom:10px}
.lz-research-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
.lz-research-item{display:flex;align-items:center;gap:12px;padding:13px 15px;border:1px solid var(--lz-separator-soft);border-radius:13px;background:var(--lz-bg);cursor:pointer;transition:border-color .15s,transform .15s}
.lz-research-item:hover{border-color:var(--lz-separator);transform:translateY(-1px)}
.lz-research-item .fi{width:34px;height:34px;border-radius:10px;background:var(--lz-accent-soft);display:flex;align-items:center;justify-content:center;font-size:15px;flex:none}
.lz-research-item .tx{font-size:13px;font-weight:600;color:var(--lz-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lz-research-item .sub{font-size:10.5px;color:var(--lz-label-2);margin-top:3px}
.lz-research-item .ops{margin-left:auto;display:flex;gap:6px;flex:none}
.lz-research-item .ops .lz-btn{min-height:30px;padding:0 11px;font-size:12px}
.lz-research-empty{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;padding:44px 24px}
.lz-research-empty h3{margin:0}
.lz-research-empty .meta{background:none;padding:0;font-size:12px;max-width:420px;line-height:1.8}
.lz-research .lz-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;padding:0 16px;border:0;border-radius:11px;font-weight:600;font-size:13px;line-height:1.2;cursor:pointer;font-family:inherit;color:var(--lz-label)}
.lz-research .lz-btn--prominent{background:var(--lz-accent);color:var(--lz-bg-cell)}
.lz-research .lz-btn--prominent:hover{filter:brightness(1.06)}
.lz-research .lz-btn--tinted{background:var(--lz-fill-2);color:var(--lz-accent-text)}
.lz-research .lz-btn--tinted:hover{background:var(--lz-fill)}
.lz-research .lz-btn:disabled{opacity:.55;cursor:default}
.lz-research .lz-btn:active{transform:scale(.98)}
.lz-research-status{grid-row:2;grid-column:1 / -1;display:flex;align-items:center;gap:14px;padding:0 18px;
  background:var(--lz-glass);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);
  border-top:1px solid var(--lz-separator-soft);font-size:11px;color:var(--lz-label-2)}
.lz-research-busy{width:20px;height:20px;border:2.5px solid var(--lz-fill);border-top-color:var(--lz-accent);border-radius:50%;animation:lz-rspin 1s linear infinite;flex:none}
@keyframes lz-rspin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){.lz-research-busy{animation-duration:2s}.lz-research-tab,.lz-research-item{transition:none}.lz-research-item:hover{transform:none}}
@media (prefers-reduced-transparency: reduce){.lz-research-status{backdrop-filter:none;-webkit-backdrop-filter:none;background:var(--lz-bg-cell)}}
@media (max-width: 900px){
  .lz-research{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) 30px}
  .lz-research-side{grid-row:1;grid-column:1;flex-direction:row;align-items:center;gap:8px;border-right:0;border-bottom:1px solid var(--lz-separator-soft);padding:8px 12px}
  .lz-research-side-head{display:none}
  .lz-research-tabs{flex-direction:row;padding:0;flex:1}
  .lz-research-tab{flex:1;align-items:center;padding:8px 10px}
  .lz-research-main{grid-row:2;grid-column:1}
  .lz-research-status{grid-row:3}
  .lz-research-scroll{padding:18px 18px 30px}
  .lz-research-askdock{padding:0 18px 10px}
  .lz-research-input-foot .hint{display:none}
}
`)

/** 三种调研方式。 */
const MODES = [
  { id: 'topic', label: '主题调研' },
  { id: 'viral', label: '爆款拆解' },
  { id: 'ideas', label: '灵感收件箱' },
  { id: 'video', label: '视频总结' },
]

/** 主题调研的示例选题，点一下填进输入框。 */
const TOPIC_SAMPLES = [
  '端侧大模型量化：4bit 权重 vs 激活量化的进展',
  'AI 相册十年演进：从人脸聚类到语义检索',
  '普通人做副业，为什么总是从「卖课」开始？',
]

/** 侧栏图标：线性 1.8 描边，与图标栏同款。 */
const MODE_ICONS = {
  topic: 'M10.5 3a7.5 7.5 0 1 1 0 15 7.5 7.5 0 1 1 0-15z M15.8 15.8L21 21',
  viral: 'M4 20V4 M4 20h16 M8 16v-5 M12.5 16V7 M17 16v-8',
  ideas: 'M9 18h6 M10 21h4 M12 3a6 6 0 0 1 3.6 10.8c-.7.6-1.1 1.4-1.2 2.2H9.6c-.1-.8-.5-1.6-1.2-2.2A6 6 0 0 1 12 3z',
  video: 'M4 5h16v14H4z M10 9.2l5 2.8-5 2.8z',
}

function modeIcon(id) {
  const paths = (MODE_ICONS[id] || MODE_ICONS.topic).split(' M').map((d, i) => (i === 0 ? d : 'M' + d))
  return paths.map((d, i) => ({ d, key: i }))
}

const RESEARCH_STATE_KEY = 'luozhi.research'

/** 读回上次的调研现场：停在哪个 tab、输入了什么、上次的结果。 */
export function readResearchState(storage) {
  try {
    const raw = storage?.getItem(RESEARCH_STATE_KEY)
    const value = raw ? JSON.parse(raw) : null
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch { return null }
}

/** 只留展示需要的字段，别把整份字幕（上万字）塞进 localStorage。 */
function compactVideo(video) {
  if (!video || typeof video !== 'object') return null
  const { platform, id, url, title, author, duration, transcriptKind, transcriptChars, summary, createdAt } = video
  return { platform, id, url, title, author, duration, transcriptKind, transcriptChars, summary, createdAt }
}

/** 秒 → "3:33" / "1:02:03"。 */
function durationLabel(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0))
  if (!total) return ''
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`
}

/** 行内轻量 Markdown：**粗体**、`代码`、*斜体*。 */
function inlineRuns(h, text, keyPrefix) {
  const out = []
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g
  let last = 0, match, i = 0
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) out.push(text.slice(last, match.index))
    const token = match[0]
    const key = `${keyPrefix}-i${i++}`
    if (token.startsWith('**')) out.push(h('strong', { key }, token.slice(2, -2)))
    else if (token.startsWith('`')) out.push(h('code', { key }, token.slice(1, -1)))
    else out.push(h('em', { key }, token.slice(1, -1)))
    last = match.index + token.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** 大纲草稿的轻量 Markdown → 块级元素（标题/列表/引用/段落）。 */
function outlineBlocks(h, text) {
  const blocks = []
  let list = null
  const flush = () => {
    if (!list) return
    const { ordered, items, key } = list
    blocks.push(ordered ? h('ol', { key }, items) : h('ul', { key }, items))
    list = null
  }
  String(text || '').split(/\r?\n/).forEach((line, index) => {
    const heading = /^(#{1,6})\s+(.+)$/.exec(line.trim())
    const bullet = /^\s*[-*+]\s+(.+)$/.exec(line)
    const ordered = /^\s*\d+[.)]\s+(.+)$/.exec(line)
    const quote = /^>\s?(.*)$/.exec(line.trim())
    if (heading) {
      flush()
      blocks.push(h('h4', { key: `h${index}`, className: 'md-h' }, inlineRuns(h, heading[2], `h${index}`)))
    } else if (bullet || ordered) {
      const isOrdered = Boolean(ordered)
      if (!list || list.ordered !== isOrdered) {
        flush()
        list = { ordered: isOrdered, items: [], key: `l${index}` }
      }
      list.items.push(h('li', { key: `li${index}` }, inlineRuns(h, (bullet || ordered)[1], `li${index}`)))
    } else if (quote) {
      flush()
      blocks.push(h('blockquote', { key: `q${index}` }, inlineRuns(h, quote[1], `q${index}`)))
    } else if (line.trim()) {
      flush()
      blocks.push(h('p', { key: `p${index}` }, inlineRuns(h, line.trim(), `p${index}`)))
    } else {
      flush()
    }
  })
  flush()
  return blocks
}

/**
 * 调研模块工厂。
 * @param {object} React - 宿主 React。
 * @param {object} deps - { api: { get, post } }。
 */
export function createResearchModule(React, deps) {
  const { useState, useEffect, useCallback, useRef } = React
  const h = React.createElement
  const { api } = deps

  // 视频总结要跑十几秒：切到会话再回来时，任务还在进行（组件卸载过），
  // 这里跨挂载保留进行中的 Promise 与上次结果，回来能接上「总结中」和结果。
  const videoTask = { pending: null, result: null, error: '' }

  /** 视图：四个 tab（主题调研 / 爆款拆解 / 灵感收件箱 / 视频总结）。 */
  function ResearchView({
    tab = 'topic', topic = '', url = '', platform = 'wechat',
    outline = '', teardown = null, ideas = [], teardowns = [],
    videoUrl = '', video = null, videoQuestion = '', videoQA = [],
    busy = '', notice = '', scrollRef = null,
    onTab, onTopic, onUrl, onPlatform, onOutline, onTeardown, onSaveOutline, onAnalyze, onCreatePost, onPromote,
    onVideoUrl, onVideo, onVideoQuestion, onAsk, onClearQA, onClearVideo, onSaveVideo,
  }) {
    const mode = MODES.find((item) => item.id === tab) || MODES[0]
    const [askMenu, setAskMenu] = useState(false)
    const askbar = video ? h('div', { className: 'lz-research-askbar' },
                  h('button', {
                    type: 'button', className: 'lz-research-askbar-ic', 'aria-label': '视频选项', title: '视频选项',
                    'aria-expanded': String(Boolean(askMenu)), onClick: () => setAskMenu((open) => !open),
                  },
                    h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': true },
                      h('path', { d: 'M4 6h8 M16 6h4 M4 12h3 M11 12h9 M4 18h10 M18 18h2' }),
                      h('circle', { cx: 14, cy: 6, r: 2 }),
                      h('circle', { cx: 9, cy: 12, r: 2 }),
                      h('circle', { cx: 16, cy: 18, r: 2 }),
                    ),
                  ),
                  askMenu ? h('div', { className: 'lz-research-askmenu', role: 'menu' },
                    h('button', { type: 'button', className: 'lz-research-askmenu-item', role: 'menuitem', onClick: () => { setAskMenu(false); onSaveVideo?.() } }, '存为文稿'),
                    h('button', { type: 'button', className: 'lz-research-askmenu-item', role: 'menuitem', onClick: () => { setAskMenu(false); onVideo?.() } }, '重新总结'),
                    h('button', { type: 'button', className: 'lz-research-askmenu-item', role: 'menuitem', onClick: () => { setAskMenu(false); onClearQA?.() } }, '清空追问'),
                    h('button', { type: 'button', className: 'lz-research-askmenu-item', role: 'menuitem', onClick: () => { setAskMenu(false); onClearVideo?.() } }, '移除结果'),
                  ) : null,
                  h('input', {
                    'aria-label': '追问', placeholder: '针对这个视频继续问点什么…',
                    value: videoQuestion, onChange: (event) => onVideoQuestion?.(event.target.value),
                    onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); onAsk?.() } },
                  }),
                  h('button', {
                    className: 'lz-research-askbar-go', type: 'button', 'aria-label': '发送追问', title: '发送追问',
                    disabled: Boolean(busy) || !videoQuestion.trim(), onClick: onAsk,
                  }, h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
                    h('path', { d: 'M12 19V5 M5 12l7-7 7 7' })))) : null
    return h('div', { className: 'lz-research' },
      h('style', null, RESEARCH_CSS),
      h('aside', { className: 'lz-research-side', 'aria-label': '调研方式' },
        h('div', { className: 'lz-research-side-head' },
          h('b', null, '调研'),
        ),
        h('div', { className: 'lz-research-tabs', role: 'tablist', 'aria-label': '调研方式' },
          MODES.map((item) => h('button', {
            key: item.id, type: 'button', className: 'lz-research-tab', role: 'tab',
            'aria-selected': String(tab === item.id), onClick: () => onTab?.(item.id),
          },
            h('span', { className: 'ic', 'aria-hidden': true },
              h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' },
                modeIcon(item.id).map(({ d, key }) => h('path', { key, d }))),
            ),
            h('span', { className: 't' }, item.label),
          )),
        ),
      ),
      h('div', { className: 'lz-research-main' },
        h('div', { className: 'lz-research-scroll', ref: scrollRef },
          h('div', { className: 'lz-research-col' },
            h('div', { className: 'lz-research-head' },
              h('h2', null, mode.label),
            ),
            tab === 'topic' ? h('div', null,
              h('div', { className: 'lz-research-input' },
                h('textarea', {
                  'aria-label': '调研主题', placeholder: '输入调研主题，例如「端侧大模型量化：4bit 权重 vs 激活量化的进展」',
                  value: topic, onChange: (event) => onTopic?.(event.target.value),
                  onKeyDown: (event) => {
                    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); onOutline?.() }
                  },
                }),
                h('div', { className: 'lz-research-input-foot' },
                  h('span', { className: 'hint' }, '⌘/Ctrl + Enter 开始调研'),
                  h('select', { 'aria-label': '目标平台', value: platform, onChange: (event) => onPlatform?.(event.target.value) },
                    h('option', { value: 'wechat' }, '公众号'),
                    h('option', { value: 'xiaohongshu' }, '小红书'),
                    h('option', { value: 'blog' }, '博客'),
                  ),
                  h('button', {
                    className: 'lz-btn lz-btn--prominent', type: 'button',
                    disabled: Boolean(busy) || !topic.trim(), onClick: onOutline,
                  }, busy ? busy : '开始调研'),
                ),
              ),
              outline ? h('div', { className: 'lz-research-result' },
                h('div', { className: 'lz-research-result-head' },
                  h('h3', null, '大纲草稿'),
                  h('div', { className: 'meta' }, `围绕「${topic.trim().slice(0, 40)}」· ${platform}`),
                ),
                h('div', { className: 'outline lz-research-outline' }, outlineBlocks(h, outline)),
                h('div', { className: 'actions' },
                  h('button', { className: 'lz-btn lz-btn--prominent', type: 'button', onClick: onSaveOutline }, '存为文稿'),
                ),
              ) : h('div', { className: 'lz-research-samples' },
                h('div', { className: 'lz-research-chips' },
                  TOPIC_SAMPLES.map((sample) => h('button', {
                    key: sample, type: 'button', className: 'lz-research-chip',
                    onClick: () => onTopic?.(sample),
                  }, sample)),
                ),
              ),
            ) : null,
            tab === 'viral' ? h('div', null,
              h('div', { className: 'lz-research-url' },
                h('input', {
                  type: 'url', 'aria-label': '爆款文章链接', placeholder: '粘贴爆款文章链接（https://…）',
                  value: url, onChange: (event) => onUrl?.(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter') { event.preventDefault(); onAnalyze?.() }
                  },
                }),
                h('button', {
                  className: 'lz-research-url-go', type: 'button', 'aria-label': '拆解', title: '拆解',
                  disabled: Boolean(busy) || !url.trim(), onClick: onAnalyze,
                }, h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
                  h('path', { d: 'M12 19V5 M5 12l7-7 7 7' }))),
              ),
              teardown ? h('div', { className: 'lz-research-result' },
                h('div', { className: 'lz-research-result-head' },
                  h('h3', null, teardown.title || '拆解结果'),
                  h('div', { className: 'meta' }, [
                    teardown.hook?.kind, teardown.stats ? `${teardown.stats.chars ?? '?'} 字` : '',
                    teardown.model ? `骨架 ${teardown.model.length} 节` : '',
                  ].filter(Boolean).join(' · ')),
                ),
                h('div', { className: 'actions' },
                  h('button', { className: 'lz-btn lz-btn--prominent', type: 'button', onClick: onCreatePost }, '用骨架建文稿'),
                ),
              ) : null,
              (teardowns || []).length ? h('div', { className: 'lz-research-hist' },
                h('div', { className: 'lbl' }, '拆解历史'),
                h('div', { className: 'lz-research-list' },
                  teardowns.map((item) => h('div', {
                    key: item.id, className: 'lz-research-item', onClick: () => onTeardown?.(item),
                  },
                    h('span', { className: 'fi', 'aria-hidden': true }, '🔍'),
                    h('span', { style: { minWidth: 0 } },
                      h('span', { className: 'tx', style: { display: 'block' } }, item.title || '未命名拆解'),
                      h('span', { className: 'sub', style: { display: 'block' } }, `${item.hook?.kind ?? ''} · ${item.createdAt?.slice(0, 10) ?? ''}`),
                    ),
                  )),
                ),
              ) : null,
            ) : null,
            tab === 'ideas' ? h('div', null,
              (ideas || []).length ? h('div', { className: 'lz-research-hist' },
                h('div', { className: 'lbl' }, `收件箱 · ${ideas.length} 条`),
                h('div', { className: 'lz-research-list' },
                  ideas.map((idea) => h('div', { key: idea.id, className: 'lz-research-item' },
                    h('span', { className: 'fi', 'aria-hidden': true }, '💡'),
                    h('span', { style: { minWidth: 0 } },
                      h('span', { className: 'tx', style: { display: 'block' } }, idea.title || idea.text?.slice(0, 30) || '灵感'),
                      h('span', { className: 'sub', style: { display: 'block' } }, `${idea.stage ?? 'inbox'} · ${idea.createdAt?.slice(0, 10) ?? ''}`),
                    ),
                    h('span', { className: 'ops' },
                      h('button', {
                        className: 'lz-btn lz-btn--tinted', type: 'button', onClick: () => onPromote?.(idea),
                      }, '升级为文稿'),
                    ),
                  )),
                ),
              ) : h('div', { className: 'lz-research-result lz-research-empty' },
                h('h3', null, '收件箱是空的'),
                h('div', { className: 'meta' }, '写作时随手记下的灵感会出现在这里；也可以直接粘贴链接剪藏。'),
              ),
            ) : null,
            tab === 'video' ? h('div', null,
              h('div', { className: 'lz-research-url' },
                h('input', {
                  type: 'url', 'aria-label': '视频链接', placeholder: '粘贴 YouTube 或 B 站视频链接，或直接贴字幕文本',
                  value: videoUrl, onChange: (event) => onVideoUrl?.(event.target.value),
                  onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); onVideo?.() } },
                }),
                h('button', {
                  className: 'lz-research-url-go', type: 'button', 'aria-label': '总结', title: '总结',
                  disabled: Boolean(busy) || !videoUrl.trim(), onClick: onVideo,
                }, h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
                  h('path', { d: 'M12 19V5 M5 12l7-7 7 7' }))),
              ),
              notice && notice.startsWith('视频总结失败')
                ? h('div', { className: 'lz-research-msg', role: 'alert' }, notice) : null,
              video ? h('div', { className: 'lz-research-result' },
                h('div', { className: 'lz-research-result-head' },
                  h('h3', null, video.title || '视频总结'),
                  h('div', { className: 'meta' }, [
                    video.platform === 'youtube' ? 'YouTube' : video.platform === 'bilibili' ? 'B 站' : '字幕文本',
                    video.author, durationLabel(video.duration),
                    video.transcriptKind === 'subtitle'
                      ? `字幕 ${video.transcriptChars} 字`
                      : '无字幕 · 基于简介与弹幕',
                  ].filter(Boolean).join(' · ')),
                ),
                h('div', { className: 'outline lz-research-outline' }, outlineBlocks(h, video.summary)),
                h('div', { className: 'lz-research-qa' },
                  (videoQA || []).map((item, index) => h('div', { key: index, className: 'lz-research-qa-item' },
                    h('div', { className: 'lz-research-qa-q' }, item.q),
                    item.pending
                      ? h('div', { className: 'lz-research-qa-pending', role: 'status' },
                          h('span', { className: 'lz-research-busy', 'aria-hidden': true }), '正在思考…')
                      : item.error
                        ? h('div', { className: 'lz-research-qa-error', role: 'alert' }, item.error)
                        : h('div', { className: 'outline lz-research-outline lz-research-qa-a' }, outlineBlocks(h, item.a)),
                  )),
                ),
              ) : null,
            ) : null,
          ),
        ),
        askbar ? h('div', { className: 'lz-research-askdock' },
          h('div', { className: 'lz-research-askdock-in' }, askbar),
        ) : null,
      ),
      h('div', { className: 'lz-research-status', role: 'status' },
        busy ? h('span', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, h('span', { className: 'lz-research-busy', 'aria-hidden': true }), busy) : h('span', null, notice),
      ),
    )
  }

  /** 数据加载壳。 */
  function ResearchModule() {
    // 离开插件（面板卸载）再回来：调研的 tab、输入和上次结果都还在。
    const [restored] = useState(() => readResearchState(deps.storage) || {})
    const [tab, setTab] = useState(MODES.some((item) => item.id === restored.tab) ? restored.tab : 'topic')
    const [topic, setTopic] = useState(typeof restored.topic === 'string' ? restored.topic : '')
    const [url, setUrl] = useState(typeof restored.url === 'string' ? restored.url : '')
    const [platform, setPlatform] = useState(['wechat', 'xiaohongshu', 'blog'].includes(restored.platform) ? restored.platform : 'wechat')
    const [outline, setOutline] = useState(typeof restored.outline === 'string' ? restored.outline : '')
    const [teardown, setTeardown] = useState(restored.teardown && typeof restored.teardown === 'object' ? restored.teardown : null)
    const [ideas, setIdeas] = useState([])
    const [teardowns, setTeardowns] = useState([])
    const [busy, setBusy] = useState(videoTask.pending ? '总结中…' : '')
    const [notice, setNotice] = useState(videoTask.error || '')
    const [videoUrl, setVideoUrl] = useState(typeof restored.videoUrl === 'string' ? restored.videoUrl : '')
    const [video, setVideo] = useState(videoTask.result || (restored.video && typeof restored.video === 'object' ? restored.video : null))
    const [videoQuestion, setVideoQuestion] = useState(typeof restored.videoQuestion === 'string' ? restored.videoQuestion : '')
    const [videoQA, setVideoQA] = useState(Array.isArray(restored.videoQA) ? restored.videoQA.map((item) => (item && item.pending ? { q: item.q, error: '上次追问没有完成，请重新提问' } : item)) : [])
    const alive = useRef(true)
    const scrollRef = useRef(null)
    const qaSeen = useRef({ count: videoQA.length, pending: Boolean(videoQA[videoQA.length - 1]?.pending) })
    useEffect(() => {
      const last = videoQA[videoQA.length - 1]
      const grew = videoQA.length > qaSeen.current.count
      const answered = qaSeen.current.pending && Boolean(last) && !last.pending
      qaSeen.current = { count: videoQA.length, pending: Boolean(last?.pending) }
      if (!grew && !answered) return
      const el = scrollRef.current
      if (el && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    }, [videoQA])

    useEffect(() => {
      alive.current = true
      return () => { alive.current = false }
    }, [])

    // 回来时接上仍在进行的那次视频总结（组件卸载前发起的请求）。
    useEffect(() => {
      const job = videoTask.pending
      if (!job) return undefined
      let live = true
      setBusy('总结中…')
      job.then((result) => {
        if (!live) return
        setVideo(result.video)
        setNotice('视频总结完成')
        setBusy('')
      }).catch((caught) => {
        if (!live) return
        setNotice(`视频总结失败：${String(caught?.message ?? caught)}`)
        setBusy('')
      })
      return () => { live = false }
    }, [])

    useEffect(() => {
      if (!deps.storage) return
      try {
        deps.storage.setItem(RESEARCH_STATE_KEY, JSON.stringify({
          tab, topic, url, platform, outline, teardown, videoUrl, video: compactVideo(video), videoQuestion, videoQA,
        }))
      } catch { /* 存储满或被禁用就只保留当前会话。 */ }
    }, [tab, topic, url, platform, outline, teardown, videoUrl, video, videoQuestion, videoQA])

    // 灵感与拆解历史按需拉取（切到对应 tab 时）。
    useEffect(() => {
      if (tab === 'ideas') {
        api.get('/ideas?stage=inbox').then((data) => {
          if (alive.current) setIdeas(data.ideas || [])
        }).catch(() => {})
      }
      if (tab === 'viral') {
        api.get('/teardowns').then((data) => {
          if (alive.current) setTeardowns((data.teardowns || []).slice(0, 12))
        }).catch(() => {})
      }
    }, [tab])

    const runOutline = useCallback(async () => {
      const question = topic.trim()
      if (!question) return
      setBusy('调研中…')
      setNotice('')
      try {
        const result = await api.post('/assistant', { op: 'outline', topic: question, platform })
        if (alive.current) {
          setOutline(result.outline || result.markdown || '')
          setNotice('大纲已生成')
        }
      } catch (caught) {
        if (alive.current) setNotice(`调研失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [topic, platform])

    const saveOutline = useCallback(async () => {
      if (!outline.trim()) return
      setBusy('保存中…')
      try {
        const result = await api.post('/post', {
          title: topic.trim().slice(0, 60) || '调研笔记',
          body: outline,
          tags: ['调研'],
        })
        if (alive.current) setNotice(`已存为文稿：${result.post?.title ?? ''}`)
      } catch (caught) {
        if (alive.current) setNotice(`保存失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [topic, outline])

    const runAnalyze = useCallback(async () => {
      const link = url.trim()
      if (!link) return
      setBusy('拆解中…')
      setNotice('')
      try {
        const result = await api.post('/teardowns', { op: 'analyze', url: link, save: true })
        if (alive.current) {
          setTeardown(result.teardown)
          setNotice('拆解完成')
          const data = await api.get('/teardowns')
          if (alive.current) setTeardowns((data.teardowns || []).slice(0, 12))
        }
      } catch (caught) {
        if (alive.current) setNotice(`拆解失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [url])

    const createPostFrom = useCallback(async (target) => {
      const id = target?.id ?? teardown?.id
      if (!id) return
      setBusy('建稿中…')
      try {
        const result = await api.post('/teardowns', { op: 'create-post', id })
        if (alive.current) setNotice(`已创建文稿：${result.post?.title ?? ''}`)
      } catch (caught) {
        if (alive.current) setNotice(`建稿失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [teardown])

    const promoteIdea = useCallback(async (idea) => {
      if (!idea?.id) return
      setBusy('升级中…')
      try {
        const result = await api.post('/ideas', { op: 'promote', id: idea.id })
        if (alive.current) {
          setNotice(`已升级为文稿：${result.post?.title ?? ''}`)
          const data = await api.get('/ideas?stage=inbox')
          if (alive.current) setIdeas(data.ideas || [])
        }
      } catch (caught) {
        if (alive.current) setNotice(`升级失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [])

    const runVideo = useCallback(async () => {
      const link = videoUrl.trim()
      if (!link || videoTask.pending) return
      setBusy('总结中…')
      setNotice('')
      videoTask.error = ''
      const job = api.post('/video', { op: 'summarize', url: link })
      videoTask.pending = job
      try {
        const result = await job
        videoTask.result = result.video
        videoTask.error = ''
        if (alive.current) {
          setVideo(result.video)
          setVideoQA([])
          setNotice('视频总结完成')
        }
      } catch (caught) {
        videoTask.error = `视频总结失败：${String(caught?.message ?? caught)}`
        if (alive.current) setNotice(videoTask.error)
      } finally {
        if (videoTask.pending === job) videoTask.pending = null
        if (alive.current) setBusy('')
      }
    }, [videoUrl])

    const saveVideo = useCallback(async () => {
      if (!video?.summary) return
      setBusy('保存中…')
      try {
        const result = await api.post('/post', {
          title: (video.title || '视频总结').slice(0, 60),
          body: `> 视频：${video.url}\n\n${video.summary}`,
          tags: ['视频总结'],
        })
        if (alive.current) setNotice(`已存为文稿：${result.post?.title ?? ''}`)
      } catch (caught) {
        if (alive.current) setNotice(`保存失败：${String(caught?.message ?? caught)}`)
      } finally {
        if (alive.current) setBusy('')
      }
    }, [video])

    const clearVideoQA = useCallback(() => setVideoQA([]), [])
    const clearVideo = useCallback(() => {
      videoTask.result = null
      setVideo(null)
      setVideoQA([])
      setVideoQuestion('')
      setNotice('')
    }, [])

    const askVideoQuestion = useCallback(async () => {
      const question = videoQuestion.trim()
      if (!question || !video) return
      setVideoQuestion('')
      setNotice('')
      setBusy('追问中…')
      setVideoQA((list) => [...list, { q: question, pending: true }])
      try {
        const result = await api.post('/video', { op: 'ask', url: video.url || '', question })
        if (alive.current) {
          const answer = String(result.answer || '')
          setVideoQA((list) => list.map((item) => (item && item.pending ? { ...item, pending: false, a: answer } : item)))
        }
      } catch (caught) {
        if (alive.current) {
          const message = String(caught?.message ?? caught)
          setVideoQA((list) => list.map((item) => (item && item.pending ? { ...item, pending: false, error: message } : item)))
          setNotice(`追问失败：${message}`)
        }
      } finally {
        if (alive.current) setBusy('')
      }
    }, [videoQuestion, video])

    return h(ResearchView, {
      tab, topic, url, platform, outline, teardown, ideas, teardowns, videoUrl, video, videoQuestion, videoQA, busy, notice, scrollRef,
      onTab: setTab, onTopic: setTopic, onUrl: setUrl, onPlatform: setPlatform,
      onOutline: runOutline, onSaveOutline: saveOutline,
      onAnalyze: runAnalyze, onTeardown: setTeardown,
      onCreatePost: createPostFrom, onPromote: promoteIdea,
      onVideoUrl: setVideoUrl, onVideo: runVideo,
      onVideoQuestion: setVideoQuestion, onAsk: askVideoQuestion,
      onClearQA: clearVideoQA, onClearVideo: clearVideo, onSaveVideo: saveVideo,
    })
  }

  return { ResearchModule, ResearchView }
}

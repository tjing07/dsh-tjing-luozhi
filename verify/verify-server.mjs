// 宿主等价验证服务器：静态 + 落纸 API mock（覆盖 home 需要的 /posts /agents /deck 等）。
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const repo = path.join(root, '..')
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
}

const POSTS = [
  { id: 'note-1', title: '端侧大模型量化综述', status: 'draft', chars: 2860, updated: '2026-12-17' },
  { id: 'note-2', title: 'AI 相册十年演进', status: 'draft', chars: 1120, updated: '2026-12-16' },
  { id: 'note-3', title: '硅基文明读后', status: 'published', chars: 1980, updated: '2026-12-11' },
]

// 调研页验证用的样例数据：拆解历史与灵感收件箱。
const IDEAS = [
  { id: 'idea-1', title: '为什么大厂都在卷「端侧小模型」', stage: 'inbox', createdAt: '2026-12-18T10:00:00Z' },
  { id: 'idea-2', title: 'AI 相册十年演进：从人脸聚类到语义检索', stage: 'inbox', createdAt: '2026-12-16T10:00:00Z' },
  { id: 'idea-3', title: '普通人做副业，为什么总是从「卖课」开始？', stage: 'inbox', createdAt: '2026-12-14T10:00:00Z' },
]
const TEARDOWNS = [
  { id: 'td-1', title: '月入五万的副业，都踩中了这三个点', hook: { kind: '数字冲击型钩子' }, stats: { chars: 3200 }, model: [{}, {}, {}, {}], createdAt: '2026-12-17T09:00:00Z' },
  { id: 'td-2', title: '我把 30 天副业经历写成一条时间线', hook: { kind: '故事悬念型钩子' }, stats: { chars: 2600 }, model: [{}, {}, {}], createdAt: '2026-12-12T09:00:00Z' },
]

function mock(p, body = null) {
  if (p.includes('/posts')) return { posts: POSTS }
  if (p.endsWith('/post') && body && typeof body === 'object' && body.title) return { ok: true, created: true, post: { id: 'post-new', title: String(body.title).slice(0, 60), chars: String(body.body || '').length } }
  if (p.startsWith('/api/luozhi/post?id=note-1')) return {
    post: { id: 'note-1', title: '端侧大模型量化综述', body: '## 一、为什么量化是生死线\n\n- **隐私**：数据不出设备\n- **延迟**：首 token < 300ms\n\n> 内存带宽，而非算力，才是天花板。\n', tags: ['量化'], status: 'draft', chars: 60 },
  }
  if (p.startsWith('/api/luozhi/post')) return { post: { id: 'note-x', title: '空', body: '', tags: [], status: 'draft' } }
  if (p.includes('/agents')) return {
    tasks: [
      { id: 't1', goal: '补写第 4 节', role: 'research', status: 'running', updatedAt: '2026-12-17T12:00:00Z', stages: [{ label: '读原文', state: 'done' }, { label: '改写', state: 'run' }], logs: [{ at: '2026-12-17T11:30:00Z', text: '开始' }] },
    ],
    roles: [
      { id: 'write', label: '墨 · 写作', desc: '长文写作与润色' },
      { id: 'research', label: '星 · 调研', desc: '多源调研与综述' },
      { id: 'image', label: '采 · 配图', desc: '按图位规划生图' },
      { id: 'deck', label: '简 · 讲稿', desc: 'Markdown 转讲稿' },
    ],
  }
  if (p.includes('/deck')) return {
    theme: 'ink', title: '量化综述',
    slides: [
      { kind: 'title', title: '量化综述', subtitle: '引言', tags: ['量化'] },
      { kind: 'bullets', title: '生死线', bullets: ['隐私', '延迟', '成本'] },
      { kind: 'closing', title: '谢谢' },
    ],
    meta: { total: 3, byKind: { title: 1, bullets: 1, closing: 1 }, title: '量化综述' },
    html: ['<section>1</section>', '<section>2</section>', '<section>3</section>'],
  }
  if (p.includes('/images/plan')) return {
    style: 'editorial', title: '量化综述',
    styles: {
      editorial: { label: '编辑插画', desc: '克制的编辑插画' },
      'minimal-flat': { label: '极简矢量', desc: '扁平几何' },
      'warm-film': { label: '胶片人文', desc: '35毫米胶片' },
      'tech-diagram': { label: '科技等轴', desc: '等轴测' },
    },
    slots: [
      { id: 'cover', role: 'cover', ratio: '3:2', anchorHeading: '', prompt: 'P1', caption: '封面' },
      { id: 'inline-1', role: 'inline', ratio: '16:9', anchorHeading: '一节', prompt: 'P2', caption: '插图' },
    ],
  }
  if (p.includes('/video') && body?.op === 'ask') return {
    ok: true,
    answer: '## 回答\nMCP（Model Context Protocol）把模型与外部工具/数据的接入统一成一个协议：Host 里的 Client 通过 `tools/list` 拿到工具清单，模型发出结构化调用后由 Client 执行。它把 M×N 的定制集成变成了 M+N。',
  }
  if (p.includes('/video')) return {
    ok: true,
    video: {
      platform: 'youtube', id: 'dQw4w9WgXcQ', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: '端侧大模型量化：4bit 权重 vs 激活量化的进展',
      author: 'AI 前沿观察', duration: 754,
      transcriptKind: 'subtitle', transcriptChars: 5120,
      summary: '## 一句话总结\n这个视频讲了端侧大模型量化的两条路线：4bit 权重量化和激活量化。\n\n## 核心要点\n- **权重量化**：GPTQ / AWQ / GGUF 三条主流路线，精度损失主要落在特定层。\n- **激活量化**：难点是 outlier 通道，SmoothQuant 是常见解法。\n- **机会点**：端侧部署工具链的空白、垂直场景的小模型微调。\n\n## 适合谁看\n想了解端侧推理与模型压缩的工程师和产品经理。',
      createdAt: '2026-12-20T03:10:00.000Z',
    },
  }
  if (p.includes('/assistant')) return {
    ok: true,
    outline: `## 一、为什么量化是生死线\n\n- **隐私**：数据不出设备，端侧推理天然合规\n- **延迟**：首 token < 300ms 才有交互感\n- **成本**：云端推理按 token 计费，端侧边际成本趋零\n\n## 二、4bit 权重量化的现状\n\n- GPTQ / AWQ / GGUF 三条主流路线的取舍\n- 权重量化后精度损失主要落在哪几层\n\n## 三、激活量化的进展\n\n- 为什么激活值更难压：outlier 通道\n- SmoothQuant 与后续工作的思路\n\n## 四、普通人的机会点\n\n- 端侧部署工具链的空白\n- 垂直场景的小模型微调`,
  }
  if (p.includes('/teardowns')) {
    if (body?.op === 'analyze') return {
      ok: true,
      teardown: { id: 'td-new', title: '月入五万的副业，都踩中了这三个点', hook: { kind: '数字冲击型钩子' }, stats: { chars: 3200 }, model: [{}, {}, {}, {}], createdAt: '2026-12-19T09:00:00Z' },
    }
    if (body?.op === 'create-post') return { ok: true, post: { id: 'p-new', title: '月入五万的副业，都踩中了这三个点' } }
    return { teardowns: TEARDOWNS }
  }
  if (p.includes('/ideas')) {
    if (body?.op === 'promote') return { ok: true, post: { id: 'p-idea', title: '为什么大厂都在卷「端侧小模型」' } }
    return { ideas: IDEAS }
  }
  return {}
}

http.createServer((req, res) => {
  const p = decodeURIComponent((req.url ?? '/').split('?')[0])
  if (p.startsWith('/api/luozhi')) {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      let body = null
      try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null } catch { /* 非 JSON 请求体 */ }
      res.writeHead(200, { 'content-type': 'application/json' })
      const payload = JSON.stringify(mock(p, body))
      // 视频总结在真实环境要跑十几秒；验证时延迟一点，才能模拟「切走再回来接上任务」。
      if (p.includes('/video')) setTimeout(() => res.end(payload), 1500)
      else res.end(payload)
    })
    return
  }
  const rel = p.replace(/^\/+/, '')
  const clean = p.startsWith('/src/') ? rel : (rel === '' ? 'verify-host.html' : rel)
  const file = path.join(repo, clean)
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(`nf: ${p}`); return }
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'text/plain' })
    res.end(data)
  })
}).listen(41903, '127.0.0.1', () => console.log('verify server on http://127.0.0.1:41903'))

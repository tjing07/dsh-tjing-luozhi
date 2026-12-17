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

function mock(p) {
  if (p.includes('/posts')) return { posts: POSTS }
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
  if (p.includes('/ideas')) return { ideas: [] }
  if (p.includes('/teardowns')) return { teardowns: [] }
  return {}
}

http.createServer((req, res) => {
  const p = decodeURIComponent((req.url ?? '/').split('?')[0])
  if (p.startsWith('/api/luozhi')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(mock(p)))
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

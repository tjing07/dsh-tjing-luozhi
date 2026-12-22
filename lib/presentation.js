// Host operations shared by the authenticated panel and the luozhi tool.
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isLlmConfigured } from './ai-assistant.js'
import { generateOutline } from './deck-writer.js'
import { checkedSlides, DESIGNS, slideScene, vectorElements } from './slide-design.js'
import { escapeHtml } from './markdown.js'
import { libraryRoot, readPost } from './store.js'
import { BLOCK_TYPES, PALETTES, checkedReport, renderReportHtml } from './report.js'

export const FORMAT_TYPES = {
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  html: 'text/html; charset=utf-8',
}
export const presentationOptions = () => ({ ai: isLlmConfigured(), themes: Object.keys(DESIGNS) })
export const reportOptions = () => ({ ai: isLlmConfigured(), palettes: Object.keys(PALETTES), blocks: BLOCK_TYPES })
function designId(value = 'orbit') {
  if (typeof value !== 'string' || !Object.hasOwn(DESIGNS, value)) throw new Error('请重新选择演示模板。')
  return value
}

export async function planPresentation(input, deps = {}) {
  const theme = designId(input.design)
  const id = input.id || ''
  const post = id ? await readPost(id).catch(() => { throw new Error('参考文稿不可用，请重新选择，或直接输入要求。') }) : null
  const result = await generateOutline({
    post, theme: DESIGNS[theme].name, mode: input.mode ?? 'local', pages: input.pages,
    prompt: input.prompt, audience: input.audience, purpose: input.purpose, density: input.density, duration: input.duration,
  }, deps)
  return { slides: checkedSlides(result.slides), design: theme, mode: result.mode, warning: result.warning || '' }
}

function offlineHtml(slides, scenes) {
  const pages = scenes.map((scene, i) => {
    const shapes = vectorElements(scene).map(([tag, props, value]) => {
      // Tag, attribute names and geometry are all internal constants. Text is
      // the only user-controlled part, and is never interpolated into script.
      const attrs = Object.entries(props).map(([name, v]) => `${name.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${escapeHtml(v)}"`).join(' ')
      return `<${tag} ${attrs}>${escapeHtml(value ?? '')}</${tag}>`
    }).join('')
    return `<section aria-label="${i+1}"><svg viewBox="0 0 960 540" xmlns="http://www.w3.org/2000/svg">${shapes}</svg></section>`
  }).join('\n')
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'">
<title>${escapeHtml(slides[0].title)}</title><style>
*{box-sizing:border-box}body{margin:0;background:#18191d;color:#fff;font:14px system-ui}
main{height:calc(100dvh - 54px);display:grid;place-items:center}section{width:min(100vw, (100dvh - 54px)*16/9);aspect-ratio:16/9}svg{width:100%;display:block}
nav{display:flex;gap:18px;align-items:center;height:54px;justify-content:center}button{padding:8px 14px;background:#31343d;border:0;color:inherit;font:inherit;border-radius:6px;cursor:pointer}button:disabled{opacity:.5}
@page{size:13.333333in 7.5in;margin:0}@media print{nav{display:none}main{height:auto;display:block}section,section[hidden]{display:block;width:100%;break-after:page}section:last-child{break-after:auto}}
</style></head><body><main>${pages}</main><nav><button id="prev">上一页</button><output></output><button id="next">下一页</button><button id="full">全屏</button></nav>
<script>const pages=[...document.querySelectorAll('section')],prev=document.querySelector('#prev'),next=document.querySelector('#next');let n=0;
function show(k){n=Math.max(0,Math.min(pages.length-1,k));pages.forEach((s,i)=>s.hidden=i!==n);prev.disabled=n===0;next.disabled=n===pages.length-1;document.querySelector('output').value=(n+1)+' / '+pages.length}
prev.onclick=()=>show(n-1);next.onclick=()=>show(n+1);document.querySelector('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.();
document.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='PageDown')show(n+1);if(e.key==='ArrowLeft'||e.key==='PageUp')show(n-1)});show(0)</script></body></html>`
}

const hex = css => css.slice(1)
const inch = pt => pt/72
async function powerPoint(slides, scenes) {
  const { default: PptxGenJS } = await import('pptxgenjs')
  const doc = new PptxGenJS()
  doc.layout = 'LAYOUT_WIDE'
  doc.author = '落纸'
  doc.title = slides[0].title
  doc.theme = { headFontFace: 'Microsoft YaHei', bodyFontFace: 'Microsoft YaHei', lang: 'zh-CN' }
  scenes.forEach((scene, index) => {
    const slide = doc.addSlide()
    slide.background = { color: hex(scene.background) }
    for (const el of scene.elements) {
      const box = { x: inch(el.x), y: inch(el.y), w: inch(el.w), h: inch(el.h) }
      if (el.type === 'text') {
        slide.addText(el.lines.join('\n'), {
          ...box, margin: 0, fontFace: el.serif ? 'Noto Serif SC' : 'Microsoft YaHei', fontSize: el.size,
          bold: el.bold, color: hex(el.color), wrap: false, lang: 'zh-CN', valign: 'middle', align: el.align,
          paraSpaceAfter: 0, paraSpaceBefore: 0, lineSpacing: el.step, charSpacing: 0,
        })
      } else {
        if (el.type === 'polygon') {
          const xs = el.points.map(p=>p[0]), ys = el.points.map(p=>p[1])
          const x = Math.min(...xs), y = Math.min(...ys)
          Object.assign(box, { x:inch(x), y:inch(y), w:inch(Math.max(...xs)-x), h:inch(Math.max(...ys)-y),
            points: [...el.points.map(([a,b]) => ({ x:inch(a-x), y:inch(b-y) })), {close:true}] })
        }
        slide.addShape(el.type === 'polygon' ? doc.ShapeType.custGeom : doc.ShapeType[el.type], {
          ...box, rotate: el.rotate || 0,
          fill: el.fill ? { color: hex(el.fill) } : { type: 'none' },
          line: el.stroke ? { color: hex(el.stroke), width: el.weight } : { type: 'none' },
        })
      }
    }
    if (slides[index].notes) slide.addNotes(slides[index].notes)
  })
  return doc.write({ outputType: 'nodebuffer', compression: true })
}

export async function presentationBytes({ slides: raw, design, format = 'pptx' }) {
  const slides = checkedSlides(raw)
  const theme = designId(design)
  const scenes = slides.map((slide,i)=>slideScene(slide,theme,i,slides.length,slides[0].title))
  if (format === 'pptx') return powerPoint(slides, scenes)
  if (format === 'html') return Buffer.from(offlineHtml(slides,scenes),'utf8')
  throw new Error('导出格式仅支持 PPTX 或 HTML。')
}

/** 讲解稿：独立成稿的长文档 HTML（左侧目录、右侧正文），不是幻灯片的翻版。 */
export async function reportBytes({ report, palette = 'teal' }) {
  return Buffer.from(renderReportHtml(checkedReport(report), { palette }), 'utf8')
}

async function exportDir() {
  const dir = join(libraryRoot(), 'presentations')
  await mkdir(dir, { recursive: true })
  const stat = await lstat(dir)
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('演示文稿目录不是本地普通目录。')
  return dir
}

export async function savePresentation({ slides, design, format = 'pptx' }) {
  const bytes = await presentationBytes({ slides, design, format })
  const id = `${randomUUID()}.${format}`
  const name = `${slides[0].title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').trim() || '演示文稿'}.${format}`
  const path = join(await exportDir(), id)
  await writeFile(path, bytes, {flag:'wx', mode:0o600})
  return { id, name, path, format, total: slides.length }
}

export async function saveReport({ report, palette = 'teal' }) {
  const doc = checkedReport(report)
  const bytes = Buffer.from(renderReportHtml(doc, { palette }), 'utf8')
  const id = `${randomUUID()}.report.html`
  const name = `${doc.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').trim() || '讲解稿'}.html`
  const path = join(await exportDir(), id)
  await writeFile(path, bytes, {flag:'wx', mode:0o600})
  return { id, name, path, format:'report', total: doc.sections.length, palette: PALETTES[palette] ? palette : 'teal' }
}

export async function presentationFile(id, head = false) {
  if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\.(?:pptx|html|report\.html)$/.test(id || '')) throw new Error('文件名不正确。')
  const dir = join(libraryRoot(), 'presentations')
  const file = join(dir, id)
  if (!(await lstat(dir)).isDirectory() || !(await lstat(file)).isFile()) throw new Error('导出文件不存在。')
  const ext = id.endsWith('.report.html') ? 'html' : id.split('.').pop()
  return new Response(head ? null : await readFile(file), { headers: {
    'content-type': FORMAT_TYPES[ext], 'content-disposition': 'attachment', 'cache-control':'no-store',
    'x-content-type-options':'nosniff', 'content-security-policy':'sandbox',
  } })
}

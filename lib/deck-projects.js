// Presentations have their own lifecycle. A project contains a brief and/or
// editable slides. No post lookup, model access or export is needed to use it.
import { lstat, mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { libraryRoot } from './store.js'
import { checkedSlides, DESIGNS, LAYOUTS } from './slide-design.js'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const maxSize = 512 * 1024
const conflict = '这份演示已在别处修改，请重新打开或另存副本。'
function fail(message, status=400) { throw Object.assign(new Error(message), { status }) }
function idOf(value) {
  if (typeof value !== 'string' || !uuid.test(value)) fail('无效的演示项目编号。')
  return value
}
function str(input, max=4096, fallback='') {
  if (input === undefined) return fallback
  if (typeof input !== 'string' || input.length>2*max || [...input].length>max) fail(`演示文稿字段格式错误或超过 ${max} 字。`)
  return input
}
function pick(input, choices) {
  if (input===undefined) return choices[0]
  if (!choices.includes(input)) fail('无法识别的演示设置。')
  return input
}
function int(value,min,max) {
  if (!Number.isSafeInteger(value) || value<min || value>max) fail('页码、页数或时长不正确。')
  return value
}
function normalize(d) {
  if (!d || typeof d!=='object'||Array.isArray(d)) fail('缺少演示草稿。')
  const raw=d.slides ?? []
  if(!Array.isArray(raw) || (raw.length && (raw.length<3 || raw.length>12))) fail('页数须为 3–12 页。')
  // A user may be midway through replacing a required title or pasting long
  // notes. Preserve intermediate text; preview/export have stricter limits.
  const slides=raw.map((s,i)=>{
    const kind=s?.kind, items=s?.items ?? []
    if (typeof kind!=='string'||!Object.hasOwn(LAYOUTS,kind)||(kind==='cover')!==(i===0)||(kind==='closing')!==(i===raw.length-1)) fail('版式或页面顺序不正确。')
    const sizes={cover:[0],closing:[0],statement:[0],columns:[2,3],compare:[2],process:[2,3],metric:[1,2,3]}
    if(!Array.isArray(items)||!sizes[kind].includes(items.length)) fail('要点与版式不符。')
    return {kind,title:str(s.title),subtitle:str(s.subtitle),items:items.map(it=>({label:str(it?.label),detail:str(it?.detail)})),notes:str(s.notes)}
  })
  const draft={
    name:str(d.name,100), prompt:str(d.prompt,3000), material:str(d.material,3000), id:str(d.id,64),
    purpose:str(d.purpose,120,'主题分享'), audience:str(d.audience,120), duration:int(d.duration??0,0,120),
    density:pick(d.density,['regular','concise']), mode:pick(d.mode,['ai','local']), design:pick(d.design,Object.keys(DESIGNS)),
    pages:int(d.pages??(slides.length||6),3,12), explicitPages:d.explicitPages===true,
    step:pick(d.step??(slides.length?'outline':'brief'),['brief','outline','preview']),
    active:int(d.active??0,0,Math.max(0,slides.length-1)),slides,warning:str(d.warning,1000),origin:pick(d.origin,['','ai','sample','local','blank']),
  }
  if (draft.id && !/^[a-z0-9][a-z0-9-]{0,63}$/.test(draft.id)) fail('参考文稿编号无效。')
  if (!slides.length && (!draft.prompt.trim()&&!draft.material.trim()&&!draft.name.trim() || draft.step!=='brief')) fail('请先输入主题或创建幻灯片。')
  if (draft.step==='preview') checkedSlides(slides)
  if (Buffer.byteLength(JSON.stringify(draft))>maxSize-2048) fail('草稿过大，请缩短文字。')
  return draft
}

function summary({projectId, revision, updated, draft}) {
  const {slides,design,step}=draft
  const name=draft.name.trim() || slides[0]?.title.trim() || draft.prompt.trim() || draft.material.trim() || '未命名演示'
  // Never expose speaker notes or source material in the index.
  const title=[...name.split('\n')[0]].slice(0,100).join('')
  const cover=slides.length ? {kind:'cover',title:slides[0].title.slice(0,80),subtitle:slides[0].subtitle.slice(0,145)} : null
  return {projectId,revision,updated,title,design,step,total:slides.length,cover}
}
const root = () => join(libraryRoot(),'deck-projects')
async function checkDirectory(path,create) {
  if (create) await mkdir(path,{recursive:true,mode:0o700})
  try { if (!(await lstat(path)).isDirectory()) fail('演示目录不是普通目录。'); return true }
  catch (e) { if (!create && e.code==='ENOENT') return false; throw e }
}
async function fetchRecord(projectId) {
  const path=join(root(),idOf(projectId)+'.json')
  if(!await checkDirectory(root(),false)) return null
  const stat=await lstat(path).catch(e=>{if(e.code==='ENOENT')return null;throw e})
  if(!stat)return null
  if(!stat.isFile() || stat.size>maxSize)fail('演示项目不可读取。')
  try {
    const r=JSON.parse(await readFile(path,'utf8'))
    if (r.version!==1 || r.projectId!==projectId || !Number.isSafeInteger(r.revision) || r.revision<=0 || typeof r.updated!=='string'||Number.isNaN(Date.parse(r.updated))) fail('项目格式错误。')
    return {projectId,revision:r.revision,updated:r.updated,draft:normalize(r.draft)}
  } catch { fail('演示文件损坏或版本不支持，未覆盖原文件。',422) }
}
export async function listDeckProjects() {
  if(!await checkDirectory(root(),false)) return []
  const projects=[]
  for(const entry of await readdir(root(),{withFileTypes:true})) {
    if(!entry.isFile()||!entry.name.endsWith('.json')||!uuid.test(entry.name.slice(0,-5)))continue
    const record=await fetchRecord(entry.name.slice(0,-5)).catch(()=>null)
    if(record)projects.push(summary(record))
  }
  return projects.sort((a,b)=>b.updated.localeCompare(a.updated))
}
export async function readDeckProject(projectId) {
  const record=await fetchRecord(projectId)
  if(!record)fail('演示已移走或不存在。',404)
  return {...summary(record),draft:record.draft}
}

// UI and tool writes share one Host. Serialize compare-and-swap for each id;
// rename complete records only, so an interrupted write cannot corrupt one.
const writers=new Map()
function serial(id,work) {
  const promise=(writers.get(id)??Promise.resolve()).catch(()=>{}).then(work)
  writers.set(id,promise)
  return promise.finally(()=>{if(writers.get(id)===promise)writers.delete(id)})
}
export async function saveDeckProject({projectId=randomUUID(),revision=0,draft}) {
  const clean=normalize(draft)
  return serial(idOf(projectId),async()=>{
    const current=await fetchRecord(projectId)
    if(!current && revision!==0) fail('演示已移走或不存在。',404)
    if(current && JSON.stringify(current.draft)===JSON.stringify(clean)) return {...summary(current),draft:clean}
    if(current && revision!==current.revision) fail(conflict,409)
    const record={version:1,projectId,revision:revision+1,updated:new Date().toISOString(),draft:clean}
    await checkDirectory(root(),true)
    const tmp=join(root(),randomUUID()+'.tmp')
    try {
      await writeFile(tmp,JSON.stringify(record),{flag:'wx',mode:0o600})
      await rename(tmp,join(root(),projectId+'.json'))
    } catch { await unlink(tmp).catch(()=>{}); fail('保存演示失败，请检查本机磁盘和目录权限。',500) }
    return {...summary(record),draft:clean}
  })
}
export async function trashDeckProject({projectId,revision}) {
  return serial(idOf(projectId),async()=>{
    const current=await readDeckProject(projectId)
    if(revision!==current.revision) fail(conflict,409)
    const backup=join(root(),'trash')
    await checkDirectory(backup,true)
    await rename(join(root(),projectId+'.json'),join(backup,`${projectId}-${randomUUID()}.json`))
    return {projectId,trashed:true}
  })
}

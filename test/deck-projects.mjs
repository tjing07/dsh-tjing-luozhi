import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { SAMPLE } from '../src/modules/deck-copy.js'
import { createDeckSession, pendingDecks, resumeDraft } from '../src/modules/deck-session.js'

assert.equal(resumeDraft({step:'brief',slides:SAMPLE}).step,'outline','saved slides resume in the editor')
assert.equal(resumeDraft({step:'brief',slides:[]}).step,'brief')
assert.equal(resumeDraft({step:'preview',slides:SAMPLE}).step,'preview')

const dir=await mkdtemp(join(tmpdir(),'luozhi-independent-'))
process.env.LUOZHI_HOME=dir
process.env.LUOZHI_POSTS=join(dir,'absent')
process.env.LUOZHI_CONFIG=join(dir,'absent-settings.json')
const {handleRequest}=await import('../lib/api.js')
const {apply}=await import('../index.js')
const {saveDeckProject,readDeckProject,listDeckProjects}=await import('../lib/deck-projects.js')
const base='http://127.0.0.1:43104'
async function call(path,body) {
  const response=await handleRequest(new Request(base+'/api/luozhi'+path,{
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
    headers:{host:'127.0.0.1:43104',origin:base,'x-luozhi-request':'1','content-type':'application/json'},
  }))
  const result=await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error),{status:response.status})
  return result
}
const storage={
  map:new Map(),get length(){return this.map.size},key(i){return [...this.map.keys()][i]},
  getItem(key){return this.map.get(key)},setItem(key,value){this.map.set(key,value)},removeItem(key){this.map.delete(key)},
}
try {
  let tool
  apply({tools:{register:d=>{tool=d;return()=>{}}},effect:f=>f(),get:()=>undefined},{postsRoot:process.env.LUOZHI_POSTS})
  const agent=(op,input)=>tool.execute({action:'deck',op,...input}).then(r=>r.data)
  assert.deepEqual((await call('/deck/projects')).projects,[])
  assert.deepEqual(await readdir(dir),[])
  for(const id of ['../escape','null','a',randomUUID()+'.json'])await assert.rejects(readDeckProject(id),/编号/)
  for(const draft of [{}, {slides:[SAMPLE[0]]},{prompt:'a',id:'../oops'},{prompt:'a',active:1},{prompt:'b',design:'constructor'}])await assert.rejects(saveDeckProject({draft}))
  const draft={prompt:'讲清楚手机相册的检索原理',duration:5,audience:'大学生',step:'brief',result:{path:'private'},privateKey:'no'}
  const first=await agent('save',{draft})
  assert.equal(first.revision,1)
  assert.ok(!first.draft.result&&!first.draft.privateKey)
  const {projectId}=first
  assert.equal((await call('/deck/project?projectId='+projectId)).project.draft.prompt,draft.prompt)
  const edited={...first.draft,slides:SAMPLE,step:'preview',origin:'ai',active:2}
  const {project}=await call('/deck/project',{projectId,revision:1,draft:edited})
  assert.equal(project.revision,2)
  assert.deepEqual((await agent('read',{projectId})).draft,edited)
  const listed=(await agent('list')).projects
  assert.equal(listed[0].title,SAMPLE[0].title)
  assert.doesNotMatch(JSON.stringify(listed),/notes|privateKey|大学生/)
  const ppt=await agent('export',{projectId})
  assert.equal((await readFile(ppt.path)).subarray(0,2).toString(),'PK')
  const partial=structuredClone(edited)
  partial.step='outline';partial.slides[2].title='';partial.slides[0].subtitle='段'.repeat(72)
  const result=await saveDeckProject({projectId,revision:2,draft:partial})
  assert.deepEqual(result.draft.slides,partial.slides)
  assert.equal((await saveDeckProject({projectId,revision:2,draft:partial})).revision,3)
  await assert.rejects(call('/deck/project',{projectId,revision:1,draft:edited}),e=>e.status===409)
  const race=await Promise.allSettled(['one','two'].map(name=>saveDeckProject({projectId,revision:3,draft:{...partial,name}})))
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
  assert.equal(race.find(r=>r.status==='rejected').reason.status,409)
  assert.equal((await readDeckProject(projectId)).revision,4)
  await assert.rejects(agent('trash',{projectId,revision:1}),e=>e.status===409)
  await call('/deck/trash',{projectId,revision:4})
  assert.equal((await readdir(join(dir,'deck-projects','trash'))).length,1)
  await assert.rejects(readDeckProject(projectId),e=>e.status===404)
  await assert.rejects(saveDeckProject({projectId,revision:4,draft:edited}),e=>e.status===404)
  assert.ok((await readFile(ppt.path)).length>20000)

  const writes=[]
  let release
  const slow=new Promise(resolve=>{release=resolve})
  const editor=createDeckSession({post:async(path,body)=>{
    writes.push(body.revision)
    if(writes.length===1)await slow
    return call(path,body)
  }},storage)
  editor.edit({prompt:'首次输入'})
  const pending=editor.flush()
  editor.edit({prompt:'保存时的追加文字'})
  assert.equal(pendingDecks(storage)[0].draft.prompt,'保存时的追加文字')
  release();assert.equal(await pending,true)
  assert.deepEqual(writes,[0,1]);assert.equal(editor.state,'synced');assert.equal(storage.length,0)
  const last=await readDeckProject(editor.projectId)
  assert.equal(last.draft.prompt,'保存时的追加文字')
  const other=createDeckSession({post:call},storage,last)
  editor.edit({prompt:'新版本'}); await editor.flush()
  other.edit({prompt:'旧窗口编辑'});assert.equal(await other.flush(),false);assert.equal(other.state,'conflict')
  assert.equal(await other.fork(),true)
  assert.equal(storage.length,0)
  assert.notEqual(other.projectId,editor.projectId)
  assert.equal((await readDeckProject(other.projectId)).draft.prompt,'旧窗口编辑')
  assert.equal((await readDeckProject(editor.projectId)).draft.prompt,'新版本')
  const unconnected=createDeckSession({post:async()=>{throw new Error('offline')}},storage)
  unconnected.edit({prompt:'断线时尚未同步的演示'})
  assert.equal(await unconnected.flush(),false);assert.equal(unconnected.state,'failed')
  assert.equal(pendingDecks(storage)[0].draft.prompt,unconnected.data.prompt)
  const corrupt=randomUUID()
  await writeFile(join(dir,'deck-projects',corrupt+'.json'),'invalid')
  await assert.rejects(saveDeckProject({projectId:corrupt,draft}),e=>e.status===422)
  assert.equal((await listDeckProjects()).length,2)
  assert.ok(!(await readdir(dir)).includes('absent'))
  console.log('独立演示库通过：无文稿、跨入口读写、断线、并发与冲突另存、排练草稿、导出和回收备份')
} finally {await rm(dir,{recursive:true,force:true})}

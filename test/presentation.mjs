import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import JSZip from 'jszip'
import { SAMPLE } from '../src/modules/deck-copy.js'
import { checkedSlides, DESIGNS } from '../lib/slide-design.js'
const dir=await mkdtemp(join(tmpdir(),'luozhi-ppt-'))
process.env.LUOZHI_HOME=dir
process.env.LUOZHI_POSTS=join(dir,'posts')
process.env.LUOZHI_CONFIG=join(dir,'settings.json')
const { handleRequest } = await import('../lib/api.js')
const { presentationBytes } = await import('../lib/presentation.js')
const { createPost, readPost } = await import('../lib/store.js')
const { apply } = await import('../index.js')
const host='127.0.0.1:54112'
const root=`http://${host}/api/luozhi/deck/`
const call=(route,payload,headers={},method=payload?'POST':'GET')=>handleRequest(new Request(root+route,{
  method,headers:{host,origin:`http://${host}`,'x-luozhi-request':'1','content-type':'application/json',...headers},
  body:payload?JSON.stringify(payload):undefined,
}))
try {
  let tool
  apply({tools:{register:d=>{tool=d;return()=>{}}},effect:f=>f(),get:()=>undefined},{postsRoot:process.env.LUOZHI_POSTS})
  assert.ok(tool.parameters.properties.action.enum.includes('deck'))
  const options=await (await call('options')).json()
  assert.deepEqual(options,{ai:false,themes:Object.keys(DESIGNS)})
  assert.deepEqual((await tool.execute({action:'deck',op:'options'})).data,options)
  assert.equal((await call('outline',{mode:'ai',prompt:'如何帮助新同学'})).status,400)
  assert.equal((await call('outline',{mode:'local',id:'missing'})).status,400)
  for(const route of ['outline','export','revise','project','trash']) {
    assert.equal((await call(route,{}, {origin:'https://other.invalid'})).status,403)
    assert.equal((await call(route,{}, {'x-luozhi-request':''})).status,403)
  }
  const source = await createPost({title:'测试交接',markdown:'## 好的\n\n啊\n\n纸质清单分散，交接工单容易遗漏。\n\n## 前后对比\n\n- 旧流程：交班人抄写纸单。\n- 新流程：接班人核对同一份记录。\n\n建议先在北库试点。'})
  const args={mode:'local',id:source.id,design:'imprint',pages:6}
  const plan=await (await call('outline',args)).json()
  assert.ok(plan.ok && plan.slides.length>=3 && plan.mode==='local')
  assert.doesNotMatch(JSON.stringify(plan),/好的|##|\bTLDR\b/)
  const agent=await tool.execute({action:'deck',op:'outline',...args})
  assert.deepEqual(agent.data.slides,plan.slides)
  const slides=structuredClone(SAMPLE)
  slides[0].title='确认后的试点计划'
  slides[2].items[0].detail='修改后：保留本地索引'
  slides[2].notes='演讲者私有笔记 ** & <测试>，不写入投影。'
  slides.splice(-1,0,{kind:'metric',title:'试点的结果',subtitle:'仅限样本',items:[{label:'42%',detail:'练习用数值'}],notes:'示例不作为实际业绩'})
  const out=await call('export',{slides,design:'orbit',format:'pptx'})
  assert.equal(out.status,200)
  const file=await out.json()
  assert.equal(file.name,'确认后的试点计划.pptx')
  assert.equal(file.total,slides.length)
  assert.equal(file.path,undefined,'browser exports must not expose local paths')
  const bytes=await readFile(join(dir,'presentations',file.id))
  const zip=await JSZip.loadAsync(bytes,{checkCRC32:true})
  const xml=path=>zip.file(path).async('string')
  assert.equal(zip.file(/^ppt\/slides\/slide\d+\.xml$/).length,slides.length)
  assert.match(await xml('ppt/presentation.xml'),/cx="12192000" cy="6858000"/)
  assert.match(await xml('ppt/slides/slide1.xml'),/prst="ellipse"/)
  assert.match(await xml('ppt/slides/slide1.xml'),/<a:t>确认后的试点计划<\/a:t>/)
  assert.match(await xml('ppt/slides/slide3.xml'),/保留本地索引/)
  assert.doesNotMatch(await xml('ppt/slides/slide3.xml'),/私有笔记/)
  assert.match(await xml('ppt/notesSlides/notesSlide3.xml'),/演讲者私有笔记/)
  assert.match(await xml('ppt/slides/slide6.xml'),/42%/)
  const response=await call('file?id='+file.id)
  assert.match(response.headers.get('content-type'),/presentationml/)
  assert.equal(response.headers.get('content-disposition'),'attachment')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes)
  assert.equal((await call('file?id='+file.id,undefined,{},'HEAD')).body,null)
  for(const id of ['../settings.json','bad.pptx','',file.id+'/../post.md'])assert.equal((await call('file?id='+encodeURIComponent(id))).status,404)
  const toolFile=await tool.execute({action:'deck',op:'export',slides,design:'landscape',format:'pptx'})
  assert.ok(toolFile.ok && toolFile.data.total===file.total && toolFile.data.path!==file.path)
  assert.ok((await readFile(toolFile.data.path)).length>10000)
  assert.equal((await readPost(source.id)).body,source.body)
  slides[0].title='</text><script>inject()'
  const html=await (await call('export',{slides,design:'prism',format:'html'})).json()
  const doc=await readFile(join(dir,'presentations',html.id),'utf8')
  assert.match(doc,/&lt;script&gt;inject/)
  assert.doesNotMatch(doc,/<script>inject|私有笔记|<iframe/)
  assert.equal((doc.match(/<section /g)||[]).length,slides.length)
  assert.match(doc,/fill="#D8F65C"/)
  assert.match(doc,/ArrowRight/)
  assert.equal((await call('export',{format:'pptx',slides:[]})).status,400)
  assert.equal((await call('export',{format:'pptx',slides,design:'__proto__'})).status,400)
  await assert.rejects(presentationBytes({format:'../test',slides}),/格式/)
  for (const changes of [{title:' '},{kind:'compare'},{title:'长'.repeat(31)},{items:[{}]}]) assert.throws(()=>checkedSlides([{...slides[0],...changes},...slides.slice(1)]),/第 1 页/)
  assert.equal((await readdir(join(dir,'presentations'))).length,3)
  console.log('presentation passed: API + tool parity, real PPTX text, shapes, notes, HTML, input guards and download')
} finally {
  await rm(dir,{recursive:true,force:true})
}

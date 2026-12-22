import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createSettings, settingsDictionary } from '../src/preferences.js'
import { modelName } from '../src/model-preferences.js'
import { filterFontGroups } from '../src/font-catalog.js'
import { applyAppearance, readAppearance, storeAppearance, readEditorWidth, editorWidth, DEFAULT_EDITOR_WIDTH, MAX_EDITOR_WIDTH, MIN_EDITOR_WIDTH, UI_FONTS, uiStyles } from '../src/appearance.js'
import { SKINS, SKIN_TOKENS } from '../src/design-tokens.js'
import { APP_CSS } from '../src/app.js'
import { WRITE_CSS } from '../src/modules/write.js'
import { DECK_CSS } from '../src/modules/deck-css.js'
import { RESEARCH_CSS } from '../src/modules/research.js'
import { AGENTS_CSS } from '../src/modules/agents.js'
import { GALLERY_CSS } from '../src/modules/gallery.js'

const values=new Map([['luozhi.skin','study']])
const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}
assert.deepEqual(readAppearance(storage),{skin:'study',font:'theme',size:14})
const prefs={skin:'warm',font:'Noto Serif SC',size:18}
const routes={magpie:{model:'gateway/team/model-1'},direct:{model:'org/model-2'}}
assert.equal(modelName({...routes,route:'magpie'}),'model-1')
assert.equal(modelName({...routes,route:'direct'}),'org/model-2')
assert.equal(routes.magpie.model,'gateway/team/model-1')
assert.equal(editorWidth(undefined),DEFAULT_EDITOR_WIDTH)
assert.equal(editorWidth(10),MIN_EDITOR_WIDTH)
assert.equal(editorWidth(10000),MAX_EDITOR_WIDTH)
assert.equal(editorWidth(NaN),DEFAULT_EDITOR_WIDTH)
assert.equal(readEditorWidth({getItem:()=>null}),DEFAULT_EDITOR_WIDTH)
assert.equal(readEditorWidth({getItem:()=> '960'}),960)
assert.equal(readEditorWidth({getItem:()=>{throw Error('blocked')}}),DEFAULT_EDITOR_WIDTH)
const allFonts=filterFontGroups('').flatMap(group=>group.ids)
assert.equal(allFonts.length,Object.keys(UI_FONTS).length)
assert.ok(allFonts.length>=25)
assert.equal(new Set(allFonts).size,allFonts.length)
assert.deepEqual(filterFontGroups(' 楷体 ')[0].ids,['KaiTi','STKaiti'])
assert.equal(filterFontGroups('楷体','en').length,0)
assert.deepEqual(filterFontGroups('JetBrains')[0].ids,['JetBrains Mono'])
assert.equal(filterFontGroups('unlisted-needle').length,0)
assert.ok(Object.keys(UI_FONTS).every(id=>id==='theme'||allFonts.includes(id)))
assert.ok(storeAppearance(storage,prefs))
assert.deepEqual(readAppearance(storage),prefs)
assert.equal(storeAppearance(null,prefs),false)
values.set('luozhi.uiType','{"size":99,"font":"constructor"}')
assert.deepEqual(readAppearance(storage),{skin:'warm',font:'theme',size:14})
values.set('luozhi.uiType','bad JSON')
assert.equal(readAppearance(storage).size,14)
const props=new Map(),root={style:{setProperty:(k,v)=>props.set(k,v)},dataset:{}}
for (const skin of Object.keys(SKINS)) for (const mode of ['light','dark']) {
  applyAppearance(root,{...prefs,skin},mode)
  assert.equal(props.get('--lz-ui-font'),UI_FONTS[prefs.font])
  assert.equal(props.get('--lz-ui-size'),'18px')
  assert.equal(props.get('--lz-editor-width'),`${DEFAULT_EDITOR_WIDTH}px`)
  assert.equal(props.get('--lz-content-font'),UI_FONTS[prefs.font])
  applyAppearance(root,{...prefs,skin,font:'theme'},mode)
  assert.equal(props.get('--lz-ui-font'),SKIN_TOKENS[skin][mode].uiFont)
  assert.equal(props.get('--lz-content-font'),SKIN_TOKENS[skin][mode].contentFont)
}
for (const css of [APP_CSS,WRITE_CSS,DECK_CSS,RESEARCH_CSS,AGENTS_CSS,GALLERY_CSS]) assert.match(css,/--lz-ui-scale/)
assert.equal(uiStyles('width:12px;font-size:13.5px;line-height:1.5'), 'width:12px;font-size:calc(13.5px * var(--lz-ui-scale,1));line-height:1.5')
assert.match(WRITE_CSS,/font-size:var\(--lz-content-size\)/)
assert.match(WRITE_CSS,/width:min\(calc\(var\(--lz-editor-width/)
assert.doesNotMatch(WRITE_CSS,/max-width:690px/)
assert.match(APP_CSS,/\.lz-home-note\{[^}]*border:0/)
for(const lang of ['zh','en']) {
  const {Settings}=createSettings(React,{translate:key=>settingsDictionary[lang][key]})
  const html=renderToStaticMarkup(React.createElement(Settings,{prefs,persisted:true}))
  assert.equal((html.match(/class="lz-skin-opt"/g)||[]).length,6)
  assert.match(html,/<dialog/)
  assert.match(html,/18 px/)
  assert.ok(!html.includes('class="ls-preview"'))
  assert.match(html,/LLM/)
  assert.ok(html.includes(settingsDictionary[lang]['prefs.models']))
  assert.ok(!html.includes(settingsDictionary[lang]['prefs.image']))
  assert.doesNotMatch(html,/文本模型 · LLM|Text model · LLM/)
  assert.doesNotMatch(html,/ls-current|当前模型|Current model/)
  assert.ok(html.includes('class="ls-picker"'))
  assert.ok(html.includes(`data-font="${prefs.font}"`))
  assert.doesNotMatch(html,/apiKey|prefs\./)
}

const dir=await mkdtemp(join(tmpdir(),'luozhi-preferences-'))
process.env.LUOZHI_HOME=dir
process.env.LUOZHI_CONFIG=join(dir,'settings.json')
process.env.LUOZHI_POSTS=join(dir,'posts')
const realFetch=globalThis.fetch
try {
  const {saveConfig,readConfig}=await import('../lib/config.js')
  const {handleRequest}=await import('../lib/api.js')
  const {listModels,selectModel}=await import('../lib/model-settings.js')
  const {chatComplete}=await import('../lib/ai-assistant.js')
  const {apply}=await import('../index.js')
  let tool
  apply({tools:{register:d=>{tool=d;return()=>{}}},effect:fn=>fn(),get:()=>undefined})
  const run=(op,model)=>tool.execute({action:'settings',op,model})
  const host='127.0.0.1:34567',base='http://'+host
  const request=(body,headers={},route='model')=>handleRequest(new Request(base+'/api/luozhi/settings/'+route,{
    method:body?'POST':'GET',headers:{host,origin:base,'content-type':'application/json','x-luozhi-request':'1',...headers},body:body?JSON.stringify(body):undefined,
  }))
  assert.equal((await (await request()).json()).llm.configured,false)
  await assert.rejects(selectModel('llm','not-enabled'),/未启用/)
  const connect=endpoint=>request({op:'connect-local',endpoint,model:'example/local'})
  for(const bad of ['https://example.org','http://127.0.0.1.example.org/v1','http://user:secret@localhost','http://localhost/v1?key=test','file:///etc'])assert.equal((await connect(bad)).status,400)
  assert.equal((await (await connect('http://localhost:3333/v1/')).json()).llm.model,'example/local')
  assert.equal((await connect('http://localhost:4444/v1')).status,400)
  assert.equal(readConfig().llm.endpoint,'http://localhost:3333/v1')
  const fixture='fixture-credential-not-a-real-token'
  await saveConfig({llm:{provider:'custom',endpoint:'https://unit.invalid/v1/',model:'alpha',apiKey:fixture},image:{model:'image-only'},voice:{persona:'test'}})
  let calls=0
  globalThis.fetch=async(url,options)=>{
    calls++
    assert.equal(url,'https://unit.invalid/v1/models')
    assert.equal(options.headers.authorization,'Bearer '+fixture)
    assert.equal(options.redirect,'error')
    return Response.json({data:[{id:'beta',extra:fixture},{id:'alpha'},{id:'alpha'},null,{id:fixture},{id:''}]})
  }
  const info=await (await request()).json()
  assert.deepEqual(info,(await run('model')).data)
  assert.deepEqual(Object.keys(info.llm).sort(),['canConfigureLocal','configured','local','model','provider'])
  assert.equal(info.llm.canConfigureLocal,false)
  assert.equal((await connect('http://127.0.0.1:5555/v1')).status,400)
  assert.equal((await request({op:'models'},{'x-luozhi-request':''})).status,403)
  assert.equal((await request({op:'set-model',model:'beta'},{origin:'https://not-trusted.invalid'})).status,403)
  assert.equal(calls,0)
  assert.deepEqual(await (await request({op:'models',endpoint:'https://other.invalid'})).json(),{models:['alpha','beta']})
  assert.deepEqual((await run('models')).data.models,['alpha','beta'])
  assert.equal(calls,2)
  const before=readConfig()
  const updated=await (await request({op:'set-model',previous:'alpha',model:' beta ',apiKey:'new',endpoint:'https://ignored.invalid'})).json()
  assert.equal(updated.llm.model,'beta')
  assert.ok(!JSON.stringify(updated).includes(fixture))
  assert.deepEqual(readConfig(),{...before,llm:{...before.llm,model:'beta'}})
  assert.equal((await request({op:'set-model',previous:'alpha',model:'gamma'})).status,400)
  assert.equal(readConfig().llm.model,'beta')
  assert.equal(calls,2,'saving must not run inference')
  await chatComplete({user:'fixture'},{fetchImpl:async(url,init)=>{
    assert.equal(JSON.parse(init.body).model,'beta')
    return Response.json({choices:[{message:{content:'done'}}]})
  }})
  assert.equal((await run('set-model','alpha')).data.llm.model,'alpha')
  assert.deepEqual(readConfig(),before)
  for(const bad of [' ',null,'oops\nline','a'.repeat(257)])await assert.rejects(selectModel('llm',bad),/ID/)
  await assert.rejects(listModels('llm',{fetchImpl:async()=>{throw new Error(fixture)}}),e=>!e.message.includes(fixture)&&/手动/.test(e.message))

  // Distinct fake endpoints: no calls to the machine's configured services.
  const imageRequest=(body,headers)=>request(body,headers,'image-model')
  const initial=(await (await imageRequest()).json()).image
  assert.equal(initial.configured,false)
  assert.equal(initial.canConfigureLocal,true)
  assert.equal((await imageRequest({op:'connect-local',endpoint:'https://not-local.invalid/v1',model:'art'})).status,400)
  const linked=await imageRequest({op:'connect-local',endpoint:'http://127.0.0.1:34568/v1',model:'art'})
  assert.equal((await linked.json()).image.configured,true)
  assert.equal((await imageRequest({op:'connect-local',endpoint:'http://localhost:4444/v1',model:'changed'})).status,400)
  assert.deepEqual(readConfig().llm,before.llm)
  const imageSecret='separate-fixture-secret'
  await saveConfig({image:{provider:'custom',apiKey:imageSecret,endpoint:'https://art.invalid/v1/',size:'1536x1024'}})
  const prior=readConfig()
  const imageInfo=await (await imageRequest()).json()
  assert.deepEqual((await run('image-model')).data,imageInfo)
  assert.equal(imageInfo.image.model,'art')
  assert.deepEqual(Object.keys(imageInfo.image).sort(),Object.keys(info.llm).sort())
  assert.equal((await imageRequest({op:'models'},{'x-luozhi-request':''})).status,403)
  assert.equal((await imageRequest({op:'set-model',model:'x'},{origin:'https://other.invalid'})).status,403)
  const catalog=[{id:'art',modalities:{output:['image']}},{id:'other',native_endpoints:['/v1/images/generations']},
    {id:'vision',modalities:{input:['text','image'],output:['text']}},{id:'images/gpt-image-2.6'},
    {id:'vision-image',modalities:{output:['text']}},{id:'art',output_modalities:['image']},
    {id:'multimodal',modalities:{output:['image','text']}},{id:'other/seedream-4'},{id:'bad\nid'},null]
  const traffic=[]
  globalThis.fetch=async(url,options)=>{
    traffic.push(url)
    const images=url.startsWith('https://art.invalid/')
    assert.equal(options.headers.authorization,'Bearer '+(images?imageSecret:fixture))
    if(url.endsWith('/models'))return Response.json({data:catalog})
    assert.equal(url,'https://art.invalid/v1/images/generations')
    const payload=JSON.parse(options.body)
    assert.equal(payload.model,'other')
    assert.equal(payload.prompt,'fixture illustration')
    return Response.json({data:[{b64_json:Buffer.from('fake-image-content').toString('base64')}]})
  }
  const imageList=await (await imageRequest({op:'models',endpoint:'https://other.invalid'})).json()
  assert.deepEqual(imageList.models,['art','images/gpt-image-2.6','multimodal','other','other/seedream-4'])
  assert.deepEqual((await run('image-models')).data,imageList)
  assert.deepEqual((await run('models')).data.models,['multimodal','vision','vision-image'])
  const result=await (await imageRequest({op:'set-model',previous:'art',model:'other',apiKey:'ignored',endpoint:'https://ignored.invalid'})).json()
  assert.equal(result.image.model,'other')
  assert.deepEqual(readConfig(),{...prior,image:{...prior.image,model:'other'}})
  assert.deepEqual(traffic,['https://art.invalid/v1/models','https://art.invalid/v1/models','https://unit.invalid/v1/models'])
  assert.equal((await imageRequest({op:'set-model',previous:'art',model:'stale'})).status,400)
  assert.equal((await imageRequest({op:'set-model',model:' '})).status,400)
  const {createPost}=await import('../lib/store.js')
  const post=await createPost({title:'Test only',markdown:'Local fixture'})
  const generated=await handleRequest(new Request(base+'/api/luozhi/images/generate',{
    method:'POST',headers:{host,origin:base,'x-luozhi-request':'1','content-type':'application/json'},
    body:JSON.stringify({id:post.id,prompt:'fixture illustration',slot:'cover'})}))
  assert.equal(generated.status,200)
  assert.match((await generated.json()).name,/^cover-\d+\.png$/)
  assert.equal(traffic.length,4)
  assert.equal((await run('set-image-model','art')).data.image.model,'art')
  assert.deepEqual(readConfig(),prior)
  await assert.rejects(listModels('image',{fetchImpl:async()=>Response.json({data:[{id:'vision',modalities:{output:['text']}}]})}),/手动/)
  await assert.rejects(selectModel('accounts','test'),/类型/)
  console.log('preferences passed: separate text and image settings, capability filters, credentials, next Gallery request')
} finally {globalThis.fetch=realFetch;await rm(dir,{recursive:true,force:true})}

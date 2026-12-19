import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const temp=await mkdtemp(join(tmpdir(),'luozhi-routes-'))
process.env.LUOZHI_HOME=temp
process.env.LUOZHI_CONFIG=join(temp,'isolated.json')
process.env.LUOZHI_POSTS=join(temp,'posts')
const actualFetch=globalThis.fetch
try {
  const {apply}=await import('../index.js')
  const {handleRequest}=await import('../lib/api.js')
  const {saveConfig,readConfig,resetConfigCache,publicSettings}=await import('../lib/config.js')
  const {isLlmConfigured,chatComplete}=await import('../lib/ai-assistant.js')
  const {generateImage,isImageConfigured}=await import('../lib/images.js')
  const {modelConfiguration,saveModelConfiguration,previewModels}=await import('../lib/model-routes.js')
  const {BASE_URLS}=await import('../lib/model-protocols.js')
  const {resolveModelKey}=await import('../lib/model-keys.js')
  const {listModels}=await import('../lib/model-settings.js')
  const records=new Map(),traffic=[]
  let tool,blocked=false
  const credentials={
    async modifyRecord(id,fn){
      assert.match(id,/^tjing-luozhi\/(llm|image)-/)
      if(blocked&&id.includes('/image-'))throw new Error('private-store-error')
      const next=await fn(records.get(id));records.set(id,next);return next
    },async readRecord(id){return records.get(id)},async deleteRecord(id){records.delete(id)},
  }
  const attach=()=>apply({effect:fn=>fn(),tools:{register:def=>{tool=def;return ()=>{}}},get:key=>key==='credentials'?credentials:undefined})
  const ui=(body,extra={})=>handleRequest(new Request('http://127.0.0.1:3333/api/luozhi/settings/llm',{
    method:body?'POST':'GET',headers:{host:'127.0.0.1:3333',origin:'http://127.0.0.1:3333','content-type':'application/json','x-luozhi-request':'1',...extra},
    body:body?JSON.stringify(body):undefined}))
  const post=async(changes,status=200)=>{
    const response=await ui({op:'save',changes}),body=await response.json()
    assert.equal(response.status,status,body.error)
    assert.doesNotMatch(JSON.stringify(body),/secret-value|credentialId|apiKey|private-store-error/)
    return body
  }
  const plan=(kind,route,overrides={})=>{
    const entry=modelConfiguration()[kind]
    return {...entry[route],route,revision:entry.revision,...overrides}
  }
  const gateway={provider:'openai',endpoint:'http://127.0.0.1:3425/v1'}
  await saveConfig({llm:{...gateway,model:'gateway/text'},image:{...gateway,model:'gateway/image'},voice:{persona:'notes'}})
  const old=readConfig()
  const disk=()=>readFile(process.env.LUOZHI_CONFIG,'utf8')
  const before=await disk()
  const imageSecret='image-secret-value',textSecret='text-secret-value'
  const art=plan('image','direct',{apiKey:imageSecret,model:'gpt-image-1',quality:'high',outputSize:'1024x1536'})
  const txt=plan('llm','direct',{apiKey:textSecret,protocol:'deepseek',endpoint:BASE_URLS.deepseek,model:'deepseek-chat'})
  await assert.rejects(saveModelConfiguration({image:art}),/凭据/)
  attach()
  assert.equal((await ui({op:'save',changes:{image:art}},{origin:'https://bad.invalid'})).status,403)
  assert.equal((await ui({op:'save',changes:{image:art}},{'x-luozhi-request':''})).status,403)
  const config=await (await ui()).json()
  assert.equal(config.keyStore,true)
  assert.equal(config.llm.route,'magpie');assert.equal(config.image.route,'magpie')
  assert.equal(config.image.magpie.model,'gateway/image')
  assert.equal(config.image.direct.model,'')
  assert.equal(await disk(),before)
  for(const patch of [
    {apiKey:''},{model:'gateway/foo'},{protocol:'unknown'},{quality:'dynamic'},{endpoint:'https://untrusted.invalid/v1'},
    ...['http://127.0.0.1.evil.invalid','http://remote.invalid/v1','https://user@provider.invalid/v1','https://provider.invalid/v1?token=bad',
      'https://provider.invalid/v1/images/generations',BASE_URLS.magpie].map(endpoint=>({protocol:'compat',endpoint})),
  ]) await post({image:{...art,...patch},llm:txt},400)
  assert.equal(records.size,0)
  blocked=true;await post({llm:txt,image:art},400);blocked=false
  assert.equal(records.size,0);assert.equal(await disk(),before)
  globalThis.fetch=async(url,opts)=>{
    traffic.push({url,headers:opts.headers,body:opts.body?JSON.parse(opts.body):null,redirect:opts.redirect})
    if (url.endsWith('/models'))return Response.json({data:[{id:'gpt-image-1'},{id:'language'}]})
    if (url.endsWith('/images/generations'))return Response.json({data:[{b64_json:'cG5n'}]})
    if (url.endsWith(':generateContent'))return Response.json({candidates:[{content:{parts:[{text:'gemini response'},{inlineData:{mimeType:'image/png',data:'cG5n'}}]}}]})
    return Response.json({choices:[{message:{content:'response'}}]})
  }
  const list=await ui({op:'models',kind:'image',draft:art})
  assert.deepEqual(await list.json(),{models:['gpt-image-1']});assert.equal(traffic.pop().url,BASE_URLS.openai+'/models')
  assert.equal(await disk(),before);assert.equal(records.size,0)
  const saved=await post({image:art})
  assert.deepEqual(readConfig().llm,old.llm);assert.equal(saved.image.direct.hasKey,true)
  assert.equal(publicSettings().image.hasKey,true);assert.equal(records.size,1);assert.equal(traffic.length,0)
  await post({image:art},400)
  await assert.rejects(saveConfig({image:{endpoint:'https://elsewhere.invalid/v1'}}),/LLM/)
  assert.doesNotMatch(await disk(),/secret-value/)
  resetConfigCache();attach()
  assert.equal(isImageConfigured(),true)
  assert.equal((await generateImage({prompt:'demo',size:'1792x1024'})).buffer.toString(),'png')
  let call=traffic.pop()
  assert.equal(call.url,BASE_URLS.openai+'/images/generations');assert.equal(call.headers.authorization,'Bearer '+imageSecret)
  assert.equal(call.body.quality,'high');assert.equal(call.body.size,'1024x1536');assert.equal(call.body.response_format,undefined);assert.equal(call.redirect,'error')
  await chatComplete({user:'test'});call=traffic.pop();assert.equal(call.url,gateway.endpoint+'/chat/completions');assert.equal(call.headers.authorization,undefined)
  await post({llm:txt,image:plan('image','direct',{model:'gpt-image-1.5'})})
  assert.equal(isLlmConfigured(),true);assert.equal(records.size,2)
  await chatComplete({user:'test'});call=traffic.pop();assert.equal(call.url,BASE_URLS.deepseek+'/chat/completions');assert.equal(call.headers.authorization,'Bearer '+textSecret)
  assert.equal(call.redirect,'error')
  assert.deepEqual(await listModels('image'),{models:['gpt-image-1']});assert.equal(traffic.pop().headers.authorization,'Bearer '+imageSecret)
  assert.equal((await tool.execute({action:'settings',op:'connections'})).data.image.route,'direct')
  const switched=await post({image:plan('image','magpie')})
  assert.equal(switched.image.magpie.model,'gateway/image');assert.equal(switched.image.direct.hasKey,true)
  await generateImage({prompt:'test'});call=traffic.pop();assert.equal(call.url,gateway.endpoint+'/images/generations');assert.equal(call.headers.authorization,undefined)
  await post({image:plan('image','direct')});assert.equal(records.size,2)
  await assert.rejects(resolveModelKey('image',{...readConfig().image,endpoint:'https://not-the-provider.invalid/v1'}),/凭据/)
  await assert.rejects(previewModels('image',plan('image','direct',{protocol:'compat',endpoint:'https://other.invalid/v1'})),/API Key/)
  const gemini={protocol:'gemini',endpoint:BASE_URLS.gemini,apiKey:'gemini-secret-value',quality:'',outputSize:'16:9'}
  const geminiImage=plan('image','direct',{...gemini,model:'gemini-test-image'})
  const geminiText=plan('llm','direct',{...gemini,model:'gemini-test'})
  const candidates=await previewModels('image',geminiImage,async(url,opts)=>{
    assert.equal(url,BASE_URLS.gemini+'/models');assert.equal(opts.headers['x-goog-api-key'],gemini.apiKey)
    return Response.json({models:[{name:'models/gemini-test-image',supportedGenerationMethods:['generateContent']},{name:'models/gemini-text',supportedGenerationMethods:['generateContent']}]})
  })
  assert.deepEqual(candidates.models,['gemini-test-image'])
  await post({llm:geminiText,image:geminiImage});assert.equal(records.size,2)
  assert.equal(await chatComplete({user:'demo'}),'gemini response')
  assert.equal((await generateImage({prompt:'demo'})).buffer.toString(),'png')
  assert.deepEqual(traffic.map(x=>x.url),['gemini-test','gemini-test-image'].map(id=>BASE_URLS.gemini+'/models/'+id+':generateContent'))
  assert.equal(traffic[1].body.generationConfig.imageConfig.aspectRatio,'16:9')
  for(const req of traffic){assert.equal(req.redirect,'error');assert.equal(new Headers(req.headers).get('x-goog-api-key'),gemini.apiKey);assert.equal(req.headers.authorization,undefined)}
  traffic.length=0
  await post({image:plan('image','direct',{protocol:'compat',endpoint:'https://test.invalid/v1',model:'art',outputSize:'',apiKey:'new-secret-value'})})
  const fail=async(url)=>{traffic.push(url);return new Response('new-secret-value',{status:403})}
  await assert.rejects(generateImage({prompt:'demo'},{fetchImpl:fail}),err=>!err.message.includes('secret-value'))
  assert.deepEqual(traffic,['https://test.invalid/v1/images/generations'])
  assert.doesNotMatch(await disk(),/secret-value/)
  assert.equal(readConfig().voice.persona,'notes')
  console.log('model routes passed: original Magpie, direct APIs, key binding, rollback, atomic save, image size and quality')
} finally {globalThis.fetch=actualFetch;await rm(temp,{recursive:true,force:true})}

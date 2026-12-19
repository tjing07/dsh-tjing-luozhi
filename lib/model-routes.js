import { createHash } from 'node:crypto'
import { readConfig, updateConfig, isLoopbackEndpoint } from './config.js'
import { credentialsAvailable, storeModelKey, deleteModelKey } from './model-keys.js'
import { BASE_URLS, protocolsFor, imageSizes, imageQualities } from './model-protocols.js'
import { fetchModels, section, validId } from './model-settings.js'

// The old loopback connection is the user's Magpie route. Migration is lazy:
// opening the dialog never rewrites an existing configuration or sends a key.
const kinds=['llm','image']
const other=route=>route==='direct'?'magpie':'direct'
const hasKey=source=>!!(source?.credentialId || source?.apiKey?.trim())
const activeRoute=source=>source.route || (source.provider==='none'||isLoopbackEndpoint(source.endpoint)?'magpie':'direct')
const asProfile=({alternate,...current})=>current
const sourceFor=(source,route)=>activeRoute(source)===route?asProfile(source):source.alternate

function cleanBase(value) {
  if (typeof value!=='string'||value.length>500||/[\s?#\\]/.test(value.trim())) throw new Error('请填写不带密钥或参数的 Base URL。')
  let url
  try { url=new URL(value.trim()) } catch { throw new Error('请填写完整的 Base URL。') }
  if (url.username || url.password || !(url.protocol==='https:' || (url.protocol==='http:' && isLoopbackEndpoint(url)))) {
    throw new Error('请使用 HTTPS 地址；只有本机地址可以使用 HTTP。')
  }
  if (/\/(?:chat\/completions|images\/generations|models)\/*$/i.test(url.pathname)) throw new Error('请填基础地址，不需要末尾的请求路径。')
  return url.href.replace(/\/+$/,'')
}

function view(source,route) {
  const empty=source.provider==='none'
  let endpoint=''
  try { if (!empty) endpoint=cleanBase(source.endpoint) } catch { /* do not return embedded secrets */ }
  const protocol=route==='magpie'?'compat':source.protocol || (empty||endpoint===BASE_URLS.openai?'openai':endpoint===BASE_URLS.deepseek?'deepseek':'compat')
  return {
    protocol,endpoint:empty?BASE_URLS[route==='magpie'?'magpie':protocol]:endpoint,
    model:empty?'':source.model,hasKey:!empty&&hasKey(source),
    outputSize:source.outputSize||'',quality:source.quality||'',
  }
}

function panel(source) {
  const route=activeRoute(source)
  const result={route,magpie:view(sourceFor(source,'magpie'),'magpie'),direct:view(sourceFor(source,'direct'),'direct')}
  const revision=createHash('sha256').update(JSON.stringify([result,source.credentialId,source.alternate.credentialId])).digest('hex')
  return {...result,revision}
}

export function modelConfiguration(config=readConfig()) {
  return {llm:panel(config.llm),image:panel(config.image),keyStore:credentialsAvailable()}
}

function prepare(kind,draft,config,listing=false) {
  const source=config[section(kind)]
  if (!draft || draft.revision!==panel(source).revision) throw new Error('配置已在别处更改，请关闭后重新打开设置。')
  const {route}=draft
  if (!['magpie','direct'].includes(route)) throw new Error('请选择连接方式。')
  const direct=route==='direct'
  const protocol=direct?draft.protocol:'compat'
  if (!protocolsFor(kind).includes(protocol)) throw new Error('不支持该服务商。')
  const previous=sourceFor(source,route)
  const existing=view(previous,route)
  const endpoint=cleanBase(draft.endpoint)
  if (!direct && !isLoopbackEndpoint(endpoint)) throw new Error('Magpie 需要本机网关地址。')
  if (direct) {
    if (protocol!=='compat' && endpoint!==BASE_URLS[protocol]) throw new Error('厂商直连需使用官方地址，自定义地址请选择兼容接口。')
    if (isLoopbackEndpoint(endpoint)) {
      const gateways=[BASE_URLS.magpie,...kinds.map(key=>panel(config[key]).magpie.endpoint)]
      if (gateways.some(url=>url && new URL(url).port===new URL(endpoint).port)) throw new Error('直连地址不能指向 Magpie 网关。')
    }
  }
  if (!listing && !validId(draft.model)) throw new Error('请填写有效的模型 ID。')
  const model=typeof draft.model==='string'?draft.model.trim():''
  if (!listing && ['gemini','openai','deepseek'].includes(protocol) && !/^[a-z\d._:-]+$/i.test(model)) {
    throw new Error('请使用厂商原生模型 ID，不带 Magpie 路由前缀。')
  }
  if (!listing && protocol==='gemini' && !/^[a-z\d._-]+$/i.test(model)) throw new Error('请使用不带请求路径的 Gemini 模型 ID。')
  const secret=typeof draft.apiKey==='string'?draft.apiKey.trim():''
  if (secret && (!/^[\x21-\x7e]{1,2048}$/.test(secret) || model.includes(secret) || endpoint.includes(secret))) throw new Error('API Key 格式错误，请只填入密钥框。')
  const retain=existing.hasKey && existing.endpoint===endpoint && existing.protocol===protocol && !secret && draft.clearKey!==true
  if ((!isLoopbackEndpoint(endpoint) || (direct && protocol!=='compat')) && !secret && !retain) throw new Error('请为此接口填写 API Key。')
  const next={provider:protocol==='compat'?'custom':'openai',route,protocol,endpoint,model,
    credentialId:retain?previous.credentialId:'',apiKey:retain?previous.apiKey:''}
  if (kind==='image') {
    next.size=previous.size||'1024x1024'
    next.outputSize=direct?(draft.outputSize||''):''
    next.quality=direct&&protocol!=='gemini'?(draft.quality||''):''
    if (!imageSizes(protocol).includes(next.outputSize) || !imageQualities.includes(next.quality)) throw new Error('请选择有效的图片尺寸和画质。')
  }
  return {next,secret,previous,alternate:sourceFor(source,other(route))}
}

// Explicit list requests may use an unsaved key for this one URL. Neither
// listing nor saving invokes a paid generation endpoint.
export async function previewModels(kind,draft,fetchImpl=fetch) {
  const {next,secret}=prepare(kind,draft,readConfig(),true)
  if (secret) next.apiKey=secret
  return fetchModels(kind,next,fetchImpl)
}

export async function saveModelConfiguration(changes) {
  if (!changes || !Object.keys(changes).length || Object.keys(changes).some(k=>!kinds.includes(k))) throw new Error('请选择要保存的模型。')
  const staged=[],replaced=[]
  let message=''
  try {
    await updateConfig(async config=>{
      const plans=[]
      for (const kind of kinds) if (Object.hasOwn(changes,kind)) {
        try { plans.push([kind,prepare(kind,changes[kind],config)]) }
        catch (err) { message=(kind==='image'?'生图模型：':'文本模型：')+err.message; throw err }
      }
      for (const [kind,{next,secret,previous,alternate}] of plans) {
        let value=next
        if (secret) {
          try { value=await storeModelKey(kind,next,secret) }
          catch (err) { message=(kind==='image'?'生图模型：':'文本模型：')+err.message; throw err }
          staged.push([kind,value])
        }
        if (previous.credentialId && previous.credentialId!==value.credentialId) replaced.push([kind,previous])
        config[kind]={...value,alternate}
      }
    })
  } catch {
    for (const [kind,source] of staged) await deleteModelKey(kind,source)
    throw new Error(message || '无法保存配置，原连接未改变。')
  }
  for (const [kind,source] of replaced) await deleteModelKey(kind,source)
  return modelConfiguration()
}

// Text and image models use separate endpoints and credentials, even when
// both are served by the same gateway. The browser receives model IDs only.
import { isLoopbackEndpoint, readConfig, saveConfig, updateConfig } from './config.js'
import { resolveModelKey } from './model-keys.js'
import { isLlmConfigured } from './ai-assistant.js'
import { isImageConfigured } from './images.js'
import { isIPv4 } from 'node:net'

function localUrl(url) {
  return ['localhost','[::1]'].includes(url.hostname) || (isIPv4(url.hostname) && url.hostname.startsWith('127.'))
}

export function section(kind) {
  if (kind !== 'llm' && kind !== 'image') throw new Error('不支持的模型类型。')
  return kind
}

export function modelInfo(kind) {
  const config = readConfig()
  const { provider, model, endpoint, apiKey } = config[section(kind)]
  return { provider, model: provider==='none'?'':model.trim(), local: isLoopbackEndpoint(endpoint),
    configured: kind==='image' ? isImageConfigured(config) : isLlmConfigured(config),
    canConfigureLocal: provider==='none' && !apiKey.trim() && !config[kind].credentialId }
}

export function validId(id) {
  return typeof id === 'string' && id.trim().length > 0 && id.length <= 256 && !/[\p{Cc}<>]/u.test(id)
}

function connection(kind, config=readConfig()) {
  const source = config[section(kind)]
  let url
  try { url = new URL(source.endpoint) } catch { throw new Error('请先配置落纸的模型接口。') }
  const local = localUrl(url)
  if (source.provider === 'none' || (!local && !source.apiKey.trim() && !source.credentialId)) throw new Error('落纸的模型接口未启用或缺少密钥。')
  if (url.username || url.password || url.search || url.hash || !(url.protocol === 'https:' || (url.protocol === 'http:' && local))) {
    throw new Error('请使用可信的 HTTPS 接口或本机网关，不要把密钥写在网址中。')
  }
  return source
}

// Do not mistake support for image *input* (vision) for image generation.
// Some OpenAI-compatible lists supply only an ID. Fall back to known families
// there; users can always enter an unlisted private deployment ID manually.
function matchesKind(item, kind) {
  const output = item.modalities?.output ?? item.output_modalities
  if (Array.isArray(output) && output.length) return output.includes(kind === 'image' ? 'image' : 'text')
  const endpoints = item.native_endpoints
  const image = (Array.isArray(endpoints) && endpoints.some(p=>typeof p==='string' && p.endsWith('/images/generations')))
    || /(?:^|[\/_-])(?:image|imagen|seedream|flux|dall-e|nano-banana|z-image|ideogram|stable-diffusion)(?:[.\/_-]|$)/i.test(item.id)
  return kind === 'image' ? image : !image
}

export async function listModels(kind, { fetchImpl = fetch } = {}) {
  return fetchModels(kind,connection(kind),fetchImpl)
}

export async function fetchModels(kind, source, fetchImpl = fetch) {
  const { endpoint, protocol } = source
  const apiKey = await resolveModelKey(kind,source)
  const gemini = protocol==='gemini'
  const headers = { accept: 'application/json' }
  if (gemini) headers['x-goog-api-key']=apiKey
  else if (apiKey) headers.authorization = `Bearer ${apiKey}`
  let payload
  try {
    const res = await fetchImpl(`${endpoint.replace(/\/+$/, '')}/models`, {
      headers, redirect: 'error', signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) throw new Error()
    payload = await res.json()
  } catch {
    throw new Error('无法读取模型列表，可重试或手动填写模型 ID。')
  }
  const entries = gemini && Array.isArray(payload?.models)
    ? payload.models.filter(row=>typeof row?.name==='string' && row.supportedGenerationMethods?.includes('generateContent'))
      .map(row=>({id:row.name.replace(/^models\//,'')}))
    : Array.isArray(payload?.data) ? payload.data : []
  const ids = entries.filter(item => validId(item?.id) && matchesKind(item,kind))
    .map(item=>item.id).filter(id => !apiKey.trim() || !id.includes(apiKey.trim()))
  const models = [...new Set(ids.map(id => id.trim()))].sort()
  if (!models.length) throw new Error('接口未返回模型列表，请手动填写模型 ID。')
  return { models }
}

export async function selectModel(kind, model, previous) {
  if (!validId(model)) throw new Error('请填写有效的模型 ID（最长 256 字符）。')
  await updateConfig(config=>{
    const current = connection(kind,config)
    if (previous !== undefined && previous !== current.model.trim()) throw new Error('模型已在别处更改，请重新打开设置。')
    if (current.protocol==='gemini' && !/^[a-z\d._-]+$/i.test(model.trim())) throw new Error('请填写不带前缀的 Gemini 模型 ID。')
    current.model=model.trim()
  })
  return modelInfo(kind)
}

// First use only: the user may explicitly opt into a local, keyless gateway.
// Never retarget an existing connection or forward an old credential.
export async function configureLocalModel(kind, endpoint, model) {
  if (!modelInfo(kind).canConfigureLocal) throw new Error('已有模型连接，请重新打开设置。')
  if (!validId(model)) throw new Error('请填写完整模型 ID。')
  let url
  try { url = new URL(endpoint) } catch { throw new Error('请填写完整的本机接口地址。') }
  if (!localUrl(url) || !['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('仅支持不带密钥的 localhost、127.0.0.1 或 [::1] 本机网关。')
  }
  await saveConfig({[kind]:{provider:'openai',endpoint:url.href.replace(/\/+$/,''),model:model.trim()}})
  return modelInfo(kind)
}

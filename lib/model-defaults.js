// 落纸 · 默认文本模型自动配置
//
// 首次使用落纸时，文本模型默认是「未启用」。如果本机跑着 Magpie 网关
// （http://127.0.0.1:3425/v1）并且能列出文本模型，就自动把文本模型接到
// 这个本机网关，并选一个默认模型——用户打开「设置 → LLM 配置」时就已经
// 配好了，不用自己去找模型。
//
// 只补「从未配置」的空位（provider === 'none'）：任何已有连接、密钥或
// 半途配置都不覆盖；探测失败就保持原样，下次打开设置再试。

import { readConfig } from './config.js'
import { isLlmConfigured } from './ai-assistant.js'
import { fetchModels } from './model-settings.js'
import { modelConfiguration, saveModelConfiguration } from './model-routes.js'
import { BASE_URLS } from './model-protocols.js'

/** 优先挑的默认文本模型（本机 Magpie 网关的模型 ID）；都不在时退回列表里第一个 auto/ 文本模型。 */
export const PREFERRED_DEFAULT_LLM = [
  'auto/deepseek-v4.1-flash',
  'auto/deepseek-v4-pro',
  'auto/glm-5.4',
  'auto/kimi-k2.5',
  'auto/gemini-4-argon',
]

// 探测太频繁没有意义：网关不在线时，15 秒内不重复尝试。
const RETRY_MS = 15000
let inFlight = null
let lastAttempt = 0

/** 从未配置：provider 仍是 none，也没有遗留的密钥或凭据引用。 */
function untouched(config) {
  const llm = config.llm
  return llm.provider === 'none' && !llm.credentialId && !String(llm.apiKey || '').trim()
}

/** 从网关返回的模型列表里挑一个默认文本模型。 */
export function pickDefaultLlmModel(models) {
  const list = Array.isArray(models) ? models : []
  for (const id of PREFERRED_DEFAULT_LLM) if (list.includes(id)) return id
  return list.find((id) => /^auto\//.test(id)) || list[0] || ''
}

/** 仅测试用：清掉节流与并发状态。 */
export function resetDefaultModelProbe() {
  inFlight = null
  lastAttempt = 0
}

/**
 * 条件满足时给文本模型配一个默认模型。
 * 返回 { changed, model?, reason? }：changed 表示这次真的写入了配置。
 * @param {{ fetchImpl?: Function, now?: () => number }} [options]
 */
export function ensureDefaultLlmModel({ fetchImpl = fetch, now = Date.now } = {}) {
  const config = readConfig()
  if (isLlmConfigured(config) || !untouched(config)) {
    return Promise.resolve({ changed: false, reason: 'configured' })
  }
  if (inFlight) return inFlight
  if (now() - lastAttempt < RETRY_MS) return Promise.resolve({ changed: false, reason: 'throttled' })
  lastAttempt = now()
  inFlight = (async () => {
    try {
      const { models } = await fetchModels('llm', { protocol: 'compat', endpoint: BASE_URLS.magpie }, fetchImpl)
      const model = pickDefaultLlmModel(models)
      if (!model) return { changed: false, reason: 'no-model' }
      // 等待网络期间配置可能被用户改过：重新读一遍，只填空位。
      const current = modelConfiguration()
      if (isLlmConfigured(readConfig()) || !untouched(readConfig()) || current.llm.route !== 'magpie') {
        return { changed: false, reason: 'configured' }
      }
      await saveModelConfiguration({
        llm: { route: 'magpie', revision: current.llm.revision, ...current.llm.magpie, model },
      })
      return { changed: true, model }
    } catch {
      return { changed: false, reason: 'unavailable' }
    } finally {
      inFlight = null
    }
  })()
  return inFlight
}

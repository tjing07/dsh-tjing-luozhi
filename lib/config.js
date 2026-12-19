/**
 * 插件配置：内容库根目录下的一个 JSON 文件。
 *
 * 新模型密钥由 DSH 凭据服务托管。兼容旧密钥，写入走「同目录临时文件 + rename」的原子替换，
 * 并在支持的平台上收窄为 600 权限。给浏览器的永远是 publicSettings() 的脱敏视图，
 * 密钥字段只留一个布尔值说明「有没有配」。
 */

import { chmod, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { readFileSync, statSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { isIPv4 } from 'node:net'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { configureSettings } from './settings.js'
import { configureStore } from './store.js'

// The inactive route is a snapshot, not a fallback. Never automatically retry
// a direct request through another provider or the local gateway.
const routeFields = { route:'', protocol:'', credentialId:'' }
const inactive = Object.freeze({...routeFields,provider:'none',endpoint:'',model:'',apiKey:''})
const imageFields = { outputSize:'', quality:'' }
export const DEFAULT_CONFIG = Object.freeze({
  postsRoot: '',
  llm: Object.freeze({
    ...routeFields, alternate:inactive,
    provider: 'none',
    endpoint: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    apiKey: '',
  }),
  voice: Object.freeze({
    persona: '',
    styleRules: '',
    bannedWords: '',
    visualStyle: 'editorial',
  }),
  image: Object.freeze({
    ...routeFields, ...imageFields, alternate:Object.freeze({...inactive,...imageFields,size:'1024x1024'}),
    provider: 'none',
    endpoint: 'https://api.openai.com/v1',
    model: '',
    apiKey: '',
    size: '1024x1024',
  }),
  accounts: Object.freeze({
    wechat: Object.freeze({
      appId: '',
      appSecret: '',
      author: '',
      apiBase: 'https://api.weixin.qq.com',
    }),
    x: Object.freeze({ bearerToken: '', apiBase: 'https://api.x.com' }),
  }),
})

const MAX_TEXT = 2000
const MAX_PATH = 1000
const PROVIDERS = ['none', 'openai', 'custom']
const VISUAL_STYLES = ['editorial', 'minimal-flat', 'warm-film', 'tech-diagram']

/** 可写字段白名单；kind 决定校验方式，没有 kind 的节点是嵌套对象。 */
const FIELDS = {
  postsRoot: { kind: 'postsRoot' },
  llm: {
    provider: { kind: 'provider' },
    endpoint: { kind: 'url' },
    model: { kind: 'text' },
    apiKey: { kind: 'text' },
  },
  voice: {
    persona: { kind: 'text' },
    styleRules: { kind: 'text' },
    bannedWords: { kind: 'text' },
    visualStyle: { kind: 'visualStyle' },
  },
  image: {
    provider: { kind: 'provider' },
    endpoint: { kind: 'url' },
    model: { kind: 'text' },
    apiKey: { kind: 'text' },
    size: { kind: 'text' },
  },
  accounts: {
    wechat: {
      appId: { kind: 'text' },
      appSecret: { kind: 'text' },
      author: { kind: 'text' },
      apiBase: { kind: 'url' },
    },
    x: { bearerToken: { kind: 'text' }, apiBase: { kind: 'url' } },
  },
}

/** 解析结果缓存：同一路径同一 mtime 只读一次盘。 */
let cache = null

/** 内容库根，本地计算以避免和 store.js 互相引用。 */
function libraryRoot() {
  return process.env.LUOZHI_HOME || join(homedir(), '.dsh', 'luozhi')
}

/** 配置文件绝对路径。 */
export function configPath() {
  return process.env.LUOZHI_CONFIG || join(libraryRoot(), 'settings.json')
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function defaultConfig() {
  return cloneConfig(DEFAULT_CONFIG)
}

function cloneConfig(config) {
  return {
    postsRoot: config.postsRoot,
    llm: { ...config.llm, alternate: { ...config.llm.alternate } },
    voice: { ...config.voice },
    image: { ...config.image, alternate: { ...config.image.alternate } },
    accounts: {
      wechat: { ...config.accounts.wechat },
      x: { ...config.accounts.x },
    },
  }
}

/**
 * 把文件里读到的值合并进默认值：只认默认值里有的键，只认字符串值，
 * 这样手改坏的文件不会污染形状。
 */
function absorb(target, source) {
  if (!isPlainObject(source)) return target
  for (const key of Object.keys(target)) {
    const incoming = source[key]
    if (isPlainObject(target[key])) absorb(target[key], incoming)
    else if (typeof incoming === 'string') target[key] = incoming
  }
  return target
}

/** 读取完整配置（含密钥）。文件缺失或 JSON 损坏时返回默认值，不抛错、不删文件。 */
export function readConfig() {
  const path = configPath()
  let stamp = 0
  try {
    stamp = statSync(path).mtimeMs
  } catch {
    stamp = 0
  }
  if (cache && cache.path === path && cache.stamp === stamp) return cloneConfig(cache.config)

  const config = defaultConfig()
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'))
    absorb(config, parsed)
  } catch {
    // 缺失或损坏都退回默认值；用户文件原样保留，留给用户自己检查。
  }
  cache = { path, stamp, config }
  return cloneConfig(config)
}

/** 清空解析缓存；测试或外部改写文件后调用。 */
export function resetConfigCache() {
  cache = null
}

/**
 * 接口是否在本机：本机网关（如 127.0.0.1 上的聚合服务）通常不校验 Authorization，
 * 所以这类接口不填密钥也算配置完整。
 */
export function isLoopbackEndpoint(endpoint) {
  let host
  try {
    host = new URL(String(endpoint ?? '').trim()).hostname.toLowerCase()
  } catch {
    return false
  }
  return host === 'localhost' || host === '[::1]' || (isIPv4(host) && host.startsWith('127.'))
}

/** patch 里的 postsRoot 兜底值：配置文件没写时才生效。 */
let runtimePostsRoot

/** 记录 patch 提供的目录，让设置视图与真正生效的目录一致。 */
export function setRuntimePostsRoot(value) {
  runtimePostsRoot = String(value ?? '').trim() || undefined
}

/** 给浏览器的脱敏视图：每个密钥换成一个 has* 布尔。 */
export function publicSettings() {
  const config = readConfig()
  const configuredRoot = String(config.postsRoot ?? '').trim() || runtimePostsRoot || ''
  const defaultPostsRoot = join(libraryRoot(), 'posts')
  return {
    postsRoot: configuredRoot || defaultPostsRoot,
    defaultPostsRoot,
    customized: configuredRoot !== '',
    llm: {
      provider: config.llm.provider,
      endpoint: config.llm.endpoint,
      model: config.llm.model,
      hasKey: Boolean(config.llm.credentialId || config.llm.apiKey),
    },
    voice: {
      persona: config.voice.persona,
      styleRules: config.voice.styleRules,
      bannedWords: config.voice.bannedWords,
      visualStyle: config.voice.visualStyle,
    },
    image: {
      provider: config.image.provider,
      endpoint: config.image.endpoint,
      model: config.image.model,
      size: config.image.size,
      hasKey: Boolean(config.image.credentialId || config.image.apiKey),
    },
    accounts: {
      wechat: {
        appId: config.accounts.wechat.appId,
        author: config.accounts.wechat.author,
        apiBase: config.accounts.wechat.apiBase,
        hasSecret: String(config.accounts.wechat.appSecret ?? '') !== '',
      },
      x: {
        apiBase: config.accounts.x.apiBase,
        hasToken: String(config.accounts.x.bearerToken ?? '') !== '',
      },
    },
  }
}

function invalid(label, reason) {
  return new Error(`配置项 ${label} 不合法：${reason}`)
}

function cleanPostsRoot(label, text) {
  if (text === '') return ''
  if ([...text].length > MAX_PATH) throw invalid(label, `长度不能超过 ${MAX_PATH} 个字符`)
  if (text.split(/[\\/]+/).includes('..')) throw invalid(label, '不能包含 .. 上级目录')
  if (!isAbsolute(text)) throw invalid(label, '必须是绝对路径，或者留空使用默认目录')
  return text
}

function cleanUrl(label, text) {
  if (text === '') return ''
  if ([...text].length > MAX_TEXT) throw invalid(label, `长度不能超过 ${MAX_TEXT} 个字符`)
  let parsed
  try {
    parsed = new URL(text)
  } catch {
    throw invalid(label, '必须是完整的 http(s) 网址')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw invalid(label, '只支持 http 或 https 网址')
  }
  return text
}

/** 校验并规范化一个字符串字段；非法值直接抛错，调用方不会写盘。 */
function cleanField(label, field, value) {
  if (typeof value !== 'string') throw invalid(label, '必须是字符串')
  const text = value.trim()
  if (field.kind === 'postsRoot') return cleanPostsRoot(label, text)
  if (field.kind === 'provider') {
    if (!PROVIDERS.includes(text)) throw invalid(label, '只能是 none、openai 或 custom')
    return text
  }
  if (field.kind === 'visualStyle') {
    if (!VISUAL_STYLES.includes(text)) throw invalid(label, `只能是 ${VISUAL_STYLES.join('、')}`)
    return text
  }
  if (field.kind === 'url') return cleanUrl(label, text)
  if ([...text].length > MAX_TEXT) throw invalid(label, `长度不能超过 ${MAX_TEXT} 个字符`)
  return text
}

/** 按白名单裁剪 patch，顺带完成校验；白名单外的键静默忽略。 */
function collect(patch, spec, prefix, out) {
  for (const [key, value] of Object.entries(patch)) {
    if (!Object.hasOwn(spec,key)) continue
    const field = spec[key]
    if (!field) continue
    const label = prefix ? `${prefix}.${key}` : key
    if (field.kind === undefined) {
      if (!isPlainObject(value)) throw invalid(label, '必须是一个对象')
      const child = {}
      collect(value, field, label, child)
      if (Object.keys(child).length > 0) out[key] = child
      continue
    }
    out[key] = cleanField(label, field, value)
  }
  return out
}

/** 深合并：对象递归，字符串叶子直接覆盖（空串即清空）。 */
function mergeInto(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (isPlainObject(value) && isPlainObject(target[key])) mergeInto(target[key], value)
    else target[key] = value
  }
  return target
}

/** 写同目录临时文件再 rename 覆盖；目录不存在先建，权限尽力收窄。 */
async function writeConfigFile(path, config) {
  await mkdir(dirname(path), { recursive: true })
  const temp = `${path}.${process.pid}-${randomUUID().slice(0, 8)}.tmp`
  await writeFile(temp, `${JSON.stringify(config, null, 2)}\n`, { encoding:'utf8',mode:0o600 })
  try {
    await rename(temp, path)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
  try {
    await chmod(path, 0o600)
  } catch {
    // Windows 没有 POSIX 权限位，忽略即可。
  }
}

let writes = Promise.resolve()
// The callback operates on a private copy. Both model sections are committed
// in one rename; a concurrent autosave cannot undo a previous model choice.
export function updateConfig(change) {
  const pending = writes.then(async()=>{
    const config = readConfig()
    await change(config)
    await writeConfigFile(configPath(), config)
    cache = null
    return publicSettings()
  })
  writes = pending.catch(()=>{})
  return pending
}

/** 保存一份 patch：白名单 + 校验 + 深合并 + 原子写入，返回脱敏视图。 */
export async function saveConfig(patch) {
  if (!isPlainObject(patch)) throw new Error('配置项不合法：需要一个 JSON 对象')
  const picked = collect(patch, FIELDS, '', {})
  return updateConfig(config=>{
    for (const kind of ['llm','image']) {
      const values=picked[kind]
      if (values && config[kind].route && ['provider','endpoint','apiKey'].some(key=>key in values)) {
        throw new Error('请到「LLM 配置」修改连接方式和凭据。')
      }
    }
    mergeInto(config,picked)
  })
}

/** 把配置里的 postsRoot 应用到 store 与 settings 的运行时。 */
export function applyConfig() {
  const postsRoot = readConfig().postsRoot || undefined
  configureStore({ postsRoot })
  configureSettings({ postsRoot })
}

// Credential records belong to this plugin and one exact transport. An edited
// host, protocol or route cannot reuse a key from the old connection.
import { createHash, randomUUID } from 'node:crypto'

let getStore
export function bindModelKeys(ctx) {
  const lookup = () => ctx.get?.('credentials')
  getStore = lookup
  return () => { if (getStore === lookup) getStore = undefined }
}

export function credentialsAvailable() {
  try {
    const store = getStore?.()
    return !!(store?.modifyRecord && store?.readRecord && store?.deleteRecord)
  } catch { return false }
}

function recordKey(kind, source) {
  const { credentialId, endpoint, route, protocol } = source
  if (!['llm','image'].includes(kind) || !/^[a-f0-9-]{36}$/.test(credentialId)) throw new Error('无效的凭据引用。')
  const binding = createHash('sha256').update(JSON.stringify([kind,route,protocol,endpoint])).digest('hex').slice(0,24)
  return `tjing-luozhi/${kind}-${binding}-${credentialId}`
}

export async function resolveModelKey(kind, source) {
  // Pre-existing standalone installations can still use their original key.
  if (!source.credentialId) return String(source.apiKey || '').trim()
  try {
    const stored = await getStore().readRecord(recordKey(kind,source))
    if (stored?.kind==='api-key' && stored.key?.trim()) return stored.key.trim()
  } catch { /* never surface store diagnostics or credential contents */ }
  throw new Error('未能读取该接口的凭据。请在「LLM 配置」中重新填写 API Key。')
}

export async function storeModelKey(kind, source, secret) {
  if (!credentialsAvailable()) throw new Error('DSH 凭据服务不可用，未保存密钥。')
  const next = {...source,credentialId:randomUUID(),apiKey:''}
  try {
    await getStore().modifyRecord(recordKey(kind,next),async()=>({kind:'api-key', key:secret}))
    if (await resolveModelKey(kind,next) !== secret) throw new Error()
    return next
  } catch {
    await deleteModelKey(kind,next)
    throw new Error('DSH 无法保存 API Key，配置未更改。')
  }
}

export async function deleteModelKey(kind, source) {
  if (!source?.credentialId) return
  try { await getStore().deleteRecord(recordKey(kind,source)) } catch { /* obsolete records cannot be used by the new endpoint */ }
}

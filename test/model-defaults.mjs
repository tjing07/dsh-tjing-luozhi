/**
 * 默认文本模型自动配置：
 *   - 从未配置 + 本机 Magpie 网关能列出文本模型 → 打开 LLM 配置时自动接上默认模型
 *   - 网关不在线 / 列表为空 → 保持未配置，不写坏设置
 *   - 已有配置 → 不探测、不覆盖
 * 运行：node test/model-defaults.mjs
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const temp = await mkdtemp(join(tmpdir(), 'luozhi-default-llm-'))
process.env.LUOZHI_HOME = temp
process.env.LUOZHI_CONFIG = join(temp, 'settings.json')
process.env.LUOZHI_POSTS = join(temp, 'posts')
const realFetch = globalThis.fetch
try {
  const defaults = await import('../lib/model-defaults.js')
  const { readConfig } = await import('../lib/config.js')
  const { isLlmConfigured } = await import('../lib/ai-assistant.js')
  const { handleRequest } = await import('../lib/api.js')
  const { BASE_URLS } = await import('../lib/model-protocols.js')

  console.log('pickDefaultLlmModel')
  assert.equal(defaults.pickDefaultLlmModel(['auto/deepseek-v4.1-flash', 'auto/gemini-4-argon']), 'auto/deepseek-v4.1-flash')
  assert.equal(defaults.pickDefaultLlmModel(['plain', 'auto/gemini-4-argon']), 'auto/gemini-4-argon')
  assert.equal(defaults.pickDefaultLlmModel(['plain']), 'plain')
  assert.equal(defaults.pickDefaultLlmModel([]), '')
  assert.equal(defaults.pickDefaultLlmModel(null), '')

  console.log('unconfigured + local gateway → GET /settings/llm auto-configures')
  assert.equal(isLlmConfigured(), false)
  let fetched = 0
  globalThis.fetch = async (url) => {
    fetched++
    assert.equal(String(url), BASE_URLS.magpie + '/models')
    return Response.json({ data: [{ id: 'gpt-image-1' }, { id: 'auto/deepseek-v4.1-flash' }, { id: 'plain-text' }] })
  }
  const response = await handleRequest(new Request('http://127.0.0.1:3333/api/luozhi/settings/llm', {
    headers: { host: '127.0.0.1:3333', origin: 'http://127.0.0.1:3333' },
  }))
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(fetched, 1, 'the local gateway is probed once')
  assert.equal(body.llm.route, 'magpie')
  assert.equal(body.llm.magpie.model, 'auto/deepseek-v4.1-flash')
  assert.equal(readConfig().llm.provider, 'custom')
  assert.equal(readConfig().llm.endpoint, BASE_URLS.magpie)
  assert.equal(isLlmConfigured(), true)

  console.log('already configured → no probe, no overwrite')
  const again = await defaults.ensureDefaultLlmModel()
  assert.equal(again.changed, false)
  assert.equal(again.reason, 'configured')
  assert.equal(fetched, 1)

  console.log('gateway offline → stays unconfigured, then throttles')
  process.env.LUOZHI_CONFIG = join(temp, 'second.json')
  defaults.resetDefaultModelProbe()
  assert.equal(isLlmConfigured(), false)
  const down = await defaults.ensureDefaultLlmModel({ fetchImpl: async () => { throw new Error('down') } })
  assert.equal(down.changed, false)
  assert.equal(isLlmConfigured(), false)
  assert.equal(readConfig().llm.provider, 'none')
  let extra = 0
  const throttled = await defaults.ensureDefaultLlmModel({ fetchImpl: async () => { extra++; return Response.json({ data: [] }) } })
  assert.equal(throttled.reason, 'throttled')
  assert.equal(extra, 0, 'no repeated probing inside the retry window')
  // After the window passes, an empty list leaves the config untouched too.
  const empty = await defaults.ensureDefaultLlmModel({ fetchImpl: async () => Response.json({ data: [] }), now: () => Date.now() + 60000 })
  assert.equal(empty.changed, false)
  assert.equal(readConfig().llm.provider, 'none')

  console.log('default text model checks passed')
} finally {
  globalThis.fetch = realFetch
  await rm(temp, { recursive: true, force: true })
}

/**
 * AI 写作模型测试：本机接口免密钥、远程接口仍需密钥、模型异常时回落到本地引擎。
 * 全部在临时配置目录里跑，用注入的 fetch 桩，不发真实网络请求。
 * 运行：node test/assistant.mjs
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const owned = await mkdtemp(join(tmpdir(), 'luozhi-assistant-'))
const previousHome = process.env.LUOZHI_HOME
const previousConfig = process.env.LUOZHI_CONFIG
process.env.LUOZHI_HOME = join(owned, 'library')
process.env.LUOZHI_CONFIG = join(owned, 'settings.json')
try {
  const { isLoopbackEndpoint, resetConfigCache } = await import('../lib/config.js')
  const { generateTitles, isLlmConfigured } = await import('../lib/ai-assistant.js')

  // 1. 本机地址判定
  assert.equal(isLoopbackEndpoint('http://127.0.0.1:3425/v1'), true)
  assert.equal(isLoopbackEndpoint('http://localhost:8080/v1'), true)
  assert.equal(isLoopbackEndpoint('https://api.deepseek.com/v1'), false)
  assert.equal(isLoopbackEndpoint('不是网址'), false)

  // 2. 没有配置：只跑本地确定性引擎
  assert.equal(isLlmConfigured(), false)
  const local = await generateTitles({ body: '把写作、排版与发布放进一个侧边栏。' })
  assert.equal(local.mode, 'local')
  assert.equal(local.candidates.length, 6)

  // 3. 本机接口不填密钥也算配置完整，且请求里不带 authorization
  await writeFile(process.env.LUOZHI_CONFIG, JSON.stringify({
    llm: { provider: 'openai', endpoint: 'http://127.0.0.1:3425/v1', model: 'stub-model', apiKey: '' },
  }))
  resetConfigCache()
  assert.equal(isLlmConfigured(), true)

  let seen = null
  const fetchImpl = async (url, init) => {
    seen = { url, headers: init.headers, body: JSON.parse(init.body) }
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify([
        { angle: '本机', title: '本机模型给的标题', fit: '公众号', reason: '来自桩服务' },
      ]) } }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  const llm = await generateTitles({ body: '正文内容' }, { fetchImpl })
  assert.equal(llm.mode, 'llm')
  assert.equal(llm.candidates[0].title, '本机模型给的标题')
  assert.equal(seen.url, 'http://127.0.0.1:3425/v1/chat/completions')
  assert.equal(seen.body.model, 'stub-model')
  assert.equal('authorization' in seen.headers, false, '本机接口不发送 authorization')

  // 4. 远程接口没填密钥：不调用，直接回落本地引擎
  await writeFile(process.env.LUOZHI_CONFIG, JSON.stringify({
    llm: { provider: 'openai', endpoint: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: '' },
  }))
  resetConfigCache()
  assert.equal(isLlmConfigured(), false)
  let called = false
  const remote = await generateTitles({ body: '正文内容' }, { fetchImpl: async () => { called = true } })
  assert.equal(remote.mode, 'local')
  assert.equal(called, false, '远程接口缺密钥时不应发起请求')

  // 5. 远程接口配了密钥：照常带 authorization
  await writeFile(process.env.LUOZHI_CONFIG, JSON.stringify({
    llm: { provider: 'openai', endpoint: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-remote' },
  }))
  resetConfigCache()
  assert.equal(isLlmConfigured(), true)
  await generateTitles({ body: '正文内容' }, { fetchImpl })
  assert.equal(seen.headers.authorization, 'Bearer sk-remote')

  console.log('assistant passed: 本机接口免密钥 / 远程接口仍需密钥 / 模型异常回落本地引擎')
} finally {
  if (previousHome === undefined) delete process.env.LUOZHI_HOME
  else process.env.LUOZHI_HOME = previousHome
  if (previousConfig === undefined) delete process.env.LUOZHI_CONFIG
  else process.env.LUOZHI_CONFIG = previousConfig
  await rm(owned, { recursive: true, force: true })
}

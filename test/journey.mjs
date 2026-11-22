/**
 * 端到端旅程：完全通过浏览器会用的那套接口走一遍
 * 写作 → 排版 → 配图 → 发布，外部平台用本地桩服务代替。
 * 全程在临时库里跑，不触碰真实笔记。运行：node test/journey.mjs
 */

import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const owned = await mkdtemp(join(tmpdir(), 'luozhi-journey-'))
const previousHome = process.env.LUOZHI_HOME
const previousConfig = process.env.LUOZHI_CONFIG
process.env.LUOZHI_HOME = join(owned, 'library')
process.env.LUOZHI_CONFIG = join(owned, 'settings.json')

const requests = []
const server = createServer((request, response) => {
  let body = ''
  request.on('data', (chunk) => { body += chunk })
  request.on('end', () => {
    const url = new URL(request.url, 'http://127.0.0.1')
    requests.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), body })
    response.setHeader('content-type', 'application/json; charset=utf-8')
    if (url.pathname === '/cgi-bin/token') {
      response.end(JSON.stringify({ access_token: 'journey-token', expires_in: 7200 }))
      return
    }
    if (url.pathname === '/cgi-bin/material/add_material') {
      response.end(JSON.stringify({ media_id: 'journey-media' }))
      return
    }
    if (url.pathname === '/cgi-bin/draft/add') {
      response.end(JSON.stringify({ media_id: 'journey-draft' }))
      return
    }
    if (url.pathname === '/2/tweets') {
      response.end(JSON.stringify({ data: { id: `tweet-${requests.filter((row) => row.path === '/2/tweets').length}` } }))
      return
    }
    response.statusCode = 404
    response.end(JSON.stringify({ error: 'not found' }))
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${server.address().port}`

try {
  const { handleRequest, registerApi } = await import('../lib/api.js')

  // 用真实的 Connection 注册路径，而不是直接调 handleRequest。
  const routes = new Map()
  const connection = { fetch: { register(route) { routes.set(route.path, route); return async () => routes.delete(route.path) } } }
  const scope = { connection, effect(fn) { fn() } }
  let start
  registerApi({ inject(names, callback) { start = callback } })
  start(scope)

  const call = async (path, init = {}, { raw = false } = {}) => {
    const route = routes.get(path.split('?')[0])
    assert.ok(route, `route missing: ${path}`)
    const response = await route.fetch(new Request(`http://logical.invalid${path}`, init))
    if (raw) return { status: response.status, headers: response.headers, bytes: await response.arrayBuffer() }
    const text = await response.text()
    return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers }
  }
  const post = (path, body) => call(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-luozhi-request': '1' },
    body: JSON.stringify(body),
  })

  // 1. 写作：空库，保存一篇带两个小节的文章。
  let result = await call('/api/luozhi/posts')
  assert.equal(result.status, 200)
  assert.deepEqual(result.body.posts, [])

  const markdown = '## 为什么写字\n\n写作是把想法从脑子里搬到纸上的过程。\n\n## 怎么开始\n\n每天三百字，先写完再改。\n'
  result = await post('/api/luozhi/post', { title: '写字的理由', body: markdown, tags: ['写作', '效率'] })
  assert.equal(result.status, 200)
  assert.equal(result.body.created, true)
  const id = result.body.post.id
  assert.match(id, /^[a-z0-9][a-z0-9-]{0,63}$/)
  console.log(`  ok   写作：保存为 ${id}`)

  result = await call('/api/luozhi/posts')
  assert.equal(result.body.posts.length, 1)

  // 2. 排版：六个平台都能渲染，公众号带主题。
  for (const platform of ['wechat', 'xiaohongshu', 'x', 'toutiao', 'douyin', 'blog']) {
    const rendered = await call(`/api/luozhi/render?id=${id}&platform=${platform}&theme=mist`)
    assert.equal(rendered.status, 200, platform)
    assert.equal(rendered.body.platform, platform)
    assert.ok(rendered.body.label.length > 0)
  }
  const wechat = await call(`/api/luozhi/render?id=${id}&platform=wechat&theme=ink`)
  assert.match(wechat.body.variant.html, /<section style="/)
  const toutiao = await call(`/api/luozhi/render?id=${id}&platform=toutiao`)
  assert.ok(toutiao.body.variant.text.includes('写字的理由'))
  console.log('  ok   排版：六个平台渲染通过')

  // 3. 配图：建议 → 离线封面 → 浏览器光栅化回传 PNG。
  const plan = await call(`/api/luozhi/images/plan?id=${id}`)
  assert.equal(plan.status, 200)
  assert.ok(plan.body.slots.length >= 2)
  assert.equal(plan.body.slots[0].role, 'cover')

  const cover = await post('/api/luozhi/images/cover', { id, theme: 'ink' })
  assert.equal(cover.status, 200)
  assert.match(cover.body.svg, /^<svg[\s\S]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.ok(cover.body.path.endsWith('cover-ink.svg'))

  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const saved = await post('/api/luozhi/images/save', { id, dataUrl: png, slot: 'cover' })
  assert.equal(saved.status, 200)
  assert.match(saved.body.name, /^cover-.*\.png$/)

  const asset = await call(`/api/luozhi/asset?id=${id}&name=${encodeURIComponent(saved.body.name)}`, {}, { raw: true })
  assert.equal(asset.status, 200)
  assert.equal(asset.headers.get('content-type'), 'image/png')
  assert.ok(asset.bytes.byteLength > 8)
  console.log('  ok   配图：建议、离线封面、PNG 回传与读取')

  // 4. 设置：写入账号，接口只回脱敏视图。
  result = await post('/api/luozhi/settings', {
    image: { provider: 'openai', endpoint: 'https://api.openai.com/v1', model: 'gpt-image-1' },
    accounts: { wechat: { appId: 'wx-journey', appSecret: 'secret-journey', author: '落纸', apiBase: base }, x: { bearerToken: 'x-journey', apiBase: base } },
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.settings.accounts.wechat.hasSecret, true)
  assert.equal(JSON.stringify(result.body).includes('secret-journey'), false, '密钥不能回传给浏览器')
  console.log('  ok   设置：写入并脱敏')

  // 5. 发布预演：不发起任何外部请求。
  const before = requests.length
  const dry = await post('/api/luozhi/publish', { id, platforms: ['wechat', 'xiaohongshu', 'x', 'toutiao'], dryRun: true })
  assert.equal(dry.status, 200)
  assert.equal(dry.body.ok, true, JSON.stringify(dry.body.results))
  assert.equal(requests.length, before, '预演不得发外部请求')
  assert.equal(dry.body.results.length, 4)
  console.log('  ok   发布预演：零外部请求')

  // 6. 真实发布：公众号草稿 + X 线程打到本地桩服务。
  const sent = await post('/api/luozhi/publish', { id, platforms: ['wechat', 'x'], dryRun: false })
  assert.equal(sent.status, 200)
  assert.equal(sent.body.ok, true, JSON.stringify(sent.body.results))
  const wechatResult = sent.body.results.find((row) => row.platform === 'wechat')
  const xResult = sent.body.results.find((row) => row.platform === 'x')
  assert.equal(wechatResult.ok, true, wechatResult.error)
  assert.equal(xResult.ok, true, xResult.error)
  assert.ok(requests.some((row) => row.path === '/cgi-bin/draft/add'))
  assert.ok(requests.some((row) => row.path === '/2/tweets'))
  const draft = requests.find((row) => row.path === '/cgi-bin/draft/add')
  const draftBody = JSON.parse(draft.body)
  assert.equal(draftBody.articles[0].thumb_media_id, 'journey-media')
  assert.equal(draftBody.articles[0].title, '写字的理由')
  console.log('  ok   发布：公众号草稿与 X 线程')

  // 7. 发布包落盘：文案、图片、说明齐全。
  const bundleDir = join(process.env.LUOZHI_HOME, 'posts', id, 'publish')
  const files = await readdir(bundleDir)
  for (const name of ['wechat.html', 'xiaohongshu.txt', 'x-thread.txt', 'toutiao.txt', 'douyin.txt', 'blog.md', '发布说明.md']) {
    assert.ok(files.includes(name), `发布包缺少 ${name}`)
  }
  assert.ok((await readdir(join(bundleDir, 'images'))).some((name) => name.endsWith('.png')))
  assert.match(await readFile(join(bundleDir, '发布说明.md'), 'utf8'), /公众号/)
  console.log('  ok   发布包：文案、图片与说明')

  // 8. 删除仍是可恢复的。
  const trashed = await post('/api/luozhi/trash', { id })
  assert.equal(trashed.status, 200)
  assert.equal(trashed.body.trashed, true)
  assert.ok((await readdir(join(process.env.LUOZHI_HOME, 'trash'))).length === 1)
  assert.deepEqual((await call('/api/luozhi/posts')).body.posts, [])
  console.log('  ok   删除：移入可恢复备份')

  console.log('')
  console.log('journey passed: 写作 → 排版 → 配图 → 设置 → 预演 → 发布 → 发布包 → 可恢复删除')
} finally {
  await new Promise((resolve) => server.close(resolve))
  if (previousHome === undefined) delete process.env.LUOZHI_HOME
  else process.env.LUOZHI_HOME = previousHome
  if (previousConfig === undefined) delete process.env.LUOZHI_CONFIG
  else process.env.LUOZHI_CONFIG = previousConfig
  await rm(owned, { recursive: true, force: true })
}

import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readdir, lstat, readFile, rm, symlink, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'

// All mutations are confined to a fresh owned directory. Never read, move, or
// remove notes from the user's library, including when a check fails.
const owned = await mkdtemp(join(tmpdir(), 'luozhi-api-'))
assert.equal(dirname(resolve(owned)), resolve(tmpdir()))
assert.match(basename(owned), /^luozhi-api-/)
const home = join(owned, 'library')
const previousHome = process.env.LUOZHI_HOME
const previousConfig = process.env.LUOZHI_CONFIG
process.env.LUOZHI_HOME = home
process.env.LUOZHI_CONFIG = join(owned, 'settings.json')
try {
  const { createPost, readPost, listPosts, trashPost } = await import('../lib/store.js')
  const { handleRequest, registerApi, GET_ROUTES, POST_ROUTES } = await import('../lib/api.js')
  // 路由数以导出表为准：表里每一条都必须恰好注册一次，不能多也不能少。
  const expectedRoutes = [...new Set([...GET_ROUTES, ...POST_ROUTES])]
  const request = (path, init = {}) => new Request(`http://127.0.0.1:62585${path}`, {
    ...init, headers: { host: '127.0.0.1:62585', ...init.headers },
  })
  const deletion = (id, headers = {}) => request('/api/luozhi/trash', {
    method: 'POST', headers: { origin: 'http://127.0.0.1:62585', 'content-type': 'application/json', 'x-luozhi-request': '1', ...headers },
    body: JSON.stringify({ id }),
  })
  const post = await createPost({ title: 'API test', markdown: '# 正文\n\n完整内容' })
  await writeFile(join(post.paths.assets, 'asset.txt'), 'kept asset', 'utf8')
  let response = await handleRequest(request('/api/luozhi/posts'))
  assert.equal(response.status, 200)
  assert.equal((await response.json()).posts[0].id, post.id)
  for (const path of ['/api/luozhi/posts', `/api/luozhi/post?id=${post.id}`, '/api/luozhi/post?id=missing']) {
    response = await handleRequest(request(path, { method: 'HEAD' }))
    assert.equal(await response.text(), '', 'HEAD never returns a body, including errors')
  }
  assert.equal((await handleRequest(request('/api/luozhi/posts', { method: 'PUT' }))).status, 405)
  assert.equal((await handleRequest(request('/api/luozhi/post?id=missing'))).status, 404)
  assert.equal((await handleRequest(request('/api/luozhi/posts', { headers: { host: 'evil.example' } }))).status, 403)
  assert.equal((await handleRequest(deletion(post.id, { origin: 'http://evil.example' }))).status, 403)
  assert.equal((await handleRequest(deletion(post.id, { origin: '' }))).status, 403)
  assert.equal((await handleRequest(deletion(post.id, { 'x-luozhi-request': '' }))).status, 403)
  assert.equal((await handleRequest(deletion(post.id, { 'content-type': 'text/plain' }))).status, 415)
  assert.equal((await handleRequest(deletion('../escape'))).status, 400)
  assert.equal((await handleRequest(deletion('missing'))).status, 404)
  assert.equal((await readPost(post.id)).body, post.body, 'rejected requests leave source intact')
  response = await handleRequest(deletion(post.id))
  const moved = await response.json()
  assert.equal(response.status, 200)
  assert.equal(moved.ok, true)
  assert.equal(moved.id, post.id)
  assert.equal(moved.trashed, true)
  assert.equal(dirname(moved.path), join(home, 'trash'))
  assert.match(await readFile(join(moved.path, 'post.md'), 'utf8'), /完整内容/)
  assert.equal(await readFile(join(moved.path, 'assets', 'asset.txt'), 'utf8'), 'kept asset')
  assert.equal((await listPosts()).length, 0)
  assert.equal((await handleRequest(deletion(post.id))).status, 404, 'repeating a deletion never removes another note')

  // Test an existing post against a real junction; a nonexistent post would
  // throw ENOENT before the symlink guard, falsely appearing to test safety.
  const guarded = await createPost({ title: 'Guarded note', markdown: 'must stay' })
  const trashRoot = join(home, 'trash')
  const archiveRoot = join(home, 'archive-fixture')
  const outside = join(owned, 'outside')
  await mkdir(outside)
  // Both paths are inside the freshly created library; retain the first backup.
  const { rename } = await import('node:fs/promises')
  assert.equal(dirname(trashRoot), home)
  assert.equal(dirname(archiveRoot), home)
  await rename(trashRoot, archiveRoot)
  let linked = false
  try {
    try { await symlink(outside, trashRoot, process.platform === 'win32' ? 'junction' : 'dir'); linked = true }
    catch (error) {
      if (!['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) throw error
      console.log(`SKIP junction fixture creation (${error.code})`)
    }
    if (linked) {
      await assert.rejects(trashPost(guarded.id), /trash path/, 'existing trash junction must be rejected')
      assert.equal((await readPost(guarded.id)).body, 'must stay')
      assert.deepEqual(await readdir(outside), [], 'nothing moved outside the library')
      console.log('PASS real trash junction guard')
    }
  } finally {
    if (linked) { assert.ok((await lstat(trashRoot)).isSymbolicLink()); await unlink(trashRoot) }
    await rename(archiveRoot, trashRoot)
  }

  // 写作 → 排版 → 配图 → 发布的完整接口链，全部在临时库里跑。
  const pipeline = await createPost({ title: '接口流水线', markdown: '## 小节一\n\n正文内容\n\n## 小节二\n\n更多内容' })
  await writeFile(join(pipeline.paths.assets, 'cover.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))

  response = await handleRequest(request(`/api/luozhi/render?id=${pipeline.id}&platform=wechat&theme=mist`))
  assert.equal(response.status, 200)
  const rendered = await response.json()
  assert.equal(rendered.platform, 'wechat')
  assert.match(rendered.variant.html, /<section style="/)
  assert.deepEqual(rendered.issues, [])

  response = await handleRequest(request(`/api/luozhi/render?id=${pipeline.id}&platform=toutiao`))
  assert.equal(response.status, 200)
  const toutiaoRender = await response.json()
  assert.ok(toutiaoRender.variant.text.includes('接口流水线'))
  assert.match(toutiaoRender.variant.html, /<section style="/, '非公众号平台也返回富文本 HTML 预览')
  assert.equal((await handleRequest(request(`/api/luozhi/render?id=${pipeline.id}&platform=nope`))).status, 400)

  // 新主题在高饱和主题下也能渲染，且主题白名单不再局限于四个。
  response = await handleRequest(request(`/api/luozhi/render?id=${pipeline.id}&platform=wechat&theme=indigo`))
  assert.equal(response.status, 200)
  assert.match((await response.json()).variant.html, /#3F5BD9/, 'indigo 主题的强调色生效')
  response = await handleRequest(request(`/api/luozhi/render?id=${pipeline.id}&platform=xiaohongshu&theme=vermilion`))
  assert.equal(response.status, 200)
  assert.match((await response.json()).variant.html, /#D4493E/, '小红书预览也用主题色')

  response = await handleRequest(request(`/api/luozhi/images/plan?id=${pipeline.id}`))
  assert.equal(response.status, 200)
  const plan = await response.json()
  assert.ok(plan.slots.some((slot) => slot.role === 'cover'))
  assert.ok(plan.slots.some((slot) => slot.role === 'inline'))

  response = await handleRequest(request(`/api/luozhi/asset?id=${pipeline.id}&name=cover.png`))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'image/png')
  assert.equal((await response.arrayBuffer()).byteLength, 4)
  assert.equal((await handleRequest(request(`/api/luozhi/asset?id=${pipeline.id}&name=../post.md`))).status, 400)
  assert.equal((await handleRequest(request(`/api/luozhi/asset?id=${pipeline.id}&name=missing.png`))).status, 404)

  const postJson = (path, body, headers = {}) => request(path, {
    method: 'POST',
    headers: { origin: 'http://127.0.0.1:62585', 'content-type': 'application/json', 'x-luozhi-request': '1', ...headers },
    body: JSON.stringify(body),
  })

  // 讲稿：GET /deck 返回大纲与逐页 HTML，POST /deck/save 写 variants/deck.html。
  response = await handleRequest(request(`/api/luozhi/deck?id=${pipeline.id}&theme=jade`))
  assert.equal(response.status, 200)
  const deck = await response.json()
  assert.equal(deck.theme, 'jade')
  assert.ok(Array.isArray(deck.slides) && deck.slides.length >= 3, 'deck outline has slides')
  assert.equal(deck.slides[0].kind, 'title')
  assert.ok(deck.html.length === deck.slides.length, 'one html per slide')
  assert.match(deck.html[0], /<section/, 'slide html is a section')
  const unknownTheme = await (await handleRequest(request(`/api/luozhi/deck?id=${pipeline.id}&theme=nonexistent`))).json()
  assert.equal(unknownTheme.theme, 'ink', 'unknown theme falls back to ink')
  assert.equal((await handleRequest(request(`/api/luozhi/deck?id=nope`))).status, 404)

  response = await handleRequest(postJson('/api/luozhi/deck/save', { id: pipeline.id, theme: 'vermilion' }))
  assert.equal(response.status, 200)
  const deckSaved = await response.json()
  assert.equal(deckSaved.ok, true)
  assert.equal(deckSaved.theme, 'vermilion')
  assert.ok(deckSaved.total >= 3)
  assert.match(deckSaved.path, /deck\.html$/)
  const deckFile = await readFile(deckSaved.path, 'utf8')
  assert.match(deckFile, /<!DOCTYPE html>/)
  assert.ok(deckFile.includes('#D4493E'), 'vermilion theme colors in exported deck')

  response = await handleRequest(postJson('/api/luozhi/images/cover', { id: pipeline.id, theme: 'paper' }))
  assert.equal(response.status, 200)
  const cover = await response.json()
  assert.equal(cover.ok, true)
  assert.match(cover.svg, /<svg[^>]*xmlns/)

  response = await handleRequest(postJson('/api/luozhi/images/save', {
    id: pipeline.id,
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    slot: 'cover',
  }))
  assert.equal(response.status, 200)
  assert.match((await response.json()).name, /^cover-.*\.png$/)
  assert.equal((await handleRequest(postJson('/api/luozhi/images/save', { id: pipeline.id, dataUrl: 'nope' }))).status, 400)
  assert.equal((await handleRequest(postJson('/api/luozhi/images/generate', { id: pipeline.id, prompt: 'x' }))).status, 400)

  // 配图写回正文：按锚点插到指定小节，并把新正文回传给客户端，编辑器才能立刻看到图。
  response = await handleRequest(postJson('/api/luozhi/images/insert', { id: pipeline.id, name: 'cover.png', anchorHeading: '小节一' }))
  assert.equal(response.status, 200)
  const inserted = await response.json()
  assert.equal(inserted.ok, true)
  assert.equal(inserted.placed, 'anchor')
  assert.equal(inserted.anchorHeading, '小节一')
  // 默认不写替代文本：正文里不会出现「配图」这类与文章无关的字样
  assert.ok(inserted.body.includes(`![](/api/luozhi/asset?id=${pipeline.id}&name=cover.png)`), inserted.body)
  assert.equal(inserted.body.includes('![配图]'), false)
  assert.ok(inserted.body.indexOf('![') < inserted.body.indexOf('## 小节二'), '图片落在「小节一」里，不是文末')
  assert.equal((await readPost(pipeline.id)).body, inserted.body, '插入结果已经落盘')
  // 段落序号插入：在文章中间任意段落配图
  response = await handleRequest(postJson('/api/luozhi/images/insert', { id: pipeline.id, name: 'cover.png', afterParagraph: 1 }))
  const atParagraph = await response.json()
  assert.equal(response.status, 200)
  assert.equal(atParagraph.placed, 'paragraph')
  assert.equal(atParagraph.afterParagraph, 1)
  assert.ok(atParagraph.body.includes('![]('), atParagraph.body)
  response = await handleRequest(postJson('/api/luozhi/images/insert', { id: pipeline.id, name: 'cover.png' }))
  const appended = await response.json()
  assert.equal(appended.placed, 'tail')
  assert.ok(appended.body.trimEnd().endsWith('cover.png)'), '没有锚点时追加到文末')
  // 封面走文首：position 优先于 anchorHeading，且落在标题之后、正文之前。
  response = await handleRequest(postJson('/api/luozhi/images/insert', { id: pipeline.id, name: 'cover.png', position: 'top', alt: '封面' }))
  const topped = await response.json()
  assert.equal(response.status, 200)
  assert.equal(topped.placed, 'top')
  assert.equal(topped.anchorHeading, '')
  assert.ok(topped.body.startsWith('![封面](/api/luozhi/asset'), topped.body.slice(0, 80))
  assert.equal(topped.body.split('![封面]').length - 1, 1, '封面只插一次')
  assert.equal((await readPost(pipeline.id)).body, topped.body, '文首插入也已落盘')
  assert.equal((await handleRequest(postJson('/api/luozhi/images/insert', { id: pipeline.id, name: 'missing.png' }))).status, 404)
  assert.equal((await handleRequest(postJson('/api/luozhi/images/insert', { id: pipeline.id, name: '../post.md' }))).status, 400)
  assert.equal((await handleRequest(postJson('/api/luozhi/images/insert', { id: pipeline.id }))).status, 400)
  // 插图之后公众号排版仍要能渲染成 <img>，否则发布时图就丢了。
  response = await handleRequest(request(`/api/luozhi/render?id=${pipeline.id}&platform=wechat`))
  assert.equal(response.status, 200)
  assert.match((await response.json()).variant.html, /<img src="\/api\/luozhi\/asset\?id=[^"]*cover\.png"/)

  response = await handleRequest(postJson('/api/luozhi/settings', { postsRoot: join(owned, 'custom-posts') }))
  assert.equal(response.status, 200)
  const saved = await response.json()
  assert.equal(saved.settings.customized, true)
  response = await handleRequest(request('/api/luozhi/settings'))
  assert.equal((await response.json()).settings.postsRoot, join(owned, 'custom-posts'))
  assert.equal((await handleRequest(postJson('/api/luozhi/settings', { postsRoot: 'relative/path' }))).status, 400)
  await handleRequest(postJson('/api/luozhi/settings', { postsRoot: '' }))

  response = await handleRequest(postJson('/api/luozhi/publish', { id: pipeline.id, platforms: ['wechat', 'xiaohongshu'], dryRun: true }))
  assert.equal(response.status, 200)
  const published = await response.json()
  assert.equal(published.ok, true)
  assert.equal(published.results.length, 2)
  assert.ok(published.results.every((row) => row.ok))
  assert.equal((await handleRequest(postJson('/api/luozhi/publish', { id: pipeline.id, platforms: ['myspace'] }))).status, 400)

  response = await handleRequest(postJson('/api/luozhi/post', { title: '', body: '# 从正文取标题\n\n内容' }))
  assert.equal(response.status, 200)
  const created = await response.json()
  assert.equal(created.created, true)
  assert.equal(created.post.title, '从正文取标题')
  response = await handleRequest(postJson('/api/luozhi/post', { id: created.post.id, title: '改过的标题', body: '新正文' }))
  const updated = await response.json()
  assert.equal(updated.created, false)
  assert.equal(updated.post.id, created.post.id)
  assert.equal(updated.post.title, '改过的标题')
  assert.equal((await readPost(created.post.id)).body, '新正文')

  // Exercise the documented exact Connection adapter, not a simulated browser.
  const routes = new Map()
  const effects = []
  const connection = { fetch: { register(route) {
    if (routes.has(route.path)) throw new Error('duplicate exact route')
    routes.set(route.path, route)
    return async () => { routes.delete(route.path) }
  } } }
  const scope = { connection, effect(fn) { effects.push(fn()) } }
  let start
  assert.equal(registerApi({ inject(names, callback) { assert.deepEqual(names, ['connection']); start = callback } }), true)
  assert.equal(routes.size, 0, 'waits for Connection instead of racing webServer startup')
  start(scope)
  assert.equal(routes.size, expectedRoutes.length, `registered ${[...routes.keys()].join(', ')}`)
  for (const path of expectedRoutes) assert.ok(routes.has(path), `missing route ${path}`)
  const listRoute = routes.get('/api/luozhi/posts')
  const trashRoute = routes.get('/api/luozhi/trash')
  assert.deepEqual(listRoute.methods, ['GET', 'HEAD'])
  assert.deepEqual(trashRoute.methods, ['POST'])
  assert.equal(trashRoute.requestBody, 'buffered')
  assert.deepEqual(routes.get('/api/luozhi/post').methods, ['GET', 'HEAD', 'POST'])
  for (const path of ['/api/luozhi/render', '/api/luozhi/asset', '/api/luozhi/images/plan']) {
    assert.deepEqual(routes.get(path).methods, ['GET', 'HEAD'], path)
  }
  for (const path of ['/api/luozhi/settings','/api/luozhi/settings/model','/api/luozhi/settings/image-model','/api/luozhi/settings/llm']) {
    assert.deepEqual(routes.get(path).methods, ['GET', 'HEAD', 'POST'])
  }
  for (const path of ['/api/luozhi/publish', '/api/luozhi/images/cover', '/api/luozhi/images/insert']) {
    assert.deepEqual(routes.get(path).methods, ['POST'], path)
  }
  response = await listRoute.fetch(new Request('http://logical.invalid/api/luozhi/posts'))
  assert.equal(response.status, 200, 'an already-admitted shell request needs no fake Host or Origin')
  response = await trashRoute.fetch(new Request('http://logical.invalid/api/luozhi/trash', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-luozhi-request': '1' }, body: JSON.stringify({ id: guarded.id }),
  }))
  assert.equal(response.status, 200, 'POST is dispatched by Connection, not a GET-only WebServer resource')
  assert.equal((await response.json()).trashed, true)
  assert.throws(() => registerApi(scope), /duplicate/, 'duplicate registration errors are not swallowed')
  await Promise.all(effects.splice(0).map((dispose) => dispose()))
  assert.equal(routes.size, 0, 'asynchronous route disposal is preserved')
  assert.equal(registerApi(scope), true)
  assert.equal(routes.size, expectedRoutes.length, 'routes can mount after dispose/re-enable')
  await Promise.all(effects.splice(0).map((dispose) => dispose()))
  assert.equal(routes.size, 0)
  assert.equal(registerApi({}), false, 'tool-only deployments need no Connection')
  console.log('api passed: exact Connection routes, late registration, dispose/re-enable, HEAD, access checks and recoverable disk moves')
} finally {
  if (previousHome === undefined) delete process.env.LUOZHI_HOME
  else process.env.LUOZHI_HOME = previousHome
  if (previousConfig === undefined) delete process.env.LUOZHI_CONFIG
  else process.env.LUOZHI_CONFIG = previousConfig
  await rm(owned, { recursive: true, force: true })
}

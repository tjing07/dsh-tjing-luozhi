/**
 * 发布编排测试：用临时内容库和本地模拟服务器，验证发布包内容与接口调用。
 * 不联网：公众号与 X 都由 127.0.0.1 上的 http.createServer 扮演。
 * 运行：node test/publish.mjs
 */

import { createServer } from 'node:http'
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = await mkdtemp(join(tmpdir(), 'luozhi-publish-'))
const previousHome = process.env.LUOZHI_HOME
const previousConfig = process.env.LUOZHI_CONFIG
process.env.LUOZHI_HOME = home
process.env.LUOZHI_CONFIG = join(home, 'settings.json')

const failures = []
function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok   ${name}`)
  } else {
    failures.push(name)
    console.log(`  FAIL ${name} ${detail}`)
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** 是否存在。 */
async function exists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

/**
 * 起一个记录请求的本地服务器。handle 返回响应体对象。
 * 所有请求都记进 log.requests，并累加 log.total。
 */
async function startMock(handle) {
  const log = { requests: [], total: 0 }
  const server = createServer((request, response) => {
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      const url = new URL(request.url, 'http://127.0.0.1')
      const entry = {
        method: request.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        headers: request.headers,
        body,
      }
      log.requests.push(entry)
      log.total += 1
      const payload = handle(entry)
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(payload))
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  log.server = server
  log.base = `http://127.0.0.1:${server.address().port}`
  return log
}

/** 等 lib/config.js 就绪后导入发布模块；并行任务可能还没写完，最多等 5 分钟。 */
async function loadPublish() {
  const deadline = Date.now() + 5 * 60 * 1000
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await import(`../lib/publish.js?attempt=${attempt}`)
    } catch (error) {
      if (Date.now() > deadline) throw error
      console.log(`  等待依赖就绪（第 ${attempt} 次）：${error?.message ?? error}`)
      await sleep(15000)
    }
  }
}

const mocks = []
async function closeMocks() {
  for (const mock of mocks) {
    await new Promise((resolve) => mock.server.close(resolve))
  }
}

try {
  // 公众号模拟：token、素材、草稿三个接口。
  const wechat = await startMock((entry) => {
    if (entry.path === '/cgi-bin/token') return { access_token: 'token-abc', expires_in: 7200 }
    if (entry.path === '/cgi-bin/material/add_material') {
      return { media_id: 'cover-media-1', url: 'http://127.0.0.1/cover.png' }
    }
    if (entry.path === '/cgi-bin/draft/add') return { media_id: 'draft-1' }
    return { errcode: 404, errmsg: 'no such route' }
  })
  mocks.push(wechat)

  // 公众号错误模拟：token 直接回 errcode。
  const badWechat = await startMock((entry) => (
    entry.path === '/cgi-bin/token'
      ? { errcode: 40013, errmsg: 'invalid appid' }
      : { media_id: 'unused' }
  ))
  mocks.push(badWechat)

  // X 模拟：id 逐条递增。
  let tweetSequence = 0
  const x = await startMock((entry) => {
    if (entry.path !== '/2/tweets') return { errors: [{ detail: 'no such route' }] }
    tweetSequence += 1
    return { data: { id: `tweet-${tweetSequence}`, text: entry.body } }
  })
  mocks.push(x)

  // 配置文件：账号指向本地模拟服务器。
  await writeFile(process.env.LUOZHI_CONFIG, JSON.stringify({
    postsRoot: '',
    image: { provider: 'none', endpoint: 'https://api.openai.com/v1', model: '', apiKey: '', size: '1024x1024' },
    accounts: {
      wechat: { appId: 'wx-test-appid', appSecret: 'wx-test-secret', author: '落纸测试', apiBase: wechat.base },
      x: { bearerToken: 'x-test-token', apiBase: x.base },
    },
  }, null, 2), 'utf8')

  const publish = await loadPublish()
  const { createPost, readPost } = await import('../lib/store.js')
  const { PLATFORM_IDS } = await import('../lib/platforms.js')

  const markdown = `## 为什么是落纸

写作的人缺的不是工具，而是把一篇写到底的耐心。收藏夹越攒越厚，回看的人却越来越少；真正留下来的，是那些被自己重新写过一遍的句子。落纸只做一件事：让写下来的那一篇，能顺着不同平台的形状发出去，而不是在十个编辑器里复制十遍。母本只有一个，形状按平台来。

## 一条母本，六种形状

同一篇 Markdown 可以派生成公众号的富文本、小红书的短文案、X 的线程、头条号与抖音的图文，还有一篇原样的博客文章。每个平台的字数上限、图片顺序和交付方式都不一样，这些规则写在平台目录里，渲染器照着执行，模型不必自己记。

线程、图文、长文，先写清楚，再分发出去。落纸不替你决定写什么，只负责把已经写好的东西，按每个平台能接受的样子交出去。

> 收藏不是拥有，写出来才算数。
`

  const created = await createPost({
    title: '落纸：一条母本，六种形状的发布实验',
    markdown,
    tags: ['写作', '效率'],
    platforms: [],
  })
  const post = await readPost(created.id)

  await mkdir(post.paths.assets, { recursive: true })
  await writeFile(join(post.paths.assets, 'cover-ink.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"></svg>', 'utf8')
  await writeFile(join(post.paths.assets, 'shot-1.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  await writeFile(join(post.paths.assets, 'notes.txt'), '不是图片，不该被复制进发布包', 'utf8')

  console.log('prepareBundle')
  const bundle = await publish.prepareBundle(post)
  check('发布包在 publish/ 下', bundle.dir === join(post.paths.dir, 'publish'), bundle.dir)
  const expectedFiles = ['wechat.html', 'xiaohongshu.txt', 'x-thread.txt', 'toutiao.txt', 'douyin.txt', 'blog.md', '发布说明.md']
  for (const name of expectedFiles) {
    check(`生成 ${name}`, await exists(join(bundle.dir, name)), join(bundle.dir, name))
  }
  check('文件清单覆盖六个平台', bundle.files.length === 6, String(bundle.files.length))
  check('文件清单带路径与平台名', bundle.files.every((row) => row.path && row.label && row.platform))

  const wechatHtml = await readFile(join(bundle.dir, 'wechat.html'), 'utf8')
  check('公众号 HTML 内联样式', wechatHtml.includes('<section style=') && !wechatHtml.includes('class='))
  const toutiaoText = await readFile(join(bundle.dir, 'toutiao.txt'), 'utf8')
  check('头条文案以标题开头', toutiaoText.startsWith(post.title), toutiaoText.slice(0, 40))
  check('头条文案段落空行', toutiaoText.includes('\n\n'))
  const blogText = await readFile(join(bundle.dir, 'blog.md'), 'utf8')
  check('博客输出 Markdown 母本', blogText === post.body)

  console.log('发布包图片')
  const imageNames = (await readdir(join(bundle.dir, 'images'))).sort()
  check('复制了两张图片', bundle.images === 2, String(bundle.images))
  check('图片保持原名并排序', imageNames.join(',') === 'cover-ink.svg,shot-1.png', imageNames.join(','))
  check('非图片文件没被复制', !imageNames.includes('notes.txt'))

  console.log('发布说明')
  const readme = await readFile(join(bundle.dir, '发布说明.md'), 'utf8')
  const labels = ['微信公众号', '小红书', 'X', '头条号', '抖音图文', '静态博客']
  check('说明含各平台名', labels.every((label) => readme.includes(label)), labels.filter((label) => !readme.includes(label)).join(','))
  check('说明含文件与字数', readme.includes('文件：') && readme.includes('字数：'))
  check('说明含注意事项', readme.includes('注意事项') && readme.includes('标题不超过 30 字'))

  console.log('publishWechat')
  const wechatAccount = { appId: 'wx-test-appid', appSecret: 'wx-test-secret', author: '落纸测试', apiBase: wechat.base }
  const wechatResult = await publish.publishWechat(post, wechatAccount)
  check('公众号返回 ok', wechatResult.ok === true)
  check('草稿 id', wechatResult.draftId === 'draft-1', String(wechatResult.draftId))
  check('封面 media_id', wechatResult.mediaId === 'cover-media-1', String(wechatResult.mediaId))
  check('三次请求顺序', wechat.requests.map((row) => row.path).join(',')
    === '/cgi-bin/token,/cgi-bin/material/add_material,/cgi-bin/draft/add', wechat.requests.map((row) => row.path).join(','))

  const tokenRequest = wechat.requests.find((row) => row.path === '/cgi-bin/token')
  check('token 查询参数', tokenRequest.query.grant_type === 'client_credential'
    && tokenRequest.query.appid === 'wx-test-appid'
    && tokenRequest.query.secret === 'wx-test-secret', JSON.stringify(tokenRequest.query))

  const materialRequest = wechat.requests.find((row) => row.path === '/cgi-bin/material/add_material')
  check('素材接口参数', materialRequest.query.access_token === 'token-abc' && materialRequest.query.type === 'image', JSON.stringify(materialRequest.query))
  check('素材是 multipart', String(materialRequest.headers['content-type']).startsWith('multipart/form-data'))
  check('素材带封面文件', materialRequest.body.includes('name="media"') && materialRequest.body.includes('shot-1.png'),
    '位图优先于 SVG 预览')

  const draftRequest = wechat.requests.find((row) => row.path === '/cgi-bin/draft/add')
  const draftBody = JSON.parse(draftRequest.body)
  const article = draftBody.articles?.[0] ?? {}
  check('草稿带 access_token', draftRequest.query.access_token === 'token-abc', JSON.stringify(draftRequest.query))
  check('草稿 thumb_media_id 等于素材 media_id', article.thumb_media_id === 'cover-media-1', String(article.thumb_media_id))
  check('草稿标题', article.title === post.title, String(article.title))
  check('草稿作者', article.author === '落纸测试', String(article.author))
  check('草稿 digest 不超过 100 字', typeof article.digest === 'string' && article.digest.length > 0 && [...article.digest].length <= 100, String(article.digest))
  check('草稿 content 用公众号 HTML', typeof article.content === 'string' && article.content.includes('<section style='))
  check('草稿评论开关', article.need_open_comment === 0 && article.only_fans_can_comment === 0)

  console.log('公众号错误')
  let threw = false
  let message = ''
  try {
    await publish.publishWechat(post, { ...wechatAccount, apiBase: badWechat.base })
  } catch (error) {
    threw = true
    message = String(error?.message ?? error)
  }
  check('errcode 时抛错', threw, message)
  check('错误信息含 40013', message.includes('40013'), message)

  // 只有 SVG 预览时不能当封面：微信素材库只收位图。
  {
    const svgOnly = await createPost({ title: '只有 SVG 封面', markdown: '正文' })
    await mkdir(svgOnly.paths.assets, { recursive: true })
    await writeFile(join(svgOnly.paths.assets, 'cover-ink.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8')
    await publish.prepareBundle(svgOnly)
    let svgThrew = false
    let svgMessage = ''
    try {
      await publish.publishWechat(svgOnly, wechatAccount)
    } catch (error) {
      svgThrew = true
      svgMessage = String(error?.message ?? error)
    }
    check('只有 SVG 封面时拒绝上传', svgThrew && svgMessage.includes('SVG'), svgMessage)
  }

  console.log('publishX')
  const xResult = await publish.publishX(post, { bearerToken: 'x-test-token', apiBase: x.base })
  const threadText = await readFile(join(bundle.dir, 'x-thread.txt'), 'utf8')
  const threadCount = threadText.split('\n\n---\n\n').length
  check('线程至少两条', threadCount >= 2, String(threadCount))
  check('X 返回 ok', xResult.ok === true)
  check('ids 条数等于线程条数', xResult.ids.length === threadCount, `${xResult.ids.length} vs ${threadCount}`)
  check('ids 递增', xResult.ids.join(',') === xResult.ids.map((_, index) => `tweet-${index + 1}`).join(','), xResult.ids.join(','))

  const xBodies = x.requests.map((row) => JSON.parse(row.body))
  check('第一条不带 reply', xBodies[0]?.reply === undefined, JSON.stringify(xBodies[0]))
  check('第二条带 in_reply_to_tweet_id', xBodies[1]?.reply?.in_reply_to_tweet_id === xResult.ids[0], JSON.stringify(xBodies[1]?.reply))
  check('每条都带授权头', x.requests.every((row) => row.headers.authorization === 'Bearer x-test-token'))
  check('每条都是 JSON', x.requests.every((row) => String(row.headers['content-type']).startsWith('application/json')))

  console.log('publishPost 预演')
  const totalBefore = mocks.reduce((sum, mock) => sum + mock.total, 0)
  const dry = await publish.publishPost(post, { dryRun: true })
  const totalAfter = mocks.reduce((sum, mock) => sum + mock.total, 0)
  check('预演不发起外部请求', totalAfter === totalBefore, `${totalBefore} → ${totalAfter}`)
  check('预演 ok', dry.ok === true, JSON.stringify(dry.results.filter((row) => !row.ok)))
  check('结果覆盖所有平台', dry.results.length === PLATFORM_IDS.length, `${dry.results.length} vs ${PLATFORM_IDS.length}`)
  check('结果平台顺序与目录一致', dry.results.map((row) => row.platform).join(',') === PLATFORM_IDS.join(','), dry.results.map((row) => row.platform).join(','))
  check('接口平台标为 api 预演', dry.results.filter((row) => row.mode === 'api').length === 2
    && dry.results.filter((row) => row.mode === 'api').every((row) => row.detail === '预演：未发送'))
  check('导出平台标为 export', dry.results.filter((row) => row.mode === 'export').length === 4, String(dry.results.filter((row) => row.mode === 'export').length))

  console.log('publishPost 真实发送（账号取自配置文件）')
  const sent = await publish.publishPost(post)
  check('真实发布 ok', sent.ok === true, JSON.stringify(sent.results.filter((row) => !row.ok)))
  const wechatRow = sent.results.find((row) => row.platform === 'wechat')
  const xRow = sent.results.find((row) => row.platform === 'x')
  check('公众号结果说明草稿', String(wechatRow?.detail).includes('草稿'), String(wechatRow?.detail))
  check('X 结果说明条数', String(xRow?.detail).includes('条线程'), String(xRow?.detail))
  check('真实发布确实发出请求', mocks.reduce((sum, mock) => sum + mock.total, 0) > totalAfter)

  console.log('未配置账号')
  threw = false
  message = ''
  try {
    await publish.publishWechat(post, {})
  } catch (error) {
    threw = true
    message = String(error?.message ?? error)
  }
  check('未配置公众号抛中文错误', threw && message.includes('未配置'), message)

  threw = false
  message = ''
  try {
    await publish.publishX(post, {})
  } catch (error) {
    threw = true
    message = String(error?.message ?? error)
  }
  check('未配置 X 抛中文错误', threw && message.includes('未配置'), message)

  console.log('deliveryOf')
  check('wechat 是 api', publish.deliveryOf('wechat') === 'api')
  check('toutiao 是 export', publish.deliveryOf('toutiao') === 'export')
} catch (error) {
  failures.push('异常')
  console.log(`  FAIL 异常：${error?.message ?? error}`)
  console.log(error?.stack ?? '')
} finally {
  await closeMocks()
  if (previousHome === undefined) delete process.env.LUOZHI_HOME
  else process.env.LUOZHI_HOME = previousHome
  if (previousConfig === undefined) delete process.env.LUOZHI_CONFIG
  else process.env.LUOZHI_CONFIG = previousConfig
  await rm(home, { recursive: true, force: true })
}

console.log('')
if (failures.length > 0) {
  console.log(`${failures.length} FAILURE(S): ${failures.join(', ')}`)
  process.exit(1)
}
console.log('publish checks passed')

/**
 * 视频总结回归：
 *   - YouTube / B 站链接识别（watch / youtu.be / shorts / BV / av / b23.tv 短链）
 *   - VTT 字幕去时间轴、去标签、去滚动重复
 *   - YouTube：yt-dlp 落盘 info.json + vtt → 交给文本模型总结
 *   - B 站：player/v2 有字幕走字幕；没字幕退到简介 + 弹幕 + 热评
 *   - 未配置文本模型时给出明确报错
 * 运行：node test/video.mjs
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const temp = await mkdtemp(join(tmpdir(), 'luozhi-video-test-'))
process.env.LUOZHI_HOME = temp
process.env.LUOZHI_CONFIG = join(temp, 'settings.json')
process.env.LUOZHI_POSTS = join(temp, 'posts')

const VTT = `WEBVTT
Kind: captions
Language: zh-Hans

00:00:00.320 --> 00:00:01.000 align:start position:0%
 
第一句字幕

00:00:01.000 --> 00:00:02.000 align:start position:0%
第一句字幕

00:00:02.000 --> 00:00:03.000 align:start position:0%
第一句字幕
第二句<00:00:02.500><c>字幕</c>
`

try {
  const { parseVideoUrl, parseVtt, resolveVideoUrl, summarizeVideo, askVideo, installedCookieBrowsers } = await import('../lib/video.js')
  const { saveConfig } = await import('../lib/config.js')

  console.log('parseVideoUrl')
  assert.deepEqual(
    (({ platform, id }) => ({ platform, id }))(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10')),
    { platform: 'youtube', id: 'dQw4w9WgXcQ' },
  )
  assert.equal(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ').id, 'dQw4w9WgXcQ')
  assert.equal(parseVideoUrl('youtube.com/shorts/abcdefghijk').platform, 'youtube')
  assert.equal(parseVideoUrl('https://m.youtube.com/watch?v=dQw4w9WgXcQ').id, 'dQw4w9WgXcQ')
  const bili = parseVideoUrl('https://www.bilibili.com/video/BV1GJ411x7h7?spm_id_from=333.337')
  assert.equal(bili.platform, 'bilibili')
  assert.equal(bili.id, 'BV1GJ411x7h7')
  assert.equal(parseVideoUrl('https://www.bilibili.com/video/av80433022').id, 'av80433022')
  assert.equal(parseVideoUrl('https://b23.tv/abc123').short, 'https://b23.tv/abc123')
  assert.throws(() => parseVideoUrl('https://example.com/watch?v=123'), /YouTube 或 B 站/)
  assert.throws(() => parseVideoUrl(''), /请粘贴视频链接/)

  console.log('b23.tv 短链解析')
  const shortResolved = await resolveVideoUrl('https://b23.tv/abc123', {
    fetchImpl: async () => ({ url: 'https://www.bilibili.com/video/BV1GJ411x7h7?share_source=copy' }),
  })
  assert.equal(shortResolved.id, 'BV1GJ411x7h7')

  console.log('parseVtt')
  assert.equal(parseVtt(VTT), '第一句字幕\n第二句字幕')

  console.log('未配置文本模型 → 明确报错')
  await assert.rejects(summarizeVideo('https://youtu.be/dQw4w9WgXcQ'), /配置文本模型/)

  await saveConfig({ llm: { provider: 'openai', endpoint: 'https://fake.invalid/v1', model: 'test-model', apiKey: 'test-key' } })

  const calls = []
  const bodies = []
  const fakeFetch = async (url, init = {}) => {
    const u = String(url)
    calls.push(u)
    if (u.includes('/chat/completions')) {
      bodies.push(JSON.parse(String(init.body || '{}')))
      return Response.json({ choices: [{ message: { content: '## 一句话总结\n测试总结' } }] })
    }
    if (u.includes('api.bilibili.com/x/web-interface/view')) {
      return Response.json({ code: 0, data: {
        bvid: 'BV1GJ411x7h7', title: 'B 站测试视频', desc: '这是简介', duration: 125,
        owner: { name: '测试UP' }, cid: 111, aid: 222,
      } })
    }
    if (u.includes('api.bilibili.com/x/player/v2')) {
      return Response.json({ code: 0, data: { subtitle: { subtitles: [] } } })
    }
    if (u.includes('api.bilibili.com/x/v1/dm/list.so')) {
      return new Response('<i><d p="1,1,25,16777215,0,0,0,0">弹幕一</d><d p="2,1,25,16777215,0,0,0,0">弹幕二</d></i>', { headers: { 'content-type': 'application/xml' } })
    }
    if (u.includes('api.bilibili.com/x/v2/reply')) {
      return Response.json({ code: 0, data: { replies: [{ content: { message: '热评一条' } }] } })
    }
    throw new Error(`unexpected fetch ${u}`)
  }

  console.log('YouTube：yt-dlp 落盘 → 字幕总结')
  const run = async (args) => {
    assert.ok(args.includes('--write-info-json'))
    assert.ok(args.includes('--write-auto-subs'))
    const i = args.indexOf('-o')
    const base = args[i + 1].replace('%(id)s', 'dQw4w9WgXcQ')
    await writeFile(`${base}.info.json`, JSON.stringify({ title: 'YT 测试视频', uploader: '测试频道', duration: 65, description: '简介' }))
    await writeFile(`${base}.zh-Hans.vtt`, VTT)
  }
  const ytResult = await summarizeVideo('https://youtu.be/dQw4w9WgXcQ', { run, fetchImpl: fakeFetch })
  assert.equal(ytResult.platform, 'youtube')
  assert.equal(ytResult.title, 'YT 测试视频')
  assert.equal(ytResult.author, '测试频道')
  assert.equal(ytResult.duration, 65)
  assert.equal(ytResult.transcriptKind, 'subtitle')
  assert.equal(ytResult.transcript, '第一句字幕\n第二句字幕')
  assert.equal(ytResult.transcriptChars, ytResult.transcript.length)
  assert.equal(ytResult.summary, '## 一句话总结\n测试总结')
  assert.ok(bodies.at(-1).messages.at(-1).content.includes('第一句字幕'), '字幕进到了总结 prompt')

  console.log('YouTube：429 → 换 web_safari 客户端回退')
  const attempts = []
  let first = true
  const flakyRun = async (args) => {
    attempts.push(args)
    if (first) {
      first = false
      throw new Error("yt-dlp 取字幕失败：ERROR: Unable to download video subtitles for 'zh-Hans': HTTP Error 429: Too Many Requests")
    }
    assert.ok(args.includes('youtube:player_client=web_safari'))
    const i = args.indexOf('-o')
    const base = args[i + 1].replace('%(id)s', 'dQw4w9WgXcQ')
    await writeFile(`${base}.info.json`, JSON.stringify({ title: 'YT 测试视频', uploader: '测试频道', duration: 65 }))
    await writeFile(`${base}.en.vtt`, VTT)
  }
  const retryResult = await summarizeVideo('https://youtu.be/dQw4w9WgXcQ', { run: flakyRun, fetchImpl: fakeFetch })
  assert.equal(attempts.length, 2)
  assert.equal(retryResult.transcriptKind, 'subtitle')
  assert.equal(retryResult.transcript, '第一句字幕\n第二句字幕')

  console.log('YouTube：bot 验证 → 浏览器 Cookie 回退 → 中文提示')
  const botCalls = []
  const browsers = installedCookieBrowsers()
  const botRun = async (args) => {
    botCalls.push(args)
    const i = args.indexOf('--cookies-from-browser')
    if (i !== -1) throw new Error(`yt-dlp 取字幕失败：ERROR: could not find ${args[i + 1]} cookies database in '/nowhere'`)
    throw new Error("yt-dlp 取字幕失败：ERROR: [youtube] f8Hr_7FyKMQ: Sign in to confirm you’re not a bot. This helps protect our community.")
  }
  await assert.rejects(
    summarizeVideo('https://youtu.be/f8Hr_7FyKMQ', { run: botRun, fetchImpl: fakeFetch, runBrowser: async () => { throw new Error('no browser') } }),
    /YouTube 要求登录验证/,
  )
  assert.equal(botCalls.length, 1 + browsers.length, '默认一次 + 本机装了的浏览器 Cookie 回退')
  assert.ok(botCalls.slice(1).every((args) => args.includes('--cookies-from-browser')))
  if (!browsers.includes('firefox')) assert.ok(!botCalls.some((args) => args.includes('firefox')), '没装 firefox 就不试 firefox')

  console.log('YouTube：bot 验证 → ego lite 浏览器「显示转写文字」兜底')
  const browserScripts = []
  const browserRun = async (script) => {
    browserScripts.push(script)
    return { title: '浏览器兜底的视频', author: '频道', duration: 120, lines: ['浏览器字幕一', '浏览器字幕二'] }
  }
  const viaBrowser = await summarizeVideo('https://youtu.be/f8Hr_7FyKMQ', { run: botRun, fetchImpl: fakeFetch, runBrowser: browserRun })
  assert.equal(viaBrowser.transcriptKind, 'subtitle')
  assert.equal(viaBrowser.transcript, '浏览器字幕一\n浏览器字幕二')
  assert.equal(viaBrowser.title, '浏览器兜底的视频')
  assert.equal(viaBrowser.author, '频道')
  assert.equal(viaBrowser.duration, 120)
  assert.equal(viaBrowser.summary, '## 一句话总结\n测试总结')
  assert.ok(browserScripts[0].includes('createTaskSpace'))
  assert.ok(/show transcript/i.test(browserScripts[0]))
  assert.ok(browserScripts[0].includes('f8Hr_7FyKMQ'))

  console.log('YouTube：cookies.txt → 自动带 --cookies')
  await writeFile(join(temp, 'cookies.txt'), '# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tSID\tfake\n')
  const cookieCalls = []
  const cookieRun = async (args) => {
    cookieCalls.push(args)
    assert.ok(args.includes('--cookies'), 'cookies.txt 存在时自动传 --cookies')
    const i = args.indexOf('-o')
    const base = args[i + 1].replace('%(id)s', 'f8Hr_7FyKMQ')
    await writeFile(`${base}.info.json`, JSON.stringify({ title: 'Cookie 视频', uploader: 'UP', duration: 60 }))
    await writeFile(`${base}.en.vtt`, VTT)
  }
  const cookieResult = await summarizeVideo('https://youtu.be/f8Hr_7FyKMQ', { run: cookieRun, fetchImpl: fakeFetch })
  assert.equal(cookieResult.transcriptKind, 'subtitle')
  assert.equal(cookieResult.title, 'Cookie 视频')

  console.log('B 站：没有字幕 → 简介 + 弹幕 + 热评兜底')
  const biliResult = await summarizeVideo('https://www.bilibili.com/video/BV1GJ411x7h7', { fetchImpl: fakeFetch })
  assert.equal(biliResult.platform, 'bilibili')
  assert.equal(biliResult.title, 'B 站测试视频')
  assert.equal(biliResult.author, '测试UP')
  assert.equal(biliResult.transcriptKind, '')
  assert.equal(biliResult.transcriptChars, 0)
  assert.deepEqual(biliResult.danmaku, ['弹幕一', '弹幕二'])
  assert.deepEqual(biliResult.comments, ['热评一条'])
  const biliPrompt = bodies.at(-1).messages.at(-1).content
  assert.ok(biliPrompt.includes('没有可用的字幕'))
  assert.ok(biliPrompt.includes('弹幕一') && biliPrompt.includes('热评一条') && biliPrompt.includes('这是简介'))
  assert.equal(biliResult.summary, '## 一句话总结\n测试总结')

  console.log('B 站：有字幕 → 走字幕')
  const withSubFetch = async (url, init = {}) => {
    const u = String(url)
    if (u.includes('/chat/completions')) {
      bodies.push(JSON.parse(String(init.body || '{}')))
      return Response.json({ choices: [{ message: { content: '字幕总结' } }] })
    }
    if (u.includes('api.bilibili.com/x/web-interface/view')) {
      return Response.json({ code: 0, data: {
        bvid: 'BV1GJ411x7h7', title: '有字幕的视频', desc: '', duration: 60,
        owner: { name: 'UP' }, cid: 333, aid: 444,
      } })
    }
    if (u.includes('api.bilibili.com/x/player/v2')) {
      return Response.json({ code: 0, data: { subtitle: { subtitles: [{ lan: 'zh-CN', subtitle_url: '//sub.invalid/zh.json' }] } } })
    }
    if (u.includes('sub.invalid/zh.json')) {
      return Response.json({ body: [{ content: '字幕第一句' }, { content: '字幕第二句' }] })
    }
    throw new Error(`unexpected fetch ${u}`)
  }
  const subResult = await summarizeVideo('https://www.bilibili.com/video/BV1GJ411x7h7', { fetchImpl: withSubFetch })
  assert.equal(subResult.transcriptKind, 'subtitle')
  assert.equal(subResult.transcript, '字幕第一句\n字幕第二句')
  assert.equal(subResult.transcriptChars, subResult.transcript.length)
  assert.equal(subResult.summary, '字幕总结')
  assert.ok(bodies.at(-1).messages.at(-1).content.includes('字幕第一句'))

  console.log('追问：用缓存字幕回答，不重新抓字幕')
  const askBodies = []
  const askFetch = async (url, init = {}) => {
    if (String(url).includes('/chat/completions')) {
      askBodies.push(JSON.parse(String(init.body || '{}')))
      return Response.json({ choices: [{ message: { content: '追问回答' } }] })
    }
    throw new Error(`unexpected fetch ${url}`)
  }
  const answer = await askVideo({ url: subResult.url, question: '这个视频里怎么解释 MCP？' }, { fetchImpl: askFetch })
  assert.equal(answer, '追问回答')
  const askPrompt = askBodies.at(-1).messages.at(-1).content
  assert.ok(askPrompt.includes('这个视频里怎么解释 MCP？'))
  assert.ok(askPrompt.includes('字幕第一句'))
  await assert.rejects(askVideo({ url: 'https://example.invalid/none', question: 'x' }, { fetchImpl: askFetch }), /缓存/)

  // 模拟 host 重启：重新 import 得到新的模块实例（内存缓存为空），应从磁盘缓存读到字幕
  await new Promise((resolve) => setTimeout(resolve, 50))
  const fresh = await import('../lib/video.js?reloaded=' + Date.now())
  const reloaded = await fresh.askVideo({ url: subResult.url, question: '重载后还能追问吗？' }, { fetchImpl: askFetch })
  assert.equal(reloaded, '追问回答')

  console.log('直接贴字幕文本 → 也能总结')
  const pastedText = '这是一段直接粘贴的字幕文本，用来验证不走链接也能总结。'.repeat(5)
  const pastedBodies = []
  const pastedFetch = async (url, init = {}) => {
    if (String(url).includes('/chat/completions')) {
      pastedBodies.push(JSON.parse(String(init.body || '{}')))
      return Response.json({ choices: [{ message: { content: '## 总结\n粘贴字幕总结' } }] })
    }
    throw new Error(`unexpected fetch ${url}`)
  }
  const pastedResult = await summarizeVideo(pastedText, { fetchImpl: pastedFetch })
  assert.equal(pastedResult.platform, 'text')
  assert.equal(pastedResult.summary, '## 总结\n粘贴字幕总结')
  assert.ok(pastedBodies.at(-1).messages.at(-1).content.includes('这是一段直接粘贴的字幕文本'))
  await assert.rejects(summarizeVideo('太短', { fetchImpl: pastedFetch }), /粘贴/)

  console.log('video checks passed')
} finally {
  await rm(temp, { recursive: true, force: true })
}

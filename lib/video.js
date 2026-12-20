// 落纸 · 视频总结：粘贴 YouTube / B 站链接 → 抓字幕 → 文本模型总结。
//
// 取字幕的两条路：
//   YouTube：本机 yt-dlp 一次跑完（--write-info-json + --write-auto-subs），
//            读它落盘的 info.json 与 vtt 字幕（自动字幕带滚动重复，解析时去重）。
//   B 站：公开 API 拿标题/简介/cid；player/v2 里列字幕（有 CC 才有，多数视频
//          未登录拿不到）。没有字幕时退一步，用简介 + 弹幕 + 热评让模型谨慎
//          概括，并在结果里标注依据，避免把推测说成视频内容。
//
// 总结统一交给落纸已配置的文本模型（chatComplete）；没配置就明确报错。

import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { chatComplete, isLlmConfigured } from './ai-assistant.js'
import { libraryRoot } from './store.js'

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/
const BILI_BV = /^BV[0-9A-Za-z]{10}$/

/** 从粘贴的链接里认出 YouTube / B 站视频；认不出就抛中文错误。 */
export function parseVideoUrl(input) {
  const raw = String(input ?? '').trim()
  if (!raw) throw new Error('请粘贴视频链接')
  const withProto = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`
  let url
  try { url = new URL(withProto) } catch { throw new Error('链接格式不对') }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '')

  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0] || ''
    if (YOUTUBE_ID.test(id)) return { platform: 'youtube', id, url: `https://www.youtube.com/watch?v=${id}` }
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    let id = ''
    if (url.pathname === '/watch') id = url.searchParams.get('v') || ''
    else {
      const match = url.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/?#]+)/)
      if (match) id = match[1]
    }
    if (YOUTUBE_ID.test(id)) return { platform: 'youtube', id, url: `https://www.youtube.com/watch?v=${id}` }
  }
  if (host === 'bilibili.com' || host.endsWith('.bilibili.com')) {
    const bv = url.pathname.match(/\/video\/(BV[0-9A-Za-z]{10})/)
    if (bv && BILI_BV.test(bv[1])) {
      return { platform: 'bilibili', id: bv[1], url: `https://www.bilibili.com/video/${bv[1]}` }
    }
    const av = url.pathname.match(/\/video\/av(\d+)/i)
    if (av) return { platform: 'bilibili', id: `av${av[1]}`, url: `https://www.bilibili.com/video/av${av[1]}` }
  }
  if (host === 'b23.tv') return { platform: 'bilibili', short: withProto }

  throw new Error('只支持 YouTube 或 B 站视频链接')
}

/** b23.tv 短链：跟随跳转后重新解析。 */
export async function resolveVideoUrl(input, { fetchImpl = fetch } = {}) {
  const parsed = parseVideoUrl(input)
  if (!parsed.short) return parsed
  let res
  try {
    res = await fetchImpl(parsed.short, { redirect: 'follow', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) })
  } catch {
    throw new Error('短链接打不开，换完整的视频链接试试')
  }
  const finalUrl = res?.url || parsed.short
  if (finalUrl === parsed.short) throw new Error('短链接没有跳转到视频页')
  return parseVideoUrl(finalUrl)
}

/** YouTube 自动字幕的 vtt：去时间轴、去标签、去掉滚动重复的行。 */
export function parseVtt(vtt) {
  const lines = String(vtt ?? '').replace(/\r/g, '').split('\n')
  const out = []
  let last = ''
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (line.startsWith('WEBVTT') || line.startsWith('Kind:') || line.startsWith('Language:') || line.startsWith('NOTE')) continue
    if (line.includes('-->')) continue
    if (/^\d+$/.test(line)) continue
    const text = line
      .replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
      .trim()
    if (!text || text === last) continue
    last = text
    out.push(text)
  }
  return out.join('\n')
}

function runYtDlpDefault(args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile('yt-dlp', args, { timeout: 120000, maxBuffer: 1024 * 1024 * 64, ...options }, (error, stdout, stderr) => {
      if (!error) { resolve({ stdout, stderr }); return }
      if (error.code === 'ENOENT') { reject(new Error('未找到 yt-dlp，请先安装（brew install yt-dlp）')); return }
      const detail = String(stderr || '').trim().split('\n').filter(Boolean).slice(-1)[0] || error.message
      reject(new Error(`yt-dlp 取字幕失败：${detail.slice(0, 200)}`))
    })
  })
}

const BOT_CHECK = /sign in to confirm|not a bot/i
const TOO_MANY = /429|too many requests/i

/** 可选：用户导出的 YouTube cookies.txt（Netscape 格式）放这里，用于通过 YouTube 的登录验证。 */
export function youtubeCookiesFile() {
  return process.env.LUOZHI_YTDLP_COOKIES || join(libraryRoot(), 'cookies.txt')
}

/** 本机装了哪些浏览器（按常见配置目录判断）：只对它们试 --cookies-from-browser，别去试没装的。 */
export function installedCookieBrowsers() {
  const home = homedir()
  const mac = process.platform === 'darwin'
  const win = process.platform === 'win32'
  const dirs = mac
    ? {
        chrome: [join(home, 'Library/Application Support/Google/Chrome')],
        safari: [join(home, 'Library/Containers/com.apple.Safari')],
        edge: [join(home, 'Library/Application Support/Microsoft Edge')],
        firefox: [join(home, 'Library/Application Support/Firefox')],
        brave: [join(home, 'Library/Application Support/BraveSoftware/Brave-Browser')],
        chromium: [join(home, 'Library/Application Support/Chromium')],
      }
    : win
      ? {
          chrome: [join(process.env.LOCALAPPDATA || '', 'Google/Chrome/User Data')],
          edge: [join(process.env.LOCALAPPDATA || '', 'Microsoft/Edge/User Data')],
          firefox: [join(process.env.APPDATA || '', 'Mozilla/Firefox')],
          brave: [join(process.env.LOCALAPPDATA || '', 'BraveSoftware/Brave-Browser/User Data')],
        }
      : {
          chrome: [join(home, '.config/google-chrome')],
          chromium: [join(home, '.config/chromium')],
          edge: [join(home, '.config/microsoft-edge')],
          firefox: [join(home, '.mozilla/firefox')],
          brave: [join(home, '.config/BraveSoftware/Brave-Browser')],
        }
  return Object.keys(dirs).filter((id) => dirs[id].some((dir) => {
    try { return existsSync(dir) } catch { return false }
  }))
}

async function youtubeVideo(parsed, {
  run = runYtDlpDefault,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  cookiesFile = youtubeCookiesFile(),
} = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'luozhi-video-'))
  try {
    const base = [
      '--skip-download', '--write-subs', '--write-auto-subs',
      '--sub-langs', 'zh-Hans,zh-CN,zh,en', '--sub-format', 'vtt',
      '--write-info-json', '--no-playlist',
    ]
    let cookieArgs = []
    try { if (cookiesFile && existsSync(cookiesFile)) cookieArgs = ['--cookies', cookiesFile] } catch { /* 可选文件 */ }
    const argsFor = (extra = []) => [...base, ...cookieArgs, ...extra, '-o', join(dir, '%(id)s'), parsed.url]
    const errors = []
    const attempt = async (extra = []) => {
      try { await run(argsFor(extra)); return true }
      catch (error) { errors.push(error); return false }
    }

    let ok = await attempt()
    if (!ok && TOO_MANY.test(String(errors.at(-1)?.message || ''))) {
      // 字幕接口偶尔 429（Too Many Requests）：换 web_safari 客户端再试一次。
      await sleep(800)
      ok = await attempt(['--extractor-args', 'youtube:player_client=web_safari'])
    }
    const blocked = !ok && BOT_CHECK.test(String(errors.at(-1)?.message || ''))
    if (blocked && cookieArgs.length === 0) {
      // YouTube 的登录验证（Sign in to confirm you're not a bot）：试试本机装了的浏览器里现成的登录态。
      for (const browser of installedCookieBrowsers()) {
        if (await attempt(['--cookies-from-browser', browser])) { ok = true; break }
      }
    }
    if (!ok) {
      if (blocked) {
        throw new Error(`YouTube 要求登录验证（Sign in to confirm you're not a bot）——换一个代理节点，或把导出的 YouTube cookies.txt 放到 ${cookiesFile} 再试`)
      }
      throw errors.at(-1) || new Error('yt-dlp 取字幕失败')
    }
    const files = await readdir(dir)
    const infoFile = files.find((name) => name.endsWith('.info.json'))
    if (!infoFile) throw new Error('yt-dlp 没有返回视频信息')
    const info = JSON.parse(await readFile(join(dir, infoFile), 'utf8'))
    const vtts = files.filter((name) => name.endsWith('.vtt'))
    let chosen = ''
    for (const lang of ['zh-Hans', 'zh-CN', 'zh', 'en']) {
      chosen = vtts.find((name) => name.includes(`.${lang}.vtt`)) || ''
      if (chosen) break
    }
    chosen = chosen || vtts[0] || ''
    const transcript = chosen ? parseVtt(await readFile(join(dir, chosen), 'utf8')) : ''
    return {
      platform: 'youtube',
      id: parsed.id,
      url: parsed.url,
      title: String(info.title || ''),
      author: String(info.uploader || info.channel || ''),
      duration: Number(info.duration) || 0,
      description: String(info.description || ''),
      transcript,
      transcriptKind: transcript ? 'subtitle' : '',
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** 通过本机 ego lite 浏览器打开视频、点「显示转写文字」读字幕（yt-dlp 被 bot 验证拦时的兜底）。 */
function transcriptScript(url) {
  return `
const task = await createTaskSpace("luozhi-transcript-" + Date.now() + "-" + Math.floor(Math.random() * 1000));
try {
  const page = task.page("p1");
  await page.goto(${JSON.stringify(url)});
  await page.waitForFunction(() => Boolean(document.querySelector("video")), undefined, { timeout: 30000 });
  await page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find(x => /show transcript|显示转写|显示字幕|轉寫|转写/i.test((x.textContent || "") + " " + (x.getAttribute("aria-label") || "")));
    if (b) b.click();
  });
  await page.waitForFunction(() => document.querySelectorAll("ytd-transcript-segment-renderer, transcript-segment-view-model").length > 0, undefined, { timeout: 20000 });
  const data = await page.evaluate(() => {
    const segs = [...document.querySelectorAll("ytd-transcript-segment-renderer, transcript-segment-view-model")];
    const lines = segs.map((s) => {
      const t = s.innerText.split("\\n").map((x) => x.trim()).filter(Boolean);
      while (t.length && (/^\\d{1,2}:\\d{2}(:\\d{2})?$/.test(t[0]) || /^[\\d,]+\\s*(seconds?|secs?|秒|minutes?|分钟)$/i.test(t[0]))) t.shift();
      return t.join(" ");
    }).filter(Boolean);
    const v = document.querySelector("video");
    return {
      title: document.title.replace(/^\\(\\d+\\)\\s*/, "").replace(/\\s*-\\s*YouTube\\s*$/, ""),
      author: (document.querySelector("ytd-channel-name a")?.textContent || "").trim(),
      duration: Math.round(v?.duration || 0),
      lines,
    };
  });
  console.log("LZ_JSON:" + JSON.stringify(data));
} finally {
  await task.finish({ keep: [] });
}
`
}

function runEgoBrowser(script, { timeout = 90000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.LUOZHI_EGO_BROWSER || 'ego-browser', ['nodejs'], { stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    const timer = setTimeout(() => { try { child.kill('SIGKILL') } catch { /* 已退出 */ } reject(new Error('ego lite 浏览器超时')) }, timeout)
    child.stdout.on('data', (chunk) => { out += chunk })
    child.stderr.on('data', (chunk) => { out += chunk })
    child.on('error', (error) => { clearTimeout(timer); reject(new Error(`ego-browser 不可用：${error.message}`)) })
    child.on('close', () => {
      clearTimeout(timer)
      const match = out.replace(/\x1b\[[0-9;]*m/g, '').match(/LZ_JSON:(.*)/)
      if (!match) { reject(new Error('ego lite 没有返回字幕数据')); return }
      try { resolve(JSON.parse(match[1])) } catch { reject(new Error('ego lite 返回的字幕数据无法解析')) }
    })
    child.stdin.end(script)
  })
}

/** 走 ego lite 浏览器拿 YouTube 字幕。返回 { title, author, duration, transcript }。 */
export async function youtubeTranscriptViaBrowser(url, { runBrowser = runEgoBrowser } = {}) {
  const data = await runBrowser(transcriptScript(url))
  const lines = Array.isArray(data?.lines) ? data.lines.map(String).filter(Boolean) : []
  if (!lines.length) throw new Error('ego lite 没有读到字幕')
  return {
    title: String(data.title || ''),
    author: String(data.author || ''),
    duration: Number(data.duration) || 0,
    transcript: lines.join('\n'),
  }
}

async function bilibiliJson(fetchImpl, url) {
  const res = await fetchImpl(url, {
    headers: { 'user-agent': UA, referer: 'https://www.bilibili.com/' },
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`B 站接口返回 ${res.status}`)
  return res.json()
}

async function bilibiliVideo(parsed, { fetchImpl = fetch } = {}) {
  const query = parsed.id.startsWith('av')
    ? `aid=${parsed.id.slice(2)}`
    : `bvid=${parsed.id}`
  const view = await bilibiliJson(fetchImpl, `https://api.bilibili.com/x/web-interface/view?${query}`)
  if (view?.code !== 0 || !view.data) throw new Error(view?.message || 'B 站视频信息读取失败')
  const data = view.data
  const bvid = String(data.bvid || (parsed.id.startsWith('BV') ? parsed.id : ''))
  const cid = data.cid || data.pages?.[0]?.cid
  const aid = data.aid

  let transcript = ''
  if (bvid && cid) {
    try {
      const player = await bilibiliJson(fetchImpl, `https://api.bilibili.com/x/player/v2?bvid=${bvid}&cid=${cid}`)
      const subtitles = player?.data?.subtitle?.subtitles || []
      if (subtitles.length) {
        const pick = subtitles.find((s) => String(s.lan || '').toLowerCase().includes('zh')) || subtitles[0]
        let subUrl = String(pick.subtitle_url || '')
        if (subUrl.startsWith('//')) subUrl = `https:${subUrl}`
        if (subUrl) {
          const subRes = await fetchImpl(subUrl, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) })
          if (subRes.ok) {
            const sub = await subRes.json()
            transcript = (sub?.body || []).map((row) => String(row.content || '').trim()).filter(Boolean).join('\n')
          }
        }
      }
    } catch { /* 字幕拿不到就走下面的兜底 */ }
  }

  // 没字幕时的兜底上下文：简介 + 弹幕 + 热评。
  let danmaku = []
  let comments = []
  if (!transcript && cid) {
    try {
      const res = await fetchImpl(`https://api.bilibili.com/x/v1/dm/list.so?oid=${cid}`, {
        headers: { 'user-agent': UA, referer: 'https://www.bilibili.com/' },
        signal: AbortSignal.timeout(15000),
      })
      if (res.ok) {
        const xml = await res.text()
        danmaku = [...xml.matchAll(/<d [^>]*>([\s\S]*?)<\/d>/g)].map((m) => m[1]).filter(Boolean).slice(0, 200)
      }
    } catch { /* 弹幕可选 */ }
  }
  if (!transcript && aid) {
    try {
      const reply = await bilibiliJson(fetchImpl, `https://api.bilibili.com/x/v2/reply?type=1&oid=${aid}&sort=2&ps=20`)
      comments = (reply?.data?.replies || []).map((r) => String(r?.content?.message || '').trim()).filter(Boolean).slice(0, 20)
    } catch { /* 评论可选 */ }
  }

  return {
    platform: 'bilibili',
    id: bvid || parsed.id,
    url: `https://www.bilibili.com/video/${bvid || parsed.id}`,
    title: String(data.title || ''),
    author: String(data.owner?.name || ''),
    duration: Number(data.duration) || 0,
    description: String(data.desc || ''),
    transcript,
    transcriptKind: transcript ? 'subtitle' : '',
    danmaku,
    comments,
  }
}

/** 拼给模型的上下文（字幕优先；没有字幕用简介+弹幕+热评并明确告知）。 */
function buildPrompt(video) {
  const minutes = Math.max(1, Math.round((video.duration || 0) / 60))
  const head = video.platform === 'text'
    ? []
    : [
        `视频标题：${video.title || '（未知）'}`,
        `作者：${video.author || '（未知）'}`,
        `时长：约 ${minutes} 分钟`,
      ]
  if (video.transcript) {
    const body = video.transcript.slice(0, 12000)
    return [
      '请根据下面的视频字幕，用简体中文总结这个视频。',
      '要求：先用 1-2 句话概括主旨；再用 3-6 个要点列出视频讲了什么（观点、论据、步骤或结论）；最后一句「适合谁看」。',
      '只依据字幕内容，不要编造字幕里没有的信息。输出 Markdown，小标题用 ##。',
      '',
      ...head,
      '',
      '字幕：',
      body,
    ].join('\n')
  }
  const context = [
    video.description ? `简介：\n${video.description.slice(0, 2000)}` : '',
    video.danmaku?.length ? `弹幕（节选）：\n${video.danmaku.slice(0, 120).join(' / ').slice(0, 2500)}` : '',
    video.comments?.length ? `热评（节选）：\n${video.comments.slice(0, 15).join('\n').slice(0, 2000)}` : '',
  ].filter(Boolean).join('\n\n')
  if (!context) throw new Error('这个视频没有可用字幕，也没有简介/弹幕可参考，没法总结')
  return [
    '注意：这个视频没有可用的字幕。下面只有视频简介、弹幕和评论。',
    '请只根据这些信息做谨慎概括，不要编造视频里没提到的内容；开头先写一句「（基于简介与弹幕，视频无字幕）」。',
    '输出 Markdown：先 1-2 句主旨，再列 3-5 个能确认的要点。',
    '',
    ...head,
    '',
    context,
  ].join('\n')
}

/**
 * 总结一个视频。
 * @param {string} input YouTube / B 站链接。
 * @param {{ fetchImpl?: Function, run?: Function }} [options]
 */
export async function summarizeVideo(input, { fetchImpl = fetch, run = runYtDlpDefault, runBrowser = runEgoBrowser } = {}) {
  if (!isLlmConfigured()) throw new Error('请先在「设置 → LLM 配置」中配置文本模型')
  await loadRecentVideos()
  const raw = String(input ?? '').trim()
  let parsed = null
  let parseError = null
  try { parsed = await resolveVideoUrl(raw, { fetchImpl }) } catch (error) { parseError = error }
  let video
  if (parsed) {
    if (parsed.platform === 'youtube') {
      try {
        video = await youtubeVideo(parsed, { run })
      } catch (error) {
        // yt-dlp 被 YouTube 的 bot 验证拦住时，用本机 ego lite 浏览器点「显示转写文字」兜底。
        try {
          const viaBrowser = await youtubeTranscriptViaBrowser(parsed.url, { runBrowser })
          video = {
            platform: 'youtube', id: parsed.id, url: parsed.url,
            title: viaBrowser.title, author: viaBrowser.author, duration: viaBrowser.duration,
            description: '', transcript: viaBrowser.transcript, transcriptKind: 'subtitle',
          }
        } catch {
          throw error
        }
      }
    } else {
      video = await bilibiliVideo(parsed, { fetchImpl })
    }
  } else {
    // 不是链接：当成直接粘贴的字幕文本来总结（YouTube 被 bot 验证拦时的手动兜底）。
    if (/(youtube\.com|youtu\.be|bilibili\.com|b23\.tv)/i.test(raw)) throw parseError
    if (raw.length < 80) throw new Error('请粘贴 YouTube / B 站视频链接，或直接贴一段字幕文本')
    video = { platform: 'text', id: '', url: '', title: '', author: '', duration: 0, description: '', transcript: raw, transcriptKind: 'subtitle' }
  }
  const summary = await chatComplete({
    system: '你是视频内容总结助手，输出简洁、准确的中文 Markdown 总结。',
    user: buildPrompt(video),
    temperature: 0.4,
  }, { fetchImpl })
  const result = {
    ...video,
    transcriptChars: (video.transcript || '').length,
    summary: String(summary || '').trim(),
    createdAt: new Date().toISOString(),
  }
  rememberVideo(result)
  return result
}

// 最近总结过的视频（含字幕）：追问时直接复用，不用重新抓一次字幕。
const recentVideos = new Map()
const RECENT_LIMIT = 8

function videoCachePath() {
  return join(libraryRoot(), 'video-cache.json')
}

let cacheLoaded = false
async function loadRecentVideos() {
  if (cacheLoaded) return
  cacheLoaded = true
  try {
    const list = JSON.parse(await readFile(videoCachePath(), 'utf8'))
    if (Array.isArray(list)) for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const key = item.url || ''
      if (!recentVideos.has(key)) recentVideos.set(key, item)
    }
  } catch { /* 还没有缓存文件 */ }
}

let savingCache = Promise.resolve()
function persistRecentVideos() {
  const snapshot = JSON.stringify([...recentVideos.values()])
  savingCache = savingCache.then(async () => {
    try {
      await mkdir(libraryRoot(), { recursive: true })
      await writeFile(videoCachePath(), snapshot, 'utf8')
    } catch { /* 写不进缓存也不影响总结 */ }
  }).catch(() => {})
}

function rememberVideo(video) {
  const key = video.url || ''
  recentVideos.delete(key)
  recentVideos.set(key, video)
  while (recentVideos.size > RECENT_LIMIT) recentVideos.delete(recentVideos.keys().next().value)
  persistRecentVideos()
}

/** 追问用的材料：字幕优先，没有字幕就给简介/弹幕/热评。 */
function askContext(video) {
  const parts = []
  if (video.title) parts.push(`视频标题：${video.title}`)
  if (video.author) parts.push(`作者：${video.author}`)
  if (video.transcript) {
    parts.push(`字幕：\n${video.transcript.slice(0, 12000)}`)
  } else {
    if (video.description) parts.push(`简介：\n${video.description.slice(0, 2000)}`)
    if (video.danmaku?.length) parts.push(`弹幕：\n${video.danmaku.slice(0, 120).join(' / ').slice(0, 2500)}`)
    if (video.comments?.length) parts.push(`热评：\n${video.comments.slice(0, 15).join('\n').slice(0, 2000)}`)
  }
  if (video.summary) parts.push(`此前给出的总结：\n${String(video.summary).slice(0, 4000)}`)
  return parts.join('\n\n')
}

/**
 * 对已总结过的视频追问。用 summarizeVideo 留下的字幕缓存回答，不重新抓字幕。
 * @param {{ url?: string, question?: string }} input
 */
export async function askVideo({ url = '', question = '' } = {}, { fetchImpl = fetch } = {}) {
  if (!isLlmConfigured()) throw new Error('请先在「设置 → LLM 配置」中配置文本模型')
  const q = String(question ?? '').trim()
  if (!q) throw new Error('请输入要追问的问题')
  await loadRecentVideos()
  const video = recentVideos.get(String(url ?? ''))
  if (!video) throw new Error('这条视频的字幕不在缓存里了，请重新点一次「总结」再追问')
  const context = askContext(video)
  if (!context.trim()) throw new Error('没有可用来回答的视频材料')
  const answer = await chatComplete({
    system: '你是视频内容总结助手，根据视频字幕回答用户的追问，用简体中文简洁准确地作答。',
    user: [
      '下面是一个视频的文字材料。请只根据这些材料回答用户的问题。',
      '材料里没有提到的，就直接说「字幕里没有提到」，不要编造。',
      '',
      context,
      '',
      `用户的问题：${q}`,
    ].join('\n'),
    temperature: 0.3,
  }, { fetchImpl })
  return String(answer || '').trim()
}

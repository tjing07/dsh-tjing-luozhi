/**
 * lib/images.js 的单元测试：图片位规划、离线 SVG 封面（三主题、折行、转义、确定性）、
 * 两个落盘函数，以及用本地 http 桩服务验证生图请求。
 * 运行：`node test/images.mjs`。
 */

import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// 1x1 透明 PNG，用作生图接口返回的假图片。
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

const home = await mkdtemp(join(tmpdir(), 'luozhi-images-'))
const savedEnv = { home: process.env.LUOZHI_HOME, config: process.env.LUOZHI_CONFIG }
process.env.LUOZHI_HOME = home
process.env.LUOZHI_CONFIG = join(home, 'settings.json')

let server
try {
  const { coverSvg, generateImage, insertImageAtAnchor, planImages, saveCover, saveImageBytes } = await import('../lib/images.js')
  const { saveConfig } = await import('../lib/config.js')

  const post = {
    id: 'demo',
    title: '为什么我不再囤笔记软件',
    tags: ['效率写作', 'AI'],
    summary: '',
    body: [
      '# 为什么我不再囤笔记软件',
      '',
      '我数过，我的笔记软件里躺着三百多篇收藏。',
      '',
      '## 别再囤了',
      '',
      '收藏的那一刻很爽，但知识不会因为收藏而属于我。',
      '',
      '## 写一篇才算数',
      '',
      '输出才是目的。',
      '',
    ].join('\n'),
    paths: { assets: join(home, 'posts', 'demo', 'assets') },
  }

  // 1. 图片位规划（封面 3:2 横版 + 小节插图，不再有文末收尾图）
  const plan = planImages(post)
  assert.deepEqual(plan.slots.map((slot) => slot.id), ['cover', 'inline-1', 'inline-2'])
  assert.deepEqual(plan.slots.map((slot) => slot.role), ['cover', 'inline', 'inline'])
  assert.deepEqual(plan.slots.map((slot) => slot.ratio), ['3:2', '16:9', '16:9'])
  assert.ok(plan.slots[0].prompt.includes('为什么我不再囤笔记软件'), plan.slots[0].prompt)
  assert.ok(plan.slots[0].prompt.includes('效率写作'), plan.slots[0].prompt)
  assert.ok(plan.slots[0].prompt.includes('三百多篇收藏'), plan.slots[0].prompt)
  assert.ok(plan.slots[1].prompt.includes('别再囤了'), plan.slots[1].prompt)
  assert.ok(plan.slots[2].prompt.includes('写一篇才算数'), plan.slots[2].prompt)
  for (const slot of plan.slots) {
    assert.ok(slot.caption.length > 0, `${slot.id} 缺少说明`)
    assert.equal(/https?:\/\//.test(slot.prompt), false, '提示词不应包含外链')
    assert.equal(/openai|midjourney|dall/i.test(slot.prompt), false, '提示词不应包含品牌名')
  }

  // 只有一个小节时不给小节插图
  const single = planImages({ ...post, body: '## 只有一个小节\n\n内容。\n' })
  assert.deepEqual(single.slots.map((slot) => slot.id), ['cover'])

  // 2. 三套主题的封面（3:2 横版 1080×720）
  const titleCount = (svg) => (svg.match(/<text class="title"/g) ?? []).length
  for (const theme of ['ink', 'mist', 'paper']) {
    const svg = coverSvg({ title: '一篇中文标题', subtitle: '副标题在这里', tags: ['效率', '写作'], theme })
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'), `${theme} 缺少 xmlns`)
    assert.ok(svg.includes('viewBox="0 0 1080 720"'), `${theme} 缺少 3:2 viewBox`)
    assert.ok(svg.includes('-apple-system,"PingFang SC","Microsoft YaHei",sans-serif'), `${theme} 字体族不对`)
    assert.equal(svg.includes('<script'), false, `${theme} 含脚本`)
    assert.equal(svg.includes('<image'), false, `${theme} 含 image`)
    assert.equal(svg.includes('href='), false, `${theme} 含外链`)
    assert.equal(svg.replace('http://www.w3.org/2000/svg', '').includes('http'), false, `${theme} 含外部 URL`)
    assert.equal(titleCount(svg), 1, `${theme} 短标题应只占一行`)
  }

  // 3. 长中文标题折行受控并补省略号（3:2 横版每行 18 字、最多三行）
  const longTitle = '很长的中文标题'.repeat(12)
  const long = coverSvg({ title: longTitle, theme: 'ink' })
  assert.equal(titleCount(long), 3, '横版最多三行')
  assert.ok(long.includes('…'), '超出部分应有省略号')
  const medium = coverSvg({ title: '很长的中文标题'.repeat(3), theme: 'mist' })
  assert.equal(titleCount(medium), 2, '21 个汉字在横版应折成两行')

  // 4. 相同输入输出完全一致
  const args = { title: '确定性封面', subtitle: '同样输入同样输出', tags: ['写作'], theme: 'paper' }
  assert.equal(coverSvg(args), coverSvg(args))

  // 5. 标题里的 XML 特殊字符被转义
  const escaped = coverSvg({ title: '<b>&"引号"\'</b>', tags: ['<&>'], theme: 'ink' })
  assert.ok(escaped.includes('&lt;b&gt;'), escaped)
  assert.ok(escaped.includes('&amp;'), escaped)
  assert.ok(escaped.includes('&quot;'), escaped)
  assert.equal(escaped.includes('<b>'), false, '未转义的标签不应出现在输出里')

  // 6. saveCover 真的写文件，内容与返回的 svg 一致
  const saved = await saveCover(post, { theme: 'mist' })
  assert.equal(saved.name, 'cover-mist.svg')
  assert.equal(saved.path, join(post.paths.assets, 'cover-mist.svg'))
  assert.equal(await readFile(saved.path, 'utf8'), saved.svg)

  // 7. saveImageBytes 校验格式并落盘
  await assert.rejects(saveImageBytes(post, { buffer: PNG, ext: 'gif' }), /不受支持/)
  await assert.rejects(saveImageBytes(post, { buffer: Buffer.alloc(0), ext: 'png' }), /图片数据为空/)
  const unsafe = await saveImageBytes(post, { buffer: PNG, ext: 'png', slot: '../evil' })
  assert.ok(unsafe.name.startsWith('ai-'), `非法 slot 应回退为 ai：${unsafe.name}`)
  const bytes = await saveImageBytes(post, { buffer: PNG, ext: 'PNG', slot: 'inline-1' })
  assert.ok(bytes.name.startsWith('inline-1-'), bytes.name)
  assert.ok(bytes.name.endsWith('.png'), bytes.name)
  assert.deepEqual(await readFile(bytes.path), PNG)

  // 8. 未配置时生图给出中文错误
  await assert.rejects(generateImage({ prompt: '一只猫' }), /尚未配置 AI 生图接口/)

  // 9. 本地桩服务：b64_json 分支与 url 分支
  let mode = 'b64'
  let seen = null
  const seenAll = []
  server = createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1')
    if (request.method === 'POST' && url.pathname === '/v1/images/generations') {
      const chunks = []
      request.on('data', (chunk) => chunks.push(chunk))
      request.on('end', () => {
        seen = { headers: request.headers, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }
        seenAll.push(seen.body)
        if (mode === 'fail') {
          response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
          response.end('上游炸了')
          return
        }
        // 模拟 gpt-image 一系：不认 response_format，带上就 400。
        if (mode === 'strict-format' && 'response_format' in seen.body) {
          response.writeHead(400, { 'content-type': 'application/json' })
          response.end(JSON.stringify({ error: { type: 'invalid_request_error', message: 'unknown parameter: response_format' } }))
          return
        }
        const payload = mode === 'url'
          ? { data: [{ url: `http://127.0.0.1:${server.address().port}/files/cover.png` }] }
          : { data: [{ b64_json: PNG.toString('base64') }] }
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify(payload))
      })
      return
    }
    if (request.method === 'GET' && url.pathname === '/files/cover.png') {
      response.writeHead(200, { 'content-type': 'image/png' })
      response.end(PNG)
      return
    }
    response.writeHead(404, { 'content-type': 'text/plain' })
    response.end('not found')
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`

  await saveConfig({
    image: { provider: 'custom', endpoint: `${base}/v1/`, apiKey: 'sk-local', model: 'stub-image-1' },
  })

  const generated = await generateImage({ prompt: '一只安静的猫', size: '512x512' })
  assert.equal(generated.ext, 'png')
  assert.deepEqual(generated.buffer, PNG)
  assert.equal(seen.headers.authorization, 'Bearer sk-local')
  assert.equal(seen.headers['content-type'], 'application/json')
  assert.equal(seen.body.model, 'stub-image-1')
  assert.equal(seen.body.prompt, '一只安静的猫')
  assert.equal(seen.body.size, '512x512')
  assert.equal(seen.body.n, 1)
  assert.equal(seen.body.response_format, 'b64_json')

  const defaulted = await generateImage({ prompt: '默认尺寸' })
  assert.equal(defaulted.ext, 'png')
  assert.equal(seen.body.size, '1024x1024', '未指定尺寸时用配置里的默认值')

  mode = 'url'
  const downloaded = await generateImage({ prompt: '走 url 分支' })
  assert.equal(downloaded.ext, 'png')
  assert.deepEqual(downloaded.buffer, PNG)

  // 上游不认 response_format 时自动退让重试（gpt-image-1/2 与多数聚合网关的真实行为）。
  mode = 'strict-format'
  const beforeRetry = seenAll.length
  const retried = await generateImage({ prompt: '不认 response_format 的上游', size: '1536x1024' })
  assert.equal(retried.ext, 'png')
  assert.deepEqual(retried.buffer, PNG)
  assert.equal(seenAll.length - beforeRetry, 2, '应重试一次：先带 response_format，失败后再去掉')
  assert.equal('response_format' in seenAll[beforeRetry], true)
  assert.equal('response_format' in seenAll[beforeRetry + 1], false, '重试请求必须去掉 response_format')
  assert.equal(seenAll[beforeRetry + 1].model, 'stub-image-1')
  assert.equal(seenAll[beforeRetry + 1].prompt, '不认 response_format 的上游')
  assert.equal(seenAll[beforeRetry + 1].size, '1536x1024', '重试时仍保留 size')
  mode = 'b64'

  mode = 'fail'
  await assert.rejects(generateImage({ prompt: '失败分支' }), (error) => {
    assert.match(error.message, /生图接口返回 500/)
    assert.ok(error.message.includes('上游炸了'), error.message)
    // 本机网关的 5xx 要给可执行的排查方向，而不是把上游原文一抛了事。
    assert.ok(error.message.includes('本机网关'), error.message)
    return true
  })

  // 10. 本机接口不填密钥也能生图，且不发送 authorization
  mode = 'b64'
  await saveConfig({ image: { provider: 'custom', endpoint: `${base}/v1`, apiKey: '', model: 'stub-image-1' } })
  const keyless = await generateImage({ prompt: '本机接口免密钥' })
  assert.deepEqual(keyless.buffer, PNG)
  assert.equal('authorization' in seen.headers, false, '本机接口不发送 authorization')

  // 11. 远程接口仍然要求密钥
  await saveConfig({ image: { provider: 'custom', endpoint: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-image-1' } })
  await assert.rejects(generateImage({ prompt: '一只猫' }), /尚未配置 AI 生图接口/)

  // 12. 插入落点：封面进文首、段落序号进中间、插图进小节（用户报的「封面为什么跑到文末」）
  const body = ['# 标题', '', '开头段落。', '', '## 小节一', '', '正文一。', '', '## 小节二', '', '正文二。'].join('\n')
  const atTop = insertImageAtAnchor(body, '/a.png', { position: 'top', alt: '封面' })
  assert.ok(atTop.startsWith('# 标题\n\n![封面](/a.png)'), atTop)
  assert.ok(atTop.indexOf('![封面]') < atTop.indexOf('开头段落'), '封面必须落在正文最前面')
  assert.equal(atTop.split('![封面]').length - 1, 1, '只插入一次')

  // 不传 alt 时不写替代文本：正文里不会冒出「配图」这类与文章无关的字样
  const noHeadingTop = insertImageAtAnchor('开头段落。\n\n## 小节一\n\n正文一。', '/a.png', { position: 'top' })
  assert.ok(noHeadingTop.startsWith('![](/a.png)\n\n开头段落。'), noHeadingTop)
  assert.equal(insertImageAtAnchor('', '/a.png', { position: 'top' }), '![](/a.png)\n', '空正文也能放封面')
  assert.equal(insertImageAtAnchor('# 标题\n', '/a.png', { position: 'top', alt: '封面' }), '# 标题\n\n![封面](/a.png)\n')
  assert.equal(insertImageAtAnchor(body, '/a.png', {}).includes('![配图]'), false, '默认不写「配图」')

  // 段落序号：插到第 2 个普通段落（正文一）之后，仍在「小节一」范围内
  const atParagraph = insertImageAtAnchor(body, '/a.png', { afterParagraph: 2 })
  assert.ok(atParagraph.includes('正文一。\n\n![](/a.png)'), atParagraph)
  assert.ok(atParagraph.indexOf('![]') < atParagraph.indexOf('## 小节二'), '第 2 段之后应落在小节二之前')
  // 序号超界时退回文末，不丢图
  const overflow = insertImageAtAnchor(body, '/a.png', { afterParagraph: 99 })
  assert.ok(overflow.trimEnd().endsWith('![](/a.png)'), overflow)

  const atTail = insertImageAtAnchor(body, '/a.png', { alt: '尾图' })
  assert.ok(atTail.endsWith('![尾图](/a.png)\n'), atTail)
  assert.ok(atTail.indexOf('![尾图]') > atTail.indexOf('正文二'), '不带 position 仍是文末')
  const atAnchor = insertImageAtAnchor(body, '/a.png', { anchorHeading: '小节一', alt: '插图' })
  assert.ok(atAnchor.indexOf('![插图]') > atAnchor.indexOf('## 小节一'), atAnchor)
  assert.ok(atAnchor.indexOf('![插图]') < atAnchor.indexOf('## 小节二'), '插图留在自己的小节里')
  assert.equal(insertImageAtAnchor(body, '/a.png', { position: 'top', anchorHeading: '小节二' }).startsWith('# 标题\n\n![]'), true,
    'position 优先于 anchorHeading')

  console.log('images passed: 规划/三主题封面/折行/转义/确定性/落盘/生图两个分支/本机接口免密钥/四种插入落点 共 13 组断言通过')
} finally {
  if (server) await new Promise((resolve) => server.close(resolve))
  process.env.LUOZHI_HOME = savedEnv.home
  process.env.LUOZHI_CONFIG = savedEnv.config
  await rm(home, { recursive: true, force: true })
}

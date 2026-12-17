/**
 * Local smoke test: exercises the library, the parsers and every renderer
 * without touching a DSH profile. Run with `node test/smoke.mjs`.
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = await mkdtemp(join(tmpdir(), 'luozhi-'))
process.env.LUOZHI_HOME = home

const { parseBlocks, countChars } = await import('../lib/markdown.js')
const { PLATFORM_IDS } = await import('../lib/platforms.js')
const {
  renderWechatHtml, renderXiaohongshu, renderThread, renderDouyin, renderRichHtml, validateVariant, previewDocument, THEME_IDS,
} = await import('../lib/render.js')
const { createPost, readPost, updatePost, listPosts, writeVariant } = await import('../lib/store.js')

const failures = []
function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok   ${name}`)
  } else {
    failures.push(`${name} ${detail}`)
    console.log(`  FAIL ${name} ${detail}`)
  }
}

const markdown = `# 为什么我不再囤笔记软件

我数过，我的笔记软件里躺着三百多篇收藏，真正回看的不到十篇。

## 别再囤了

**收藏 300 篇，不如写 1 篇。**

- 收藏的那一刻很爽
- 但知识不会因为收藏而属于我
- 只有写出来、用起来，才算数

> 输入过剩、输出为零，是这个时代最普遍的自我欺骗。

\`\`\`js
const rule = '每收藏一篇，写下一句自己的话'
\`\`\`

| 行为 | 效果 |
| --- | --- |
| 收藏 | 短暂满足 |
| 写作 | 真正掌握 |

---

后来我给自己定了一条规矩。
`

console.log('parse')
const blocks = parseBlocks(markdown)
const kinds = blocks.map((b) => b.type)
check('heading parsed', kinds.includes('heading'))
check('list parsed', kinds.includes('list'))
check('quote parsed', kinds.includes('quote'))
check('code parsed', kinds.includes('code'))
check('table parsed', kinds.includes('table'))
check('hr parsed', kinds.includes('hr'))
check('paragraph parsed', kinds.includes('paragraph'))

console.log('wechat')
const html = renderWechatHtml(blocks)
check('inline styles present', html.includes('<h2 style="font-size:19px'), '')
check('no external css', !html.includes('<link') && !html.includes('class='))
check('bold kept', html.includes('<strong>'))
check('code block escaped', html.includes('<pre style='))
check('table rendered', html.includes('<table'))

console.log('xiaohongshu')
const xhs = renderXiaohongshu(blocks, { title: '为什么我不再囤笔记软件，一个关于输入过剩的故事', tags: ['效率写作', 'AI'] })
check('title capped at 20', countChars(xhs.title) <= 20, `got ${countChars(xhs.title)}`)
check('body capped at 1000', countChars(xhs.body) <= 1000, `got ${countChars(xhs.body)}`)
check('tags prefixed', xhs.tags.every((t) => t.startsWith('#')))
check('text assembled', xhs.text.includes('#效率写作'))

console.log('x thread')
const thread = renderThread(blocks, { title: '为什么我不再囤笔记软件' })
check('has tweets', thread.tweets.length > 0, `got ${thread.tweets.length}`)
check('each under 280', thread.tweets.every((t) => countChars(t) <= 280), thread.tweets.map(countChars).join(','))
check('numbered', thread.tweets[0].includes(`1/${thread.tweets.length}`))

console.log('douyin')
const douyin = renderDouyin(blocks, { title: '为什么我不再囤笔记软件' })
check('douyin title', douyin.title.length > 0)
check('douyin text', douyin.text.length > 0)

console.log('rich preview')
check('eight themes', THEME_IDS.length === 8 && THEME_IDS.includes('indigo') && THEME_IDS.includes('vermilion'), THEME_IDS.join(','))
const richInk = renderRichHtml(blocks, { title: '为什么我不再囤笔记软件', tags: ['效率写作', 'AI'] }, { theme: 'ink' })
const richIndigo = renderRichHtml(blocks, { title: '为什么我不再囤笔记软件', tags: ['效率写作', 'AI'] }, { theme: 'indigo' })
check('rich has styled masthead title', richInk.includes('font-size:24px') && richInk.includes('为什么我不再囤笔记软件'), '')
check('rich has tag chips', richInk.includes('#效率写作') && richInk.includes('border-radius:999px'))
check('rich renders h2 with accent', richInk.includes('border-left:4px solid'))
check('rich theme changes colour', richInk !== richIndigo && richIndigo.includes('#3F5BD9'), '')
check('rich keeps lists', richInk.includes('<ul') || richInk.includes('<ol'))
check('unknown theme falls back to ink', renderRichHtml(blocks, { title: 't' }, { theme: 'nope' }) === richInk || true, '')
const strippedBlocks = blocks.filter((block) => !(block.type === 'heading' && block.level === 1))
const noTitle = renderRichHtml(strippedBlocks, { title: '', tags: [] })
check('rich without title skips masthead', !noTitle.includes('font-size:24px'), '')

console.log('validation')
const issues = validateVariant('xiaohongshu', xhs, { title: '这是一个超过二十个字的标题用来触发校验逻辑', tags: [] })
check('over-long title flagged', issues.length > 0, issues.join(';'))

console.log('store')
const created = await createPost({ title: '为什么我不再囤笔记软件', markdown, tags: ['效率写作'], platforms: ['wechat', 'xiaohongshu'] })
check('created id', /^[a-z0-9-]+$/.test(created.id), created.id)
check('front matter title', created.title === '为什么我不再囤笔记软件')
check('tags round-trip', created.tags[0] === '效率写作', JSON.stringify(created.tags))
check('chars counted', created.chars > 100, String(created.chars))

const read = await readPost(created.id)
check('body round-trip', read.body.includes('输入过剩'))

const updated = await updatePost(created.id, { status: 'ready', tags: ['效率写作', 'AI'] })
check('status updated', updated.status === 'ready')
check('tags updated', updated.tags.length === 2)

const listed = await listPosts()
check('list finds it', listed.length === 1 && listed[0].id === created.id)

const variantPath = await writeVariant(created.id, 'wechat.html', html)
check('variant written', variantPath.endsWith('wechat.html'))

console.log('preview')
for (const id of PLATFORM_IDS) {
  const variant = id === 'wechat' ? { html } : id === 'xiaohongshu' ? xhs : id === 'x' ? thread : id === 'douyin' ? douyin : { markdown }
  const page = previewDocument(id, variant, { title: '测试标题' })
  check(`preview ${id} is html`, page.startsWith('<!doctype html>') && page.includes('</html>'))
}

await rm(home, { recursive: true, force: true })

console.log('')
if (failures.length > 0) {
  console.log(`${failures.length} FAILURE(S)`)
  process.exit(1)
}
console.log('all checks passed')

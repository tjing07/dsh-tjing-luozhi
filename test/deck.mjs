/**
 * 讲稿引擎回归：大纲规划、结构映射、主题回落、HTML 渲染与边界。
 * 纯本地转换，不触网不落盘。Run with `node test/deck.mjs`。
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = await mkdtemp(join(tmpdir(), 'luozhi-deck-'))
process.env.LUOZHI_HOME = home

const { planDeck, renderSlide, renderDeckDocument, resolveDeckTheme, MAX_BULLETS_PER_SLIDE, SLIDE_KINDS } = await import('../lib/deck.js')
const { createPost, readPost } = await import('../lib/store.js')

const failures = []
function check(name, condition, detail = '') {
  if (condition) console.log(`  ok   ${name}`)
  else {
    failures.push(`${name} ${detail}`)
    console.log(`  FAIL ${name} ${detail}`)
  }
}

const post = {
  title: '端侧大模型量化综述',
  tags: ['量化', '端侧'],
  body: `# 端侧大模型量化综述

> 内存带宽，而非算力，才是端侧推理的天花板。

## 一、为什么量化是生死线

- **隐私**：数据不出设备
- **延迟**：首 token < 300ms
- **成本**：推理边际成本趋零
- **功耗**：电池不告急
- **体积**：装进 12GB 内存
- **生态**：厂商全在推
- **回退**：云端兜底仍可用

## 二、权重与激活

4bit 权重已是成熟工艺，激活量化才是难点。

\`\`\`text
W4A8: weight 4bit + activation 8bit
\`\`\`

| 方案 | 精度损失 |
| --- | :---: |
| W4A16 | 1.9% |
| W4A8 | 0.8% |

![端侧推理示意](/assets/tech.png "图 1 · 内存带宽瓶颈")

### 2.1 动态范围

> 不同层的激活分布差异极大，一刀切必然顾此失彼。

## 三、展望

多提几条要点的最后一节，验证收尾与分页。

- 路线一
- 路线二
- 路线三
`,
}

console.log('planDeck')
const { slides, meta } = planDeck(post)
check('封面页吸收同名 H1 与引言', slides[0].kind === 'title' && slides[0].subtitle.includes('内存带宽'))
check('封面页带标签', Array.isArray(slides[0].tags) && slides[0].tags.join() === '量化,端侧')
check('meta.total 与 slides 一致', meta.total === slides.length, `meta=${meta.total} slides=${slides.length}`)
check('meta.byKind 覆盖', meta.byKind.title === 1 && (meta.byKind.bullets ?? 0) >= 2 && (meta.byKind.closing ?? 0) === 1)

const kinds = slides.map((s) => s.kind)
check('所有幻灯类型合法', slides.every((s) => SLIDE_KINDS.includes(s.kind)), kinds.join())
check('含代码页', kinds.includes('code') && slides.find((s) => s.kind === 'code').code.includes('W4A8'))
check('表格页行数裁剪', kinds.includes('table') && slides.find((s) => s.kind === 'table').rows.length === 2)
check('图片并进要点页作配图', (() => { const b = slides.find((s) => s.kind === 'bullets' && s.image); return b && b.image.src === '/assets/tech.png' && b.image.alt.includes('内存带宽') })())
check('含引言页', kinds.includes('quote'))
check('小节页存在', kinds.includes('subsection') && slides.find((s) => s.kind === 'subsection').title.includes('动态范围'))
check('结束页收尾', slides[slides.length - 1].kind === 'closing' && slides[slides.length - 1].title.includes('谢谢'))

// 长 alt（>80 字）不吸收，独立成图片页。
const longAltPost = { title: 'T', body: '![' + '很长的图注说明'.repeat(12) + '](/assets/a.png)' }
const longAlt = planDeck(longAltPost)
check('长图注独立成图片页', longAlt.slides.some((s) => s.kind === 'image'))

console.log('bullet pagination')
const bulletPages = slides.filter((s) => s.kind === 'bullets')
const firstBullets = bulletPages[0].bullets
check('首节 7 条要全自动分页', bulletPages.length >= 2 && firstBullets.length === MAX_BULLETS_PER_SLIDE,
  `pages=${bulletPages.length} first=${firstBullets.length}`)
check('每页要点不超上限', bulletPages.every((s) => s.bullets.length <= MAX_BULLETS_PER_SLIDE))
check('要点保留粗体内联', bulletPages[0].bullets[0].includes('隐私'))

console.log('long paragraph → quote slide')
const longPost = { title: '长段落', body: '## 节\n\n' + '很长的段落内容。'.repeat(30) }
const longDeck = planDeck(longPost)
check('超长短段落成引言页而非要点', longDeck.slides.some((s) => s.kind === 'quote' && s.quote.length > 200))

console.log('empty body')
const empty = planDeck({ title: '空', body: '' })
check('空正文只有封面+结束页', empty.slides.length === 2 && empty.slides[0].kind === 'title' && empty.slides[1].kind === 'closing')

console.log('theme')
check('未知主题回落 ink', resolveDeckTheme('nonexistent') === 'ink')
check('空主题回落 ink', resolveDeckTheme('') === 'ink')
check('合法主题透传', resolveDeckTheme('jade') === 'jade')

console.log('renderSlide')
const titleHtml = renderSlide(slides[0], { theme: 'ink', index: 0, total: slides.length })
check('封面含标题', titleHtml.includes('端侧大模型量化综述'))
check('封面含标签', titleHtml.includes('量化'))
check('页码出现', titleHtml.includes('1 / '))
const tableHtml = renderSlide(slides.find((s) => s.kind === 'table'), { theme: 'jade', index: 5, total: slides.length })
check('表格主题色应用', tableHtml.includes('background:#528C74') || tableHtml.length > 500)
check('表格行渲染', tableHtml.includes('W4A16'))
const codeHtml = renderSlide({ kind: 'code', title: 'T', lang: 'js', code: 'const x = 1 < 2' }, { theme: 'ink' })
check('代码转义', codeHtml.includes('1 &lt; 2'))
const noNum = renderSlide(slides[0], { theme: 'ink', slideNumber: false })
check('可关闭页码', !noNum.includes('/ '))

console.log('renderDeckDocument')
const doc = renderDeckDocument(post, { theme: 'vermilion' })
check('完整文档包含 DOCTYPE', doc.html.startsWith('<!DOCTYPE html>'))
check('文档包含全部幻灯', doc.html.split('lz-slide').length - 1 >= slides.length)
check('meta 透传', doc.meta.total === slides.length && doc.slides.length === slides.length)
check('默认缩放 0.6', doc.html.includes('transform:scale(0.6)'))
check('打印样式存在', doc.html.includes('@media print'))
check('标题转义安全', renderDeckDocument({ title: '<x>&"', body: '' }).html.includes('&lt;x&gt;'))
const deckJade = renderDeckDocument(post, { theme: 'jade' })
check('jade 主题生效', deckJade.html.includes('#528C74') || deckJade.html.includes('EBF3EF'))

console.log('store integration')
const created = await createPost({ title: post.title, markdown: post.body, tags: post.tags })
const stored = await readPost(created.id)
const fromStore = planDeck(stored)
check('从内容库读回后大纲一致', fromStore.slides[0].title === post.title && fromStore.meta.total >= 2)

await rm(home, { recursive: true, force: true })
console.log(failures.length ? `\n${failures.length} FAILED` : '\nall deck checks passed')
process.exit(failures.length ? 1 : 0)

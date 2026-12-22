// Use real React for all three states. Content is data, not executable HTML.
import assert from 'node:assert/strict'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createDeckModule, withLayout, moveSlide, parsePages } from '../src/modules/deck.js'
import { deckDictionary, SAMPLE } from '../src/modules/deck-copy.js'
import { DECK_CSS } from '../src/modules/deck-css.js'
import { navigationTarget, clock } from '../src/modules/deck-stage.js'
import { createAppShell } from '../src/app.js'
import { checkedSlides, DESIGNS, slideScene } from '../lib/slide-design.js'

const calls = []
const api = { get: url=>calls.push(url), post: url=>calls.push(url) }
const { DeckModule } = createDeckModule(React, {api})
const { AppShell } = createAppShell(React, {deck:DeckModule})
const render = (C,props) => renderToStaticMarkup(React.createElement(C,props))
const entry = render(AppShell,{module:'deck'})
for(const label of ['直接生成 PPT','演讲时长','我的演示','空白演示'])assert.ok(entry.includes(label),label)
assert.ok(!entry.includes('新建演示'),'brief 首页不再重复放「新建演示」（已有空白演示）')
assert.match(entry,/aria-label="模块导航"/)
assert.doesNotMatch(entry,/class="lz-write"/)
assert.equal(navigationTarget('Home',3,6),0)
assert.equal(navigationTarget('End',0,6),5)
assert.equal(navigationTarget(' ',5,6),5)
assert.equal(navigationTarget('ArrowLeft',1,6),0)
assert.equal(navigationTarget('PageDown',1,6),2)
assert.equal(navigationTarget('Tab',1,6),null)
assert.equal(clock(635),'10:35')
assert.match(entry,/data-step="brief"/)
for(const label of ['PPT 创作','演示要求','参考文稿','听众','用途','页数','文字量','生成方式','生成 HTML','看一份完整示例']) assert.ok(entry.includes(label),label)
assert.ok(!entry.includes('生成大纲'),'写要求页的「生成大纲」入口已移除')
for(const {name} of Object.values(DESIGNS)) assert.ok(entry.includes(name),name)
assert.equal((entry.match(/class="ld-design"/g)||[]).length,4)
assert.doesNotMatch(entry, /iframe|<script/) // no auto conversion, no embed
assert.match(DECK_CSS,/var\(--lz-bg,/)
assert.match(DECK_CSS,/var\(--lz-accent-text,/)
assert.match(DECK_CSS,/@container lzdeck \(max-height: 670px\)/)
assert.match(DECK_CSS,/prefers-reduced-motion/)
assert.doesNotMatch(DECK_CSS,/#[0-9a-f]{3,6}/i)
const slides = checkedSlides(SAMPLE)
const studio = (step,extra = {})=>({studio:{data:{step,slides,design:'landscape',origin:'ai',active:2,prompt:'',material:'',...extra}}})
const editor = render(DeckModule,studio('outline'))
assert.match(editor,/aria-label="本页标题"/)
assert.ok(editor.includes('新建演示'),'大纲步骤里保留「新建演示」入口')
assert.ok(!editor.includes('已存到本机'),'不显示保存状态小字')
assert.ok(editor.includes(slides[2].notes))
for(const label of ['版式','上移','下移','插入一页','删除本页','演讲备注','预览 PPT','左右对比']) assert.ok(editor.includes(label),label)
const local=render(DeckModule,studio('brief',{mode:'local',purpose:'技术分享',pages:5,density:'regular',prompt:'DO_NOT_PASTE_THIS_BRIEF'}))
assert.match(local,/摘编材料/)
assert.match(local,/<option value="local" selected="">本地摘编/)
assert.doesNotMatch(local,/DO_NOT_PASTE_THIS_BRIEF/)
const preview=render(DeckModule,studio('preview'))
assert.equal((preview.match(/class="ld-thumb"/g)||[]).length,slides.length)
assert.equal((preview.match(/viewBox="0 0 960 540"/g)||[]).length,slides.length+1)
assert.match(preview,/导出 PPTX/)
assert.match(preview,/导出 HTML/)
assert.match(preview,/aria-current="page"/)
assert.match(preview,/放映/)
assert.match(preview,/排练/)
assert.ok(!preview.includes(slides[2].notes))
const edited = structuredClone(slides)
edited[2].title = '</text><script>bad()</script>'
assert.doesNotMatch(render(DeckModule,studio('preview',{slides:edited})),/<script>/)
const en = createDeckModule(React,{api,translate:key=>deckDictionary.en[key]})
assert.match(render(en.DeckModule,{}),/Generate HTML/)
assert.deepEqual(calls,[])
assert.deepEqual(checkedSlides(moveSlide(slides,1,3)).map(s=>s.title),[0,2,3,1,4,5].map(i=>slides[i].title))
assert.equal(moveSlide(slides,1,0),slides)
assert.equal(moveSlide(slides,2,slides.length-1),slides)
assert.equal(withLayout(slides[0],'statement'),slides[0])
assert.equal(withLayout(slides[1],'compare').items.length,2)
assert.equal(withLayout(withLayout(slides[1],'compare'),'statement').notes,slides[1].notes)
const changed = withLayout(slides[3],'statement')
assert.equal(changed.items.length,0)
assert.ok(slides[3].items.every(it=>changed.notes.includes(it.detail)))
assert.equal(parsePages('做五页的汇报'),5)
assert.equal(parsePages('总计 11 页。'),11)
for (const s of ['第 3 页放图','第八页对比','生成15页','改成2-5页','4至6页','第 十二 页']) assert.ok(!parsePages(s),s)
for(const key of Object.keys(DESIGNS)) {
  const art=slides.map((s,i)=>slideScene(s,key,i,slides.length,slides[0].title))
  assert.notEqual(art[0].elements.length,art[1].elements.length)
  assert.ok(art[0].elements.some(el=>el.type==='text'&&el.lines[0]===slides[0].title),'short Chinese headline on one line')
  for (const scene of art) for (const el of scene.elements.filter(el=>el.type==='text')) {
    assert.ok(el.x>=0&&el.y>=0&&el.x+el.w<=960 && el.y+el.h<=540,JSON.stringify(el))
    assert.ok(el.size>=13)
  }
}
console.log('deck module passed: real React brief, editor, layout preservation, adaptive SVG, labels and preview')

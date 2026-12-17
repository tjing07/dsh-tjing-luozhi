import assert from 'node:assert/strict'
import { EditorState, EditorSelection } from '@codemirror/state'
import { markdown } from '@codemirror/lang-markdown'
import { GFM } from '@lezer/markdown'
import { undo, redo, history } from '@codemirror/commands'
import { liveRanges, liveDecorations, syncMarkdown, parseImageMarkdown, renderableImageSrc, blockImageDecorations, imageModels, imagePreview } from '../src/live-editor.js'

// Real CodeMirror document/selection/parser state; no fake DOM or browser.
const doc = '# 标题\n\n**粗体** 和 *斜体*、`代码`、~~删除~~\n\n- 项目\n- [x] 完成\n\n> 引用\n\n[链接](https://example.com)\n\n```js\nconst a = 1\n```\n\n最后一行'
let state = EditorState.create({ doc, selection: { anchor: doc.length }, extensions: [markdown({ extensions: GFM }), history()] })
const ranges = () => liveRanges(state)
const hidden = () => ranges().filter((r) => r.value.spec.widget || r.value.constructor.name === 'PointDecoration')
assert.ok(ranges().some((r) => r.value.spec.class?.includes('lz-md-h1')), 'heading gets display typography without entering a preview mode')
assert.ok(ranges().some((r) => r.value.spec.class === 'lz-md-strong'), 'bold gets live mark')
assert.ok(ranges().some((r) => r.value.spec.class === 'lz-md-em'), 'italic gets live mark')
assert.ok(ranges().some((r) => r.value.spec.class === 'lz-md-strike'), 'GFM strike gets live mark')
assert.ok(ranges().some((r) => r.value.spec.widget?.text === '•'), 'inactive list marker becomes bullet')
assert.ok(ranges().some((r) => r.value.spec.widget?.text === '☑'), 'inactive task marker becomes checked box')
assert.ok(ranges().some((r) => r.value.spec.class === 'lz-md-quote'), 'quotes get border style')
assert.ok(ranges().some((r) => r.value.spec.class === 'lz-md-fenced'), 'code fences get code block style')
assert.ok(hidden().length > 5, 'inactive lines hide Markdown punctuation')
assert.doesNotThrow(() => liveDecorations(state), 'nested sorted decoration ranges are valid')
const fenceLine = state.doc.line(13)
const bounded = liveRanges(state, { from: fenceLine.from, to: fenceLine.to })
assert.ok(bounded.filter((r) => r.value.spec.class === 'lz-md-fenced').every((r) => r.from === fenceLine.from), 'long code block line decoration work is limited to the viewport')
assert.doesNotThrow(() => liveDecorations(state, { from: fenceLine.from, to: fenceLine.to }), 'viewport decorations remain valid')
assert.equal(state.doc.toString(), doc, 'presentation never mutates saved Markdown')

const bold = state.doc.line(3)
state = state.update({ selection: { anchor: bold.from + 3 } }).state
assert.ok(!hidden().some((r) => r.from >= bold.from && r.to <= bold.to), 'moving caret onto line reveals its source')
assert.ok(ranges().some((r) => r.value.spec.class === 'lz-md-strong'), 'active line still displays bold')
state = state.update({ selection: EditorSelection.single(0, state.doc.length) }).state
assert.equal(hidden().length, 0, 'select-all reveals source for copying and editing')

state = state.update({ selection: { anchor: state.doc.length } }).state
const before = state.doc.toString()
state = state.update({ changes: { from: state.doc.length, insert: '\n中文输入 **即时粗体**' } }).state
assert.ok(ranges().some((r) => r.value.spec.class === 'lz-md-strong' && r.from > before.length), 'new text gets markup immediately while typing')
const target = { get state() { return state }, dispatch(tr) { state = tr.state } }
assert.equal(undo(target), true, 'native editor undo works')
assert.equal(state.doc.toString(), before)
assert.equal(redo(target), true, 'native editor redo works')
assert.ok(state.doc.toString().endsWith('中文输入 **即时粗体**'))

const empty = EditorState.create({ doc: '', extensions: [markdown()] })
assert.doesNotThrow(() => liveDecorations(empty), 'empty note is a valid live editor state')
const hostile = EditorState.create({ doc: '<img src=x onerror=alert(1)>\n\n结束', selection: { anchor: 0 }, extensions: [markdown()] })
assert.equal(liveRanges(hostile).filter((r) => r.value.spec.widget).length, 0, 'raw HTML is never mounted or executed')
let syncState = EditorState.create({ doc: '前文 中间 后文', selection: { anchor: 2 }, extensions: [history()] })
const syncTarget = { get state() { return syncState }, composing: false, dispatch(spec) { syncState = syncState.update(spec).state } }
assert.equal(syncMarkdown(syncTarget, '前文 中间改动 后文'), true)
assert.equal(syncState.selection.main.head, 2, 'external patch preserves selection before changed text')
assert.equal(undo({ state: syncState, dispatch() { throw new Error('external sync must not create undo history') } }), false)
syncTarget.composing = true
assert.equal(syncMarkdown(syncTarget, '外部正文'), false, 'external replacement defers during IME composition')
assert.equal(syncState.doc.toString(), '前文 中间改动 后文')
// 配图：Markdown 图片在编辑态直接显示成图片（用户报的「配图完成后文章里没有图」）。
const imageDoc = '开头\n\n![窗边书桌](/api/luozhi/asset?id=note-1&name=ai-1.png)\n\n段落里 ![内联图](https://example.com/a.png) 还有字\n\n![坏图](data:image/png;base64,AAAA)'
let imageState = EditorState.create({ doc: imageDoc, selection: { anchor: 0 }, extensions: [markdown({ extensions: GFM }), imagePreview] })
const imageLine = imageState.doc.line(3)
const collect = (set) => {
  const out = []
  set.between(0, imageState.doc.length, (from, to, value) => { out.push({ from, to, value }) })
  return out
}
// 块级替换只能来自 StateField：来自 ViewPlugin 时 CodeMirror 会抛
// RangeError("Block decorations may not be specified via plugins")，图片就永远不显示。
const blockSet = imageState.field(imagePreview)
const blockImages = collect(blockSet)
assert.equal(blockImages.length, 1, '独占一行的图片进块级装饰字段')
assert.equal(blockImages[0].value.spec.block, true, '独占一行的图片按块级渲染')
assert.equal(blockImages[0].from, imageLine.from)
assert.equal(blockImages[0].to, imageLine.to)
assert.equal(blockImages[0].value.spec.widget.alt, '窗边书桌')
assert.equal(blockImages[0].value.spec.widget.src, '/api/luozhi/asset?id=note-1&name=ai-1.png')
assert.equal(imageModels(imageState).filter((model) => model.block).length, 1, '只把独占一行的图片当块级')
assert.ok(liveRanges(imageState).every((range) => range.value.spec.block !== true),
  '插件给出的装饰里绝不能有块级替换，否则整个编辑器渲染直接抛错')
const inlineImage = liveRanges(imageState).find((range) => range.value.spec.widget?.src === 'https://example.com/a.png')
assert.ok(inlineImage && inlineImage.value.spec.block !== true, '段落中的图片内联渲染')
assert.equal(liveRanges(imageState).filter((range) => range.value.spec.widget?.src).length, 1, '块级图片不再由插件重复渲染')
assert.doesNotThrow(() => liveDecorations(imageState), '图片装饰的范围顺序合法')
imageState = imageState.update({ selection: { anchor: imageLine.from + 2 } }).state
assert.equal(imageState.field(imagePreview).size, 0, '光标移到图片行就露出原始 Markdown')
assert.equal(liveRanges(imageState).filter((range) => range.value.spec.widget?.src && range.from >= imageLine.from && range.to <= imageLine.to).length, 0, '光标所在的图片行不再内联渲染')
assert.equal(parseImageMarkdown('![图](/api/luozhi/asset?id=a&name=b.png)').src, '/api/luozhi/asset?id=a&name=b.png')
assert.equal(parseImageMarkdown('![](https://example.com/a.png)').alt, '')
assert.equal(parseImageMarkdown('![图](javascript:alert)'), null, 'javascript: 不被当成图片源')
assert.equal(renderableImageSrc('data:image/png;base64,AAAA'), '')
assert.equal(renderableImageSrc('//evil.example/a.png'), '')
assert.equal(renderableImageSrc('/api/luozhi/asset?id=a&name=b.png'), '/api/luozhi/asset?id=a&name=b.png')
const noImage = EditorState.create({ doc: '纯文本', extensions: [markdown({ extensions: GFM }), imagePreview] })
assert.equal(noImage.field(imagePreview).size, 0, '没有图片时字段为空')
const twoImages = EditorState.create({
  doc: '![一](/api/luozhi/asset?id=a&name=1.png)\n\n正文\n\n![二](/api/luozhi/asset?id=a&name=2.png)',
  selection: { anchor: 0 },
  extensions: [markdown({ extensions: GFM }), imagePreview],
})
assert.equal(twoImages.field(imagePreview).size, 1, '光标所在的那一行露出源码，另一张仍然是块级图片')
const relaxed = twoImages.update({ selection: { anchor: twoImages.doc.line(3).from } }).state
const twoSet = relaxed.field(imagePreview)
assert.equal(twoSet.size, 2, '多张独占一行的图片各占一个块级位')
const ordered = []
twoSet.between(0, relaxed.doc.length, (from) => { ordered.push(from) })
assert.deepEqual(ordered, [0, relaxed.doc.line(5).from], '块级图片范围按文档顺序排列且各自覆盖整行')
console.log('live editor passed: real parser, live styles, source reveal, selection, Chinese text, inline images, block image field, undo/redo, raw Markdown preservation')

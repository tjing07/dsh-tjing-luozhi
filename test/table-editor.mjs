import assert from 'node:assert/strict'
import { EditorState, EditorSelection } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { markdown } from '@codemirror/lang-markdown'
import { GFM } from '@lezer/markdown'
import { tableModels, tableDecorations, tableIsActive, tablePreview, tableFocus } from '../src/live-tables.js'
import { liveRanges } from '../src/live-editor.js'

// Real CM state/parser/decorations. Deliberately no simulated DOM or browser.
const make = (doc, anchor) => {
  doc = doc.replace(/\r\n?/g, '\n')
  return EditorState.create({ doc, selection: { anchor: anchor ?? doc.length }, extensions: [markdown({ extensions: GFM }), tablePreview] })
}
const count = (set) => { let n = 0; set.between(0, 1e9, () => { n++ }); return n }
const displayCount = (state) => count(state.facet(EditorView.decorations)[0])
const text = (tokens) => tokens.map((token) => token.text ?? text(token.children)).join('')
const source = '前文\n\n| 名称 | 居中 | 数量 |\n| :--- | :---: | ---: |\n| **测试** | a\\|b | 3 |\n| 空白 | | |\n| 短行 |\n| 多列 | a | b | 忽略 |\n\n后文'
let state = make(source)
let [table] = tableModels(state)
assert.equal(tableModels(state).length, 1)
assert.equal(table.header.length, 3)
assert.deepEqual(table.align, ['left', 'center', 'right'])
assert.equal(text(table.rows[0][0].tokens), '测试')
assert.equal(table.rows[0][0].tokens[0].tag, 'strong')
assert.equal(text(table.rows[0][1].tokens), 'a|b', 'escaped pipe stays inside its cell')
assert.equal(table.rows[1][1].text, '', 'empty middle cell keeps its column')
assert.equal(table.rows[1][2].text, '')
assert.deepEqual(table.rows[2].map((cell) => cell.text), ['短行', '', ''], 'missing cells are padded')
assert.equal(table.rows[3].length, 3, 'extra columns do not expand the table')
assert.ok(!tableIsActive(state, table))
assert.equal(count(tableDecorations(state)), 1, 'inactive table is a multiline block replacement')
assert.equal(displayCount(state), 1, 'block decorations are provided directly by StateField')
assert.ok(!liveRanges(state).some((r) => r.from >= table.from && r.to <= table.to), 'inline plugin does not overlap block table replacement')
assert.equal(state.doc.toString(), source, 'rendering preserves exact original Markdown')

state = state.update({ selection: { anchor: table.rows[0][1].from } }).state
assert.equal(displayCount(state), 0, 'click source offset reveals the entire table for editing')
state = state.update({ effects: tableFocus.of(false) }).state
assert.equal(displayCount(state), 1, 'focus-only blur renders a standalone table even if caret remains inside')
state = state.update({ effects: tableFocus.of(true) }).state
assert.equal(displayCount(state), 0, 'focus-only return restores editing source')
state = state.update({ selection: EditorSelection.single(0, state.doc.length) }).state
assert.equal(displayCount(state), 0, 'cross-table selection reveals source for copy/edit')
state = state.update({ selection: { anchor: state.doc.length } }).state
assert.equal(displayCount(state), 1)
const insertion = table.rows[0][2].from
state = state.update({ changes: { from: insertion, to: insertion + 1, insert: '42' } }).state
assert.equal(tableModels(state)[0].rows[0][2].text, '42', 'table model follows live document edits')
assert.equal(displayCount(state), 1)

for (const tableSource of ['| 一列 |\n| --- |\n| 内容 |', '左 | 右\n--- | ---\n一 | 二', '| | b |\n| --- | --- |\n| | |']) {
  const s = make(tableSource + '\n\n末尾')
  assert.equal(tableModels(s).length, 1, 'single column, no outer pipes and empty cells parse')
  assert.equal(displayCount(s), 1)
}
const codeCell = make('| 代码 |\n| --- |\n| `x\\|y` |\n\n结束')
assert.equal(text(tableModels(codeCell)[0].rows[0][0].tokens), 'x|y', 'escaped pipe inside inline code is displayed without its table escape')
const crlf = make('| A | B |\r\n| --- | --- |\r\n| x | y |\r\n\r\n结束')
assert.equal(tableModels(crlf).length, 1)
const code = make('```md\n| a | b |\n| --- | --- |\n```\n\n末尾')
assert.equal(tableModels(code).length, 0, 'fenced examples never become tables')
const notTable = make('名称 | 内容\n不是分隔线\n\n末尾')
assert.equal(tableModels(notTable).length, 0)
const nested = make('> | a | b |\n> | --- | --- |\n> | x | y |\n\n末尾')
assert.equal(tableModels(nested).length, 0, 'unsupported nested tables retain source rather than losing prefixes')
const hostile = make('| 内容 |\n| --- |\n| <img src=x onerror=alert(1)> |\n\n结束')
const unsafeCell = tableModels(hostile)[0].rows[0][0]
assert.equal(text(unsafeCell.tokens), '<img src=x onerror=alert(1)>', 'raw HTML remains literal text in the widget token model')
assert.ok(!unsafeCell.tokens.some((token) => token.tag === 'img'), 'widget never creates arbitrary image or HTML tags')
console.log('table editor passed: models, column alignment, escapes, cell offsets, block decorations, focus, selection, updates and safe text')

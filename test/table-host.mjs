import assert from 'node:assert/strict'
import { parseBlocks } from '../lib/markdown.js'
import { renderWechatHtml } from '../lib/render.js'

let passed = 0
function test(name, run) {
  run()
  passed += 1
  console.log(`PASS ${name}`)
}
function table(source) {
  const blocks = parseBlocks(source)
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].type, 'table')
  return blocks[0]
}

test('column alignment is retained and rendered on headers and body cells', () => {
  const block = table('| left | center | right | default |\n| :--- | :---: | ---: | --- |\n| a | b | c | d |')
  assert.deepEqual(block.align, ['left', 'center', 'right', null])
  const html = renderWechatHtml([block])
  for (const [index, align] of block.align.entries()) {
    if (!align) continue
    assert.match(html, new RegExp(`<th scope="col" style="[^"]*text-align:${align};">${block.header[index]}</th>`))
    assert.match(html, new RegExp(`<td style="[^"]*text-align:${align};">${block.rows[0][index]}</td>`))
  }
})

test('escaped pipes stay in their cell including inline code and end-of-row pipes', () => {
  const block = table('| a\\|b | code |\n| --- | --- |\n| \\|left | `x\\|y` |\n| end\\| | right\\|')
  assert.deepEqual(block.header, ['a|b', 'code'])
  assert.deepEqual(block.rows, [['|left', '`x|y`'], ['end|', 'right|']])
  assert.match(renderWechatHtml([block]), /<code[^>]*>x\|y<\/code>/)
})

test('an even number of backslashes does not escape the separator', () => {
  const block = table(String.raw`a | b
--- | ---
left\\|right`)
  assert.deepEqual(block.rows, [['left\\\\', 'right']])
})

test('single-column tables support optional exterior pipes', () => {
  for (const source of ['| name |\n| --- |\n| value |', 'name\n| --- |\nvalue', '| name |\n---\nvalue']) {
    const block = table(source)
    assert.deepEqual(block.header, ['name'])
    assert.deepEqual(block.rows, [['value']])
    assert.deepEqual(block.align, [null])
  }
})

test('empty cells, absent cells and extra cells normalize to header width', () => {
  const block = table('| a | b | c |\n| --- | --- | --- |\n| | x | |\n||\n| only |\nplain\n| one | two | three | ignored |')
  assert.deepEqual(block.rows, [
    ['', 'x', ''], ['', '', ''], ['only', '', ''], ['plain', '', ''], ['one', 'two', 'three'],
  ])
  const html = renderWechatHtml([block])
  assert.equal((html.match(/<td /g) || []).length, 15)
  assert.ok(!html.includes('ignored'))
})

test('empty headers are preserved, including a one-column empty header', () => {
  assert.deepEqual(table('| | name | |\n| --- | --- | --- |').header, ['', 'name', ''])
  assert.deepEqual(table('||\n| --- |').header, [''])
})

test('a table can interrupt a paragraph without a blank line', () => {
  const blocks = parseBlocks('Introduction\ncontinued\n| name | count |\n| --- | ---: |\n| item | 2 |\n\nAfter')
  assert.deepEqual(blocks.map(({ type }) => type), ['paragraph', 'table', 'paragraph'])
  assert.equal(blocks[0].text, 'Introduction\ncontinued')
  assert.deepEqual(blocks[1].rows, [['item', '2']])
  assert.equal(blocks[2].text, 'After')
})

test('non-table pipes and malformed rules do not become tables', () => {
  for (const source of [
    'A | B\nordinary | prose',
    'A | B\n--- | nope',
    'A | B\n---',
    'A | B\n--- | --- | ---',
    'A | B\n-- | --',
    'A\\|B\n---',
    'Title\n---',
    '   \n| --- |',
  ]) {
    assert.ok(!parseBlocks(source).some(({ type }) => type === 'table'), source)
  }
})

test('new block starts end table rows and fenced pipes stay code', () => {
  const source = '| a | b |\n| --- | --- |\n| 1 | 2 |\n```md\n| code | pipe |\n| --- | --- |\n```\n# Heading\n\n~~~\n| one |\n| --- |\n~~~'
  const blocks = parseBlocks(source)
  assert.deepEqual(blocks.map(({ type }) => type), ['table', 'code', 'heading', 'code'])
  assert.equal(blocks[1].code, '| code | pipe |\n| --- | --- |')
  assert.deepEqual(blocks[0].rows, [['1', '2']])
})

test('table content is escaped and executable URLs are rejected', () => {
  const block = table('| <img src=x onerror=alert(1)> | & "quoted" |\n| --- | ---: |\n| [click](javascript:alert) | `<script>` |')
  const html = renderWechatHtml([block])
  assert.ok(!html.includes('<img src=x'))
  assert.ok(!html.includes('<script>'))
  assert.ok(!html.includes('href="javascript:'))
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'))
  assert.ok(html.includes('&amp; &quot;quoted&quot;'))
  assert.ok(html.includes('href="#"'))
  assert.ok(html.includes('&lt;script&gt;'))
})

test('legacy table blocks render without alignment and injected alignment is ignored', () => {
  const legacy = { type: 'table', header: ['head'], rows: [['value']] }
  assert.ok(renderWechatHtml([legacy]).includes('>value</td>'))
  const html = renderWechatHtml([{ ...legacy, align: ['right;" onmouseover="alert(1)'] }])
  assert.ok(!html.includes('onmouseover'))
})

test('CRLF table input is normalized', () => {
  assert.deepEqual(table('| a |\r\n| ---: |\r\n| b |').rows, [['b']])
})

console.log(`\n${passed} Host table regression checks passed`)

/**
 * UI 结构测试：用最小 React 桩渲染真实组件树，验证面板与菜单的接线，
 * 不依赖浏览器、不做 DOM 模拟。它证明「组件能渲染、文案与入口存在」，
 * 不证明视觉与交互在真实宿主里成立。运行：node test/panels.mjs
 */

import { createPanels, PANELS_CSS, slotPlacement } from '../src/panels.js'

const failures = []
function check(name, condition, detail = '') {
  if (condition) console.log(`  ok   ${name}`)
  else {
    failures.push(name)
    console.log(`  FAIL ${name} ${detail}`)
  }
}

const React = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat() }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useRef: (initial) => ({ current: initial }),
}

const api = {
  get: () => Promise.resolve({}),
  post: () => Promise.resolve({}),
}

/** 展开函数组件：桩 React 不做渲染，这里手动调用一次。 */
function expand(node, depth = 0) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return node
  if (typeof node.type !== 'function' || depth > 12) return node
  const props = { ...node.props }
  if (node.children?.length && props.children === undefined) props.children = node.children
  return expand(node.type(props), depth + 1)
}

/** 收集一棵元素树里的全部文本。 */
function textOf(node, out = []) {
  node = expand(node)
  if (node === null || node === undefined || node === false) return out
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
  if (Array.isArray(node)) { node.forEach((child) => textOf(child, out)); return out }
  if (typeof node === 'object') {
    if (node.props?.children) textOf(node.props.children, out)
    if (node.props?.title) out.push(String(node.props.title))
    textOf(node.children, out)
  }
  return out
}

function walk(node, out = []) {
  node = expand(node)
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((child) => walk(child, out)); return out }
  if (node.type) out.push(node)
  walk(node.children, out)
  if (node.props?.children) walk(node.props.children, out)
  return out
}

const draft = { id: 'draft-1', title: '草稿', body: '正文', tags: [] }
const library = { id: 'note-1', title: '入库笔记', body: '## 小节\n\n正文', tags: ['写作'], libraryNote: true }
const settings = {
  postsRoot: 'C:/posts',
  defaultPostsRoot: 'C:/default/posts',
  customized: true,
  image: { provider: 'openai', endpoint: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1024x1024', hasKey: true },
  accounts: { wechat: { appId: 'wx', author: '作者', apiBase: 'https://api.weixin.qq.com', hasSecret: true }, x: { apiBase: 'https://api.x.com', hasToken: false } },
}

const panels = createPanels(React, api)
const base = { onClose: () => {} }

console.log('面板存在')
for (const name of ['Sheet', 'TypesetPanel', 'ImagesPanel', 'PublishPanel', 'SettingsPanel']) {
  check(`${name} 是组件`, typeof panels[name] === 'function')
}

console.log('面板不设保存门槛')
for (const [name, Panel] of [['排版', panels.TypesetPanel], ['配图', panels.ImagesPanel], ['发布', panels.PublishPanel]]) {
  const tree = Panel({ note: draft, ...base })
  const text = textOf(tree).join('')
  check(`${name}面板渲染不报错`, Boolean(tree))
  check(`${name}面板不要求先保存到内容库`, !text.includes('保存到内容库'), text.slice(0, 80))
}

console.log('排版面板')
{
  const tree = panels.TypesetPanel({ note: library, ...base })
  const text = textOf(tree).join('')
  const nodes = walk(tree)
  check('标题是排版预览', text.includes('排版预览'))
  check('六个平台入口', ['公众号', '小红书', 'X', '头条号', '抖音', '博客'].every((label) => text.includes(label)), text.slice(0, 120))
  check('八套排版主题', ['墨', '雾', '纸', '玉', '靛蓝', '朱红', '紫罗兰', '琥珀'].every((label) => text.includes(label)), text.slice(0, 180))
  check('有复制按钮', text.includes('复制到平台'))
  check('渲染中占位', text.includes('正在生成…'))
  check('使用抽屉容器', nodes.some((node) => node.props?.className === 'lz-sheet'))
}

console.log('配图面板')
{
  const tree = panels.ImagesPanel({ note: library, onInsertImage: () => {}, ...base })
  const text = textOf(tree).join('')
  check('有封面区块', text.includes('封面'))
  check('有 AI 配图区块', text.includes('AI 配图'))
  check('有生成封面按钮', text.includes('生成封面'))
  check('有生成配图按钮', text.includes('生成配图'))
  check('有提示词输入框', walk(tree).some((node) => node.type === 'textarea'))
  check('说明生成后会写进正文', text.includes('直接写进正文'))
  check('显示插入位置', text.includes('插入位置'))
}

console.log('配图落点')
check('封面落文首', slotPlacement({ role: 'cover', anchorHeading: '' }) === 'top')
check('尾图落文末', slotPlacement({ role: 'tail', anchorHeading: '' }) === 'tail')
check('插图落小节', slotPlacement({ role: 'inline', anchorHeading: '小节一' }) === 'anchor')
check('未知图位仍可插入', slotPlacement(undefined) === 'anchor')

console.log('发布面板')
{
  const tree = panels.PublishPanel({ note: library, settings, ...base })
  const text = textOf(tree).join('')
  check('有平台清单', text.includes('公众号') && text.includes('头条号'))
  check('已配置账号有标记', text.includes('已配置'))
  check('未配置账号有标记', text.includes('未配置令牌'), text.slice(0, 200))
  check('有发布按钮', text.includes('开始发布'))
  check('有发布包按钮', text.includes('生成发布包'))
  check('每个平台可复制文案', text.split('复制文案').length - 1 >= 6)
}

console.log('设置面板')
{
  const tree = panels.SettingsPanel({ settings, onClose: () => {}, onSaved: () => {} })
  const text = textOf(tree).join('')
  check('有保存位置', text.includes('笔记保存位置'))
  check('显示默认目录', text.includes('C:/default/posts'))
  check('显示当前生效目录', text.includes('C:/posts') && text.includes('自定义'))
  check('有 AI 写作模型配置', text.includes('AI 写作模型') && text.includes('AI 写作模型') && text.includes('Magpie'))
  check('有个人文风档案', text.includes('个人文风档案') && text.includes('禁用词表'))
  check('有全文配图画风', text.includes('全文配图画风'))
  check('有 AI 生图配置', text.includes('AI 生图') && text.includes('接口地址'))
  check('有公众号配置', text.includes('AppID') && text.includes('AppSecret'))
  check('有 X 配置', text.includes('访问令牌'))
  check('密钥输入是密码框', walk(tree).filter((node) => node.type === 'input' && node.props?.type === 'password').length >= 3)
  check('文风档案是多行输入', walk(tree).filter((node) => node.type === 'textarea').length >= 3)
  check('有保存按钮', text.includes('保存'))
}

console.log('样式')
check('抽屉样式存在', PANELS_CSS.includes('.lz-sheet') && PANELS_CSS.includes('.lz-sheet-backdrop'))
check('平台行样式存在', PANELS_CSS.includes('.lz-platform-row'))
check('封面预览样式存在', PANELS_CSS.includes('.lz-cover-preview'))
check('不使用固定亮色背景', !/background:#fff(;|\})/.test(PANELS_CSS))
// 原生下拉弹层不继承透明背景：必须成对声明 option 的背景与文字色，
// 否则深色模式下弹层是白底白字（用户实际报告的缺陷）。
check('下拉弹层成对声明背景与文字色',
  /\.lz-input option[^{]*\{[^}]*background-color:var\(--background,Canvas\)[^}]*color:var\(--foreground,CanvasText\)/.test(PANELS_CSS),
  '缺少 .lz-input option 的成对配色')
check('下拉本体也带底色', /select\.lz-input\{[^}]*background-color:var\(--background,Canvas\)/.test(PANELS_CSS))

console.log('')
if (failures.length > 0) {
  console.log(`${failures.length} FAILURE(S): ${failures.join(', ')}`)
  process.exit(1)
}
console.log('panels structure passed (组件树与文案，非真实浏览器视觉)')

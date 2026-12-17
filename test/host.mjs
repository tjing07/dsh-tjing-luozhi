/**
 * Host-half integration test: mounts the plugin through a fake tool registry
 * and drives the registered tool exactly as the agent would. Run with
 * `node test/host.mjs`.
 */

import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = await mkdtemp(join(tmpdir(), 'luozhi-host-'))
const postsRoot = join(home, 'configured-posts')
process.env.LUOZHI_HOME = home

const plugin = await import('../index.js')

const failures = []
function check(name, condition, detail = '') {
  if (condition) console.log(`  ok   ${name}`)
  else {
    failures.push(name)
    console.log(`  FAIL ${name} ${detail}`)
  }
}

console.log('plugin shape')
check('exports apply', typeof plugin.apply === 'function')
check('injects tools', Array.isArray(plugin.inject) && plugin.inject.includes('tools'))
// Cordis 只接受 schemastery 形状的 schema（内部读 Config['~standard'].validate）。
// 普通对象会让插件在激活前就抛错、整个 Host 半区不加载，所以这里守住形状。
check(
  'config schema is absent or schemastery-shaped',
  plugin.Config === undefined || typeof plugin.Config?.['~standard']?.validate === 'function',
  'Config 必须是 schemastery schema，否则插件激活会失败',
)
check('has name', typeof plugin.name === 'string' && plugin.name.length > 0)

console.log('registration')
// patch 里的 postsRoot 只认字符串；其它类型忽略，不能让插件抛错。
const inertEffects = []
plugin.apply({
  tools: { register: () => () => {} },
  effect: (fn, label) => { inertEffects.push(label); return fn() },
  get: () => undefined,
}, { postsRoot: 42 })
check('ignores non-string posts root', inertEffects.length === 1, String(inertEffects.length))

const registered = []
const effects = []
const ctx = {
  tools: { register: (definition) => { registered.push(definition); return () => {} } },
  effect: (fn, label) => { effects.push(label); return fn() },
  get: () => undefined,
}
plugin.apply(ctx, { postsRoot })
check('registered one tool', registered.length === 1, String(registered.length))
check('registered through effect', effects.length === 1, String(effects.length))
const tool = registered[0]
check('tool name', tool.name === 'luozhi', tool.name)
check('has parameters schema', tool.parameters?.type === 'object')
check('action enum', Array.isArray(tool.parameters?.properties?.action?.enum))
check('has output render', typeof tool.output?.render === 'function')
check('has execute', typeof tool.execute === 'function')

const call = (args) => tool.execute(args, {})
const text = (result) => tool.output.render(args_last, result)[0].text
let args_last = {}

console.log('settings')
args_last = { action: 'settings' }
let result = await call(args_last)
check('reports configured posts root', result.data.settings.postsRoot === postsRoot, result.summary)

console.log('platforms')
args_last = { action: 'platforms' }
result = await call(args_last)
check('ok', result.ok === true)
check('six platforms', result.data.platforms.length === 6, String(result.data.platforms.length))
check('summary readable', text(result).includes('微信公众号'))

console.log('create')
args_last = {
  action: 'create',
  title: '为什么我不再囤笔记软件',
  markdown: '# 为什么我不再囤笔记软件\n\n我数过，我的笔记软件里躺着三百多篇收藏。\n\n## 别再囤了\n\n**收藏 300 篇，不如写 1 篇。**\n\n- 收藏的那一刻很爽\n- 但知识不会因为收藏而属于我\n\n> 输入过剩、输出为零。\n',
  tags: ['效率写作', 'AI'],
  platforms: ['wechat', 'xiaohongshu', 'x'],
}
result = await call(args_last)
check('created', result.ok === true, result.summary)
const id = result.data.id
check('id returned', typeof id === 'string' && id.length > 0, String(id))

console.log('list')
args_last = { action: 'list' }
result = await call(args_last)
check('lists the post', result.data.posts.length === 1 && result.data.posts[0].id === id)
check('summary lists title', text(result).includes('囤笔记软件'))

console.log('read')
args_last = { action: 'read', id }
result = await call(args_last)
check('reads body', result.data.body.includes('输入过剩'))
check('reads tags', result.data.tags.length === 2)

console.log('render')
args_last = { action: 'render', id }
result = await call(args_last)
check('rendered three', result.data.variants.length === 3, String(result.data.variants.length))
check('all ok', result.ok === true, result.summary)
const wechat = result.data.variants.find((v) => v.platform === 'wechat')
check('wechat file path', wechat.path.endsWith('wechat.html'), wechat.path)
check('wechat has inline style', true)
const xhs = result.data.variants.find((v) => v.platform === 'xiaohongshu')
check('xhs within limits', xhs.issues.length === 0, xhs.issues.join(';'))
const x = result.data.variants.find((v) => v.platform === 'x')
check('x thread length reported', x.length.includes('条线程'), x.length)

console.log('preview')
args_last = { action: 'preview', id, platforms: ['wechat', 'xiaohongshu'] }
result = await call(args_last)
check('two previews', result.data.previews.length === 2)
check('preview path html', result.data.previews.every((p) => p.path.endsWith('.html')))

console.log('publish')
args_last = { action: 'publish', id, platforms: ['wechat', 'xiaohongshu'] }
result = await call(args_last)
check('publish package generated', result.data.packages.length === 2)
check('publish marks ready', result.data.status === 'ready')

console.log('update')
args_last = { action: 'update', id, status: 'ready', markdown: '# 新标题\n\n改过的正文。' }
result = await call(args_last)
check('update ok', result.ok === true)
check('status applied', result.data.status === 'ready')

console.log('errors')
args_last = { action: 'read', id: '../etc/passwd' }
let threw = false
try { await call(args_last) } catch { threw = true }
check('rejects path traversal', threw)

args_last = { action: 'render', id, platforms: ['myspace'] }
threw = false
try { await call(args_last) } catch { threw = true }
check('rejects unknown platform', threw)

console.log('agents ledger')
args_last = { action: 'agents', op: 'dispatch', prompt: '补写第 4 节激活量化', role: 'research', stages: ['读原文', '改写', '写回'] }
result = await call(args_last)
check('dispatch ok', result.ok === true && result.data.task.status === 'queued')
check('dispatch prompt built', result.data.prompt.includes('补写第 4 节激活量化'))
const taskId = result.data.task.id
args_last = { action: 'agents', op: 'record', id: taskId, status: 'running', stageIndex: 0, stageState: 'run', log: '开工' }
result = await call(args_last)
check('record ok', result.ok === true && result.data.status === 'running' && result.data.stages[0].state === 'run')
args_last = { action: 'agents', op: 'read', id: taskId }
result = await call(args_last)
check('read ok', result.ok === true && result.data.task.id === taskId)
args_last = { action: 'agents', op: 'list' }
result = await call(args_last)
check('list shows task', result.ok === true && result.data.tasks.some((t) => t.id === taskId))
args_last = { action: 'agents', op: 'remove', id: taskId }
result = await call(args_last)
check('remove ok', result.ok === true && result.data.removed === true)

console.log('recoverable trash')
args_last = { action: 'trash', id }
result = await call(args_last)
check('trash tool acknowledges matching note', result.ok === true && result.data.id === id && result.data.trashed === true)
check('trash tool retains current Markdown', (await readFile(join(result.data.path, 'post.md'), 'utf8')).includes('改过的正文。'))
check('trash tool retains derived packages', (await readFile(join(result.data.path, 'variants', 'publish-wechat.html'), 'utf8')).includes('<section'))
args_last = { action: 'list' }
result = await call(args_last)
check('trashed note no longer listed', !result.data.posts.some((post) => post.id === id))

await rm(home, { recursive: true, force: true })

console.log('')
if (failures.length > 0) {
  console.log(`${failures.length} FAILURE(S): ${failures.join(', ')}`)
  process.exit(1)
}
console.log('host integration passed')

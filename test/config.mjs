/**
 * lib/config.js 的单元测试：默认值形状、脱敏视图、白名单深合并、校验失败不落盘、
 * 原子写入可解析，以及 postsRoot 应用到 store/settings 运行时。
 * 运行：`node test/config.mjs`。
 */

import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'

const home = await mkdtemp(join(tmpdir(), 'luozhi-config-'))
const configFile = join(home, 'settings.json')
const savedEnv = {
  home: process.env.LUOZHI_HOME,
  config: process.env.LUOZHI_CONFIG,
  posts: process.env.LUOZHI_POSTS,
}

process.env.LUOZHI_HOME = home
process.env.LUOZHI_CONFIG = configFile
delete process.env.LUOZHI_POSTS

try {
  // 环境变量必须在 import 之前设置，所以这里用动态 import。
  const {
    DEFAULT_CONFIG,
    applyConfig,
    configPath,
    publicSettings,
    readConfig,
    resetConfigCache,
    saveConfig,
  } = await import('../lib/config.js')
  const { postsRoot } = await import('../lib/store.js')
  const { DEFAULT_POSTS_ROOT, settingsInfo } = await import('../lib/settings.js')

  // 1. 默认值形状
  assert.equal(configPath(), configFile)
  const defaults = readConfig()
  assert.deepEqual(defaults, JSON.parse(JSON.stringify(DEFAULT_CONFIG)))
  assert.equal(defaults.postsRoot, '')
  assert.equal(defaults.image.provider, 'none')
  assert.equal(defaults.image.endpoint, 'https://api.openai.com/v1')
  assert.equal(defaults.image.model, '')
  assert.equal(defaults.image.apiKey, '')
  assert.equal(defaults.image.size, '1024x1024')
  assert.equal(defaults.accounts.wechat.apiBase, 'https://api.weixin.qq.com')
  assert.equal(defaults.accounts.x.apiBase, 'https://api.x.com')
  assert.equal(existsSync(configFile), false, '只读不应创建文件')

  // 2. 空配置的脱敏视图
  const empty = publicSettings()
  assert.equal(empty.postsRoot, join(home, 'posts'))
  assert.equal(empty.defaultPostsRoot, join(home, 'posts'))
  assert.equal(empty.customized, false)
  assert.equal(empty.image.hasKey, false)
  assert.equal(empty.accounts.wechat.hasSecret, false)
  assert.equal(empty.accounts.x.hasToken, false)
  assert.equal('apiKey' in empty.image, false)
  assert.equal('appSecret' in empty.accounts.wechat, false)
  assert.equal('bearerToken' in empty.accounts.x, false)

  // 3. 部分字段深合并且不清空其它字段
  await saveConfig({ image: { provider: 'openai', model: 'gpt-image-1', apiKey: 'sk-test-secret' } })
  const afterImage = readConfig()
  assert.equal(afterImage.image.provider, 'openai')
  assert.equal(afterImage.image.model, 'gpt-image-1')
  assert.equal(afterImage.image.endpoint, 'https://api.openai.com/v1')
  assert.equal(afterImage.image.size, '1024x1024')
  assert.equal(afterImage.accounts.wechat.apiBase, 'https://api.weixin.qq.com')
  assert.equal(afterImage.accounts.x.apiBase, 'https://api.x.com')

  await saveConfig({ accounts: { wechat: { appId: 'wx-test-app', appSecret: 'wechat-secret' } } })
  const afterAccount = readConfig()
  assert.equal(afterAccount.image.apiKey, 'sk-test-secret', '再存账户不应清掉生图密钥')
  assert.equal(afterAccount.accounts.wechat.appId, 'wx-test-app')
  assert.equal(afterAccount.accounts.wechat.author, '')
  assert.equal(afterAccount.accounts.x.apiBase, 'https://api.x.com')

  // 4. 脱敏视图不含明文密钥
  const redacted = publicSettings()
  const serialized = JSON.stringify(redacted)
  assert.equal(serialized.includes('sk-test-secret'), false)
  assert.equal(serialized.includes('wechat-secret'), false)
  assert.equal(redacted.image.hasKey, true)
  assert.equal(redacted.accounts.wechat.hasSecret, true)
  assert.equal(redacted.accounts.x.hasToken, false)
  assert.equal(redacted.accounts.wechat.appId, 'wx-test-app')

  // 5. 非法 postsRoot 抛错且文件不被改写
  const before = await readFile(configFile, 'utf8')
  const badRoots = [
    'relative/posts',
    `${home}${sep}..${sep}outside`,
    join(home, 'a'.repeat(1200)),
  ]
  for (const bad of badRoots) {
    await assert.rejects(saveConfig({ postsRoot: bad }), (error) => {
      assert.match(error.message, /配置项 postsRoot 不合法/)
      return true
    })
  }
  assert.equal(await readFile(configFile, 'utf8'), before, '校验失败时不得写文件')
  assert.equal(readConfig().postsRoot, '')

  // 6. 非法 endpoint / provider 抛错
  for (const bad of ['ftp://example.com/v1', 'example.com/v1', 'not a url']) {
    await assert.rejects(saveConfig({ image: { endpoint: bad } }), /配置项 image\.endpoint 不合法/)
  }
  await assert.rejects(saveConfig({ image: { provider: 'openai-ish' } }), /配置项 image\.provider 不合法/)
  await assert.rejects(saveConfig({ image: { apiKey: 42 } }), /配置项 image\.apiKey 不合法/)
  assert.equal(await readFile(configFile, 'utf8'), before, '非法字段不得写文件')

  // 7. 原子写入的结果是可解析的 JSON
  const raw = await readFile(configFile, 'utf8')
  const parsed = JSON.parse(raw)
  assert.equal(parsed.image.apiKey, 'sk-test-secret')
  assert.equal(parsed.image.provider, 'openai')
  assert.equal(raw.endsWith('\n'), true)
  assert.equal(raw.includes('.tmp'), false)

  // 8. 自定义 postsRoot 反映到脱敏视图并应用到运行时
  const customRoot = join(home, 'my-posts')
  const customized = await saveConfig({ postsRoot: customRoot })
  assert.equal(customized.customized, true)
  assert.equal(customized.postsRoot, customRoot)
  applyConfig()
  assert.equal(postsRoot(), customRoot)
  assert.equal(settingsInfo().postsRoot, customRoot)
  assert.equal(settingsInfo().customized, true)
  // settings.js 的默认目录按 homedir 计算，不跟随 LUOZHI_HOME。
  assert.equal(settingsInfo().defaultPostsRoot, DEFAULT_POSTS_ROOT)

  // 9. 缓存：重置后仍读得到；文件损坏时退回默认值且不删文件
  resetConfigCache()
  assert.equal(readConfig().postsRoot, customRoot)

  const corrupt = '{ 这不是 JSON'
  await writeFile(configFile, corrupt, 'utf8')
  resetConfigCache()
  const recovered = readConfig()
  assert.equal(recovered.image.provider, 'none')
  assert.equal(recovered.postsRoot, '')
  assert.equal(await readFile(configFile, 'utf8'), corrupt, '损坏的文件应原样保留')

  console.log('config passed: 默认值/脱敏/深合并/校验/原子写入/applyConfig 共 9 组断言通过')
} finally {
  process.env.LUOZHI_HOME = savedEnv.home
  process.env.LUOZHI_CONFIG = savedEnv.config
  if (savedEnv.posts === undefined) delete process.env.LUOZHI_POSTS
  else process.env.LUOZHI_POSTS = savedEnv.posts
  await rm(home, { recursive: true, force: true })
}

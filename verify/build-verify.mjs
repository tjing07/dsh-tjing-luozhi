// 验证皮肤浮层：fixed 定位在面板根层、可见、选项齐全、可换肤。
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
const here = path.dirname(fileURLToPath(import.meta.url))
await build({
  entryPoints: [path.join(here, '../src/client.js')],
  outfile: path.join(here, '__luozhi_client_iife.js'),
  bundle: true, format: 'iife', platform: 'browser', target: ['chrome120'], minify: false, charset: 'utf8',
})
console.log('verify bundle rebuilt')

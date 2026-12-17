import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
await build({
  entryPoints: [path.join(here, '../src/client.js')],
  outfile: path.join(here, '__luozhi_client_iife.js'),
  bundle: true, format: 'iife', platform: 'browser', target: ['chrome120'], minify: false, charset: 'utf8',
})
await build({
  entryPoints: [path.join(here, 'react-dom-entry.js')],
  outfile: path.join(here, 'vendor/react-dom-client.js'), bundle: true,
  format: 'esm', platform: 'browser', target: ['chrome120'], minify: false,
})
console.log('verify bundles rebuilt')

import { build } from 'esbuild'
await build({
  entryPoints: ['src/client.js'], outfile: 'client.js', bundle: true,
  format: 'iife', platform: 'browser', target: ['chrome120'], minify: true,
  legalComments: 'eof', charset: 'utf8',
})

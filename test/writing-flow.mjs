import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
// Integration boundaries are checked in source, not by emulating React or a DOM.
// Actual parser/document/selection behavior is covered in live-editor.mjs.
// v2: 编辑器边界从 client.js 迁到 modules/write.js；client.js 是五模块入口。
const write = await readFile(new URL('../src/modules/write.js', import.meta.url), 'utf8')
const client = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')

console.log('write module boundaries (src/modules/write.js)')
assert.ok(write.includes('createMarkdownEditor(bodyRef.current'), 'writing page mounts the real live editor')
assert.ok(write.includes("className: 'lz-write-body'"), 'one live writing surface')
assert.ok(!write.includes('showPreview') && !write.includes('setShowPreview'), 'no manual preview state')
assert.ok(!write.includes("h('textarea'"), 'plain textarea replaced')
assert.ok(write.includes('key: editorKey'), 'switching notes creates a fresh document and undo history')
assert.ok(write.includes('setEditorKey((current) => current + 1)'), 'switching notes bumps the editor key; an autosave id change must not remount the editor')
assert.ok(write.includes('view.destroy()'), 'unmount disposes editor and listeners')
assert.ok(write.includes('syncMarkdown(view, currentPost.current.body)'), 'controlled synchronization uses minimal changes and composition protection')
assert.ok(write.includes('if (!syncing.current)'), 'external prop synchronization does not loop draft writes')
assert.ok(write.includes('changeRef.current({ ...currentPost.current, body })'), 'editor update uses latest title and metadata')
assert.ok(write.includes('nativeEvent?.isComposing') && write.includes('keyCode !== 229'), 'title Enter does not steal IME confirmation')
assert.ok(write.includes('luozhi:draft:'), 'raw Markdown persists through existing local drafts')
assert.ok(write.includes('sequence === openSequence.current'), 'late note responses remain guarded')
assert.ok(write.includes('SAVE_DEBOUNCE_MS'), 'debounced autosave constant is named, not a magic number')
assert.ok(write.includes('readLastActive('), 'last-active note is restored on return')

console.log('client boundaries (src/client.js)')
assert.ok(client.includes('createWriteModule'), 'client wires the write module')
assert.ok(client.includes('createStudioModule') && client.includes('createGalleryModule'), 'client wires the combined studio (slides + briefing) and gallery modules')
assert.ok(client.includes('createResearchModule') && client.includes('createAgentsModule'), 'client wires research and agents modules')
assert.ok(client.includes('createAppShell'), 'client mounts the app shell')
assert.ok(client.includes("id: 'luozhi'"), 'panel key stays luozhi')
console.log('writing integration source checks passed (not running-UI evidence)')

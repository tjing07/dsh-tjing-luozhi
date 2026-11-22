import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
// Integration boundaries are checked in source, not by emulating React or a DOM.
// Actual parser/document/selection behavior is covered in live-editor.mjs.
const source = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')
assert.ok(source.includes('createMarkdownEditor(bodyRef.current'), 'writing page mounts the real live editor')
assert.ok(source.includes("'data-mode': 'live-preview'"), 'one live writing surface')
assert.ok(!source.includes('showPreview') && !source.includes('setShowPreview'), 'no manual preview state')
assert.ok(!source.includes("h('textarea'"), 'plain textarea replaced')
assert.ok(source.includes('key: editorKey'), 'switching notes creates a fresh document and undo history')
assert.ok(source.includes('setEditorKey((current) => current + 1)'), 'switching notes bumps the editor key; an autosave id change must not remount the editor')
assert.ok(source.includes('view.destroy()'), 'unmount disposes editor and listeners')
assert.ok(source.includes('syncMarkdown(view, currentPost.current.body)'), 'controlled synchronization uses minimal changes and composition protection')
assert.ok(source.includes('if (!syncing.current)'), 'external prop synchronization does not loop draft writes')
assert.ok(source.includes('changeRef.current({ ...currentPost.current, body })'), 'editor update uses latest title and metadata')
assert.ok(source.includes('!e.nativeEvent?.isComposing') && source.includes('e.keyCode !== 229'), 'title Enter does not steal IME confirmation')
assert.ok(source.includes("useState(false)"), 'list remains initially collapsed')
assert.ok(source.includes('setItem(`luozhi:draft:${next.id}`, JSON.stringify(next))'), 'raw Markdown persists through existing local drafts')
assert.ok(source.includes('sequence === openSequence.current'), 'late note responses remain guarded')
console.log('writing integration source checks passed (not running-UI evidence)')

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { backupDraft, clearLastActive, isBlankDraft, readLastActive, rememberActiveNote, removeDraft, isLibraryNote, noteRequest } from '../src/notes.js'

// Pure storage/API operations, no React/DOM emulation and no real user data.
const entries = new Map()
const storage = {
  setItem(key, value) { entries.set(key, value) },
  getItem(key) { return entries.get(key) ?? null },
  removeItem(key) { entries.delete(key) },
}
const note = { id: 'draft-123-test', title: '测试笔记', body: '| a | b |\n| --- | --- |\n| 中文 | **内容** |' }
const key = `luozhi:draft:${note.id}`
storage.setItem(key, JSON.stringify(note))
const trashKey = backupDraft(storage, note, '2026-11-13T00:00:00.000Z')
assert.equal(storage.getItem(key), JSON.stringify(note), 'backup by itself never removes active draft')
removeDraft(storage, note.id)
assert.equal(storage.getItem(key), null)
const archived = JSON.parse(storage.getItem(trashKey))
assert.equal(archived.body, note.body, 'raw Markdown and unsynced edits are recoverable')
assert.equal(archived.deletedAt, '2026-11-13T00:00:00.000Z')
const broken = { setItem() { throw new Error('quota exceeded') }, removeItem() { throw new Error('must not remove before backup') } }
assert.throws(() => backupDraft(broken, note), /quota exceeded/, 'failed backup stops the operation')
assert.throws(() => backupDraft(null, note), /未执行删除/)
const protectedStorage = { ...storage, removeItem() { throw new Error('storage locked') } }
storage.setItem(key, JSON.stringify(note))
backupDraft(protectedStorage, note)
assert.throws(() => removeDraft(protectedStorage, note.id), /storage locked/)
assert.ok(storage.getItem(key) && storage.getItem(trashKey), 'failed removal leaves original and backup')
assert.equal(isLibraryNote(note, []), false)
assert.equal(isLibraryNote(note, [{ id: note.id }]), true, 'disk-library ids can also begin draft-')
assert.equal(isLibraryNote({ id: '20261113-note' }, []), true, 'legacy disk drafts are not mistaken for browser-only notes')
assert.equal(isLibraryNote({ id: '20261113-note', libraryNote: false }, []), false)

// 「上次打开」只记 id：空白新笔记不占位置，失效的记忆能清掉。
assert.equal(readLastActive(storage), '', 'nothing remembered yet')
assert.equal(rememberActiveNote(storage, note), true, 'a real note is remembered')
assert.equal(readLastActive(storage), note.id)
assert.equal(rememberActiveNote(storage, { id: 'draft-blank', title: '', body: '   ' }), false, 'a blank draft is not worth remembering')
assert.equal(readLastActive(storage), note.id, 'a blank draft never overwrites the remembered note')
assert.equal(isBlankDraft(note), false)
assert.equal(isBlankDraft({ id: 'note-x', title: '', body: '' }), false, 'only drafts can be blank')
assert.equal(rememberActiveNote(storage, null), false)
assert.equal(rememberActiveNote(broken, note), false, 'a broken storage never throws while remembering')
clearLastActive(storage)
assert.equal(readLastActive(storage), '', 'a stale note id can be forgotten')
clearLastActive(null)
assert.equal(readLastActive(broken), '', 'reading a broken storage degrades to empty')

await assert.rejects(noteRequest('/api/luozhi/posts', {}, async () => new Response('', { status: 404 })), /服务端没有加载（接口 404）/)
await assert.rejects(noteRequest('/api/luozhi/trash', {}, async () => new Response('', { status: 404 })), /未移除本机草稿/)
await assert.rejects(noteRequest('/api/luozhi/posts', {}, async () => new Response('not JSON')), /返回内容异常/)
await assert.rejects(noteRequest('/api/luozhi/post?id=missing', {}, async () => Response.json({ error: '笔记不存在' }, { status: 404 })), /笔记不存在/)
await assert.rejects(noteRequest('/api/luozhi/posts', {}, async () => new Response('unauthorized', { status: 401 })), /连接已过期/)
await assert.rejects(noteRequest('/api/luozhi/trash', {}, async () => new Response('forbidden', { status: 403 })), /未移除本机草稿/)
let sent
const result = await noteRequest('/api/luozhi/trash', { method: 'POST', headers: { 'content-type': 'application/json', 'x-luozhi-request': '1' }, body: JSON.stringify({ id: 'note' }) }, async (_, options) => {
  sent = options
  return Response.json({ ok: true, id: 'note', trashed: true })
})
assert.equal(sent.credentials, 'same-origin')
assert.equal(sent.headers['x-luozhi-request'], '1')
assert.equal(sent.headers['content-type'], 'application/json')
assert.equal(sent.headers.accept, 'application/json')
assert.equal(result.trashed, true)

const writeSource = await readFile(new URL('../src/modules/write.js', import.meta.url), 'utf8')
assert.ok(!writeSource.includes('lz-path'), 'the small duplicate toolbar title is removed')
assert.ok(writeSource.includes("'aria-label': '标题'"), 'the actual note title remains editable')
assert.ok(writeSource.includes("'aria-label': '正文'"), 'the body has a stable label')
assert.ok(writeSource.includes('删除笔记'), 'delete is reachable from the editor toolbar')
assert.ok(writeSource.includes('dialog.showModal()') || writeSource.includes('dialog?.showModal?.()'), 'deletion confirmation uses a modal dialog')
assert.ok(writeSource.includes('autoFocus: true, onClick: onCancel'), 'deletion defaults focus to cancel')
const operation = writeSource.slice(writeSource.indexOf('const confirmDelete ='), writeSource.indexOf('// 检查器'))
assert.ok(operation.length > 200, 'confirmDelete body extracted for ordering checks')
assert.ok(operation.indexOf('backupDraft(') >= 0 && operation.indexOf('removeDraft(') >= 0, 'delete both backs up and removes the draft')
assert.ok(operation.indexOf('backupDraft(') < operation.indexOf('api.post(\'/trash\''), 'browser backup happens before the server move')
assert.ok(operation.indexOf('result.ok !== true') && operation.indexOf('result.trashed !== true'), 'only an explicit matching acknowledgement permits draft removal')
assert.ok(operation.includes('deleteInFlight.current'), 'double activation is guarded')
assert.ok(writeSource.includes('!removedIds.current.has(post.id)'), 'late list responses cannot resurrect a deleted disk note')
assert.ok(writeSource.includes('if (readLastActive(s) === note.id) clearLastActive(s)'), 'deleting the last-active note forgets it')
console.log('notes passed: recoverable draft removal, storage failures, API diagnostics, authenticated fetch options and UI integration boundaries')

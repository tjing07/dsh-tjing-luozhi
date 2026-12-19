// A draft belongs to a presentation project, never to a Markdown file. Each
// open editor owns a single serial queue. A slow response can advance only its
// own revision, never replace newer keystrokes or a different open project.
export const freshDeck = () => ({
  name:'', step:'brief', id:'', prompt:'', material:'', audience:'', purpose:'主题分享',
  duration:0, density:'regular', pages:6, design:'orbit', mode:'ai', slides:[],
  active:0, warning:'', origin:'', result:null,
})

export function draftTitle(data) {
  return (data.name?.trim() || data.slides[0]?.title?.trim() || data.prompt?.trim() || data.material?.trim() || '').split('\n')[0].slice(0,80)
}

export function draftFields(data) {
  const {result, ...draft} = data
  // Clearing a previously saved brief must not resurrect the old text after
  // refresh, or make the editor impossible to leave. Keep an untitled draft.
  if (!draft.slides.length && !draftTitle(data)) draft.name='未命名演示'
  return draft
}

// A temporary crash buffer for this tab only. It is removed once the Host has
// acknowledged the matching revision. Never read back untrusted draft markup
// from browser storage: replay it through the normal validated Host operation.
const prefix = 'luozhi:ppt:pending:'
export function pendingDecks(storage) {
  const found = []
  try {
    for (let i=0; i<storage.length; i++) {
      const key = storage.key(i)
      if (!key?.startsWith(prefix)) continue
      try {
        const payload = JSON.parse(storage.getItem(key))
        if (payload?.draft && key===prefix+payload.projectId) found.push(payload)
      } catch { /* Don't let an unreadable record block the library. */ }
    }
  } catch { /* Browser storage can be disabled. */ }
  return found
}

export function forgetPending(storage, payload) {
  try {
    const key = prefix + payload.projectId
    if (storage?.getItem(key) === JSON.stringify(payload)) storage.removeItem(key)
  } catch { /* The durable project is already saved. */ }
}

export function createDeckSession(api, storage, saved = {}, delay = 450) {
  let queued, sending, timer, notify = () => {}
  const session = {
    projectId:saved.projectId, revision:saved.revision || 0,
    data:{...freshDeck(),...saved.draft},
    state:saved.revision?'synced':'idle', error:null,
    listen(fn) { notify=fn; return ()=>{ if (notify===fn) notify=()=>{} } },
    edit, flush,
  }
  function signal(state, error=null) {
    session.state=state
    session.error=error
    notify(session)
  }
  function buffer() {
    if (!queued || !session.projectId) return
    try { storage?.setItem(prefix+session.projectId, JSON.stringify(payload())) } catch { /* Host save still runs. */ }
  }
  function payload() {
    return {projectId:session.projectId, revision:session.revision, draft:queued}
  }
  function edit(patch, {persist=true, immediate=false}={}) {
    session.data={...session.data,...patch}
    const d=session.data
    if (!persist || (!d.slides.length && !draftTitle(d) && !session.revision && !sending)) {
      if (persist && queued) {
        forgetPending(storage,payload()); queued=null; clearTimeout(timer); signal('idle')
      } else notify(session)
      return
    }
    if (!session.projectId) session.projectId=globalThis.crypto?.randomUUID?.()
    queued=draftFields(d)
    buffer()
    clearTimeout(timer)
    // Keep editing locally after a conflict; never overwrite the other window.
    if (session.state==='conflict') {notify(session);return}
    signal('pending')
    if (immediate) void flush()
    else timer=setTimeout(flush,delay)
  }
  async function drain() {
    while (queued) {
      const request=payload()
      try {
        const {project}=await api.post('/deck/project',request)
        if (!project?.projectId || (session.projectId && project.projectId!==session.projectId) || !Number.isInteger(project.revision)) throw new Error('演示项目保存未确认')
        session.projectId=project.projectId
        session.revision=project.revision
        if (queued===request.draft) {
          queued=null
          forgetPending(storage,request)
          signal('synced')
        } else buffer()
      } catch (e) {
        signal([404,409].includes(e.status)?'conflict':'failed',e)
        return false
      }
    }
    return true
  }
  function flush() {
    clearTimeout(timer)
    if (session.state==='conflict') return Promise.resolve(false)
    if (!queued) return Promise.resolve(true)
    if (!sending) sending=drain().finally(()=>{sending=null})
    return sending
  }
  // Rebase an unsaved version into a new project without touching the other writer.
  session.fork = async () => {
    const old=queued && payload()
    if (!old || sending) return false
    session.projectId=globalThis.crypto?.randomUUID?.();session.revision=0
    signal('pending');buffer()
    const ok=await flush()
    if(ok) forgetPending(storage,old)
    return ok
  }
  return session
}

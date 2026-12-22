// A draft belongs to a project, never to a Markdown file. Each open editor owns
// a single serial queue. A slow response can advance only its own revision,
// never replace newer keystrokes or a different open project.
//
// The queue is shared by presentations and briefings; the differences (route,
// crash-buffer prefix, how a draft is titled) come from the session config.
export const PREFIX = 'luozhi:ppt:pending:'

export const freshDeck = () => ({
  name:'', step:'brief', id:'', prompt:'', material:'', audience:'', purpose:'主题分享',
  duration:0, density:'regular', pages:6, design:'orbit', mode:'ai', slides:[],
  active:0, warning:'', origin:'', result:null,
})

export function draftTitle(data) {
  return (data.name?.trim() || data.slides[0]?.title?.trim() || data.prompt?.trim() || data.material?.trim() || '').split('\n')[0].slice(0,80)
}

// A saved project that already has content resumes in the editor even if its
// last stored step was "brief". Otherwise "Continue editing" on a recent card
// opens the same brief screen and looks like the click did nothing.
export function resumeDraft(draft, hasContent = (d) => d?.slides?.length > 0, step = 'outline') {
  return draft?.step === 'brief' && hasContent(draft) ? { ...draft, step } : draft
}

export function draftFields(data) {
  const {result, ...draft} = data
  // Clearing a previously saved brief must not resurrect the old text after
  // refresh, or make the editor impossible to leave. Keep an untitled draft.
  if (!draft.slides.length && !draftTitle(data)) draft.name='未命名演示'
  return draft
}

export const DECK_SESSION = {
  delay: 450, path: '/deck/project', prefix: PREFIX,
  fresh: freshDeck, title: draftTitle, fields: draftFields, content: (data) => data.slides.length > 0,
}

// A temporary crash buffer for this tab only. It is removed once the Host has
// acknowledged the matching revision. Never read back untrusted draft markup
// from browser storage: replay it through the normal validated Host operation.
export function pendingDecks(storage, prefix = PREFIX) {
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

export function forgetPending(storage, payload, prefix = PREFIX) {
  try {
    const key = prefix + payload.projectId
    if (storage?.getItem(key) === JSON.stringify(payload)) storage.removeItem(key)
  } catch { /* The durable project is already saved. */ }
}

export function createSession(api, storage, saved = {}, config = {}) {
  const { delay, path, prefix, fresh, title, fields, content } = { ...DECK_SESSION, ...config }
  let queued, sending, timer, notify = () => {}
  const session = {
    projectId:saved.projectId, revision:saved.revision || 0,
    data:{...fresh(),...saved.draft},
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
    if (!persist || (!content(d) && !title(d) && !session.revision && !sending)) {
      if (persist && queued) {
        forgetPending(storage,payload(),prefix); queued=null; clearTimeout(timer); signal('idle')
      } else notify(session)
      return
    }
    if (!session.projectId) session.projectId=globalThis.crypto?.randomUUID?.()
    queued=fields(d)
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
        const {project}=await api.post(path,request)
        if (!project?.projectId || (session.projectId && project.projectId!==session.projectId) || !Number.isInteger(project.revision)) throw new Error('项目保存未确认')
        session.projectId=project.projectId
        session.revision=project.revision
        if (queued===request.draft) {
          queued=null
          forgetPending(storage,request,prefix)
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
    if(ok) forgetPending(storage,old,prefix)
    return ok
  }
  return session
}

export const createDeckSession = (api, storage, saved = {}, delay) =>
  createSession(api, storage, saved, delay ? { delay } : {})

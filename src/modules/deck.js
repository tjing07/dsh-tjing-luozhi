import { DESIGNS, LAYOUTS, LIMITS, checkedSlides, slideScene, vectorElements } from '../../lib/slide-design.js'
import { DECK_CSS } from './deck-css.js'
import { deckDictionary, SAMPLE } from './deck-copy.js'
import { createDeckSession, pendingDecks, forgetPending, resumeDraft } from './deck-session.js'
import { createStage, navigationTarget } from './deck-stage.js'
import { createLibrary } from './deck-library.js'
import { createRevision } from './deck-revision.js'
import { reportFromSlides } from '../../lib/report.js'
export { deckDictionary }

const presetTitles = { orbit:'未来的计算', landscape:'山海之间', imprint:'城市的另一面', prism:'增长新路径' }
const tabStorage = () => { try { return window.sessionStorage } catch { return null } }
const blankItem = () => ({label:'',detail:''})
const pad = n => String(n).padStart(2,'0')

// A layout switch that needs fewer fields must preserve the author's text.
export function compatibleLayouts(slide) {
  if (['cover','closing'].includes(slide.kind)) return [slide.kind]
  return Object.keys(LAYOUTS).filter(k => k !== 'cover' && k !== 'closing')
}
export function withLayout(slide, kind) {
  if (!compatibleLayouts(slide).includes(kind)) return slide
  const max = kind === 'statement' ? 0 : kind === 'compare' ? 2 : 3
  const items = slide.items.slice(0,max)
  const rest = slide.items.slice(max).map(it=>[it.label,it.detail].filter(Boolean).join('：')).filter(Boolean)
  const min = kind === 'metric' ? 1 : ['process','compare','columns'].includes(kind) ? 2 : 0
  while (items.length < min) items.push(blankItem())
  return { ...slide, kind, items, notes:[slide.notes,...rest].filter(Boolean).join('\n') }
}
export function moveSlide(slides, from, to) {
  if (from < 1 || to < 1 || from >= slides.length - 1 || to >= slides.length - 1) return slides
  const next = slides.slice()
  next.splice(to,0,...next.splice(from,1))
  return next
}
export function parsePages(prompt) {
  const found = /(?:^|[^\d一二三四五六七八九十第至到–—~～\-])(1[0-2]|[3-9]|十[一二]?|[三四五六七八九])页/.exec(prompt.replace(/\s/g,''))?.[1]
  return found && (Number(found) || ['','','','三','四','五','六','七','八','九','十','十一','十二'].indexOf(found))
}

export function createDeckModule(React, { api, translate }) {
  const { useEffect, useRef, useState, createElement:h } = React
  const tr = key => translate?.(`ppt.${key}`) ?? deckDictionary.zh[`ppt.${key}`] ?? key
  const btn = (label, onClick, className = 'ld-subtle', disabled = false, more = {}) => h('button', { type:'button', onClick, disabled, className, ...more }, label)
  const choice = (value, label) => h('option',{key:value,value},label)
  const glyphs = {
    deck:'M3 4h18v13H3z M12 17v4M8 21h8 M7 12l3-3 3 2 4-4',
    file:'M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6 M9 17h4',
    next:'M4 12h16m-6-6 6 6-6 6', back:'M20 12H4m6-6-6 6 6 6', check:'M4 13l5 5L20 6',
    up:'M12 20V4m-6 6 6-6 6 6',down:'M12 4v16m-6-6 6 6 6-6',
    cross:'M6 6l12 12M6 18 18 6', play:'M7 4l13 8-13 8z', download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  }
  const icon = (name, size=16) => h('svg',{key:name,width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:glyphs[name]}))
  const control = (key, name, fn, disabled=false) => btn(icon(name),fn,'ld-tool',disabled,{title:tr(key),'aria-label':tr(key)})
  const field = (label, input) => h('label',{className:'ld-field'},h('span',{className:'ld-key'},label),input)
  const chooser = (label,value,options,set,disabled=false) => h('select',{'aria-label':label,value,onChange:e=>set(e.target.value),disabled}, options.map(([id,name])=>choice(id,name)))
  const styleSelect = (design,set,disabled) => chooser(tr('choose'),design,Object.keys(DESIGNS).map(key=>[key,tr(key)]),set,disabled)

  // Real slide contents, not an iframe with an assumed width. A single viewBox
  // serves the template picker, filmstrip, inspector and large preview.
  function Art({ slide, design, index=0, total=6, title='', decorative=false }) {
    const shapes = vectorElements(slideScene(slide,design,index,total,title))
    return h('svg', { className:'ld-visual', viewBox:'0 0 960 540', preserveAspectRatio:'xMidYMid meet',
      role:decorative ? undefined : 'img', 'aria-hidden':decorative || undefined, 'aria-label':decorative ? undefined : `${index+1}. ${slide.title}` },
      shapes.map(([tag,attrs,content],k)=>h(tag,{key:k,...attrs},content)))
  }

  function Brief({ data:d, update, posts, flags, load, run, runHtml, sample, blank, busy, recent, wantPosts, requestPosts }) {
    const missing = d.id && flags.loaded && !posts.some(p=>p.id===d.id)
    const short = posts.find(p=>p.id===d.id)?.chars < 100
    const canAI = flags.ai === true, local = d.mode==='local'
    const value = local ? (d.id ? '' : d.material) : d.prompt
    const disabled = busy || !!missing || !(value.trim() || d.id) || (!local && !canAI)
    const select = (key, options, set, locked=busy) => field(tr(key),chooser(tr(key),d[key],options,set || (value=>update({[key]:value})),locked))
    const sourceOptions = [['',tr(local?'pasted':'none')],...posts.map(p=>[p.id, `${p.title} · ${p.chars ?? 0} ${tr('chars')}`])]
    if (d.id && !posts.some(p=>p.id===d.id)) sourceOptions.push([d.id,missing ? tr('missing') : tr('checking')])
    const start = () => { if(!disabled) run('preview') }
    return h('div',{className:'ld-scroll ld-form'},h('div',{className:'ld-setup'},
      h('div',{className:'ld-line ld-between'},h('h1',{className:'ld-heading'},tr(local?'localTitle':'lead')),
        h('div',{className:'ld-line'},btn(tr('blank'),blank,'ld-link',busy),btn([icon('play'),tr('example')],sample,'ld-link',busy))),
      h('div',{className:'ld-composer'},
        h('textarea',{className:'ld-prompt','aria-label':tr(local?'localSource':'requirements'),rows:3,placeholder:tr(local?(d.id?'localArticle':'localPlaceholder'):'placeholder'),value,disabled:busy||(local&&!!d.id),maxLength:3000,
          onKeyDown:e=>{if ((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.nativeEvent?.isComposing){e.preventDefault();start()}},
          onChange:e=>{const prompt=e.target.value;const pages=!d.explicitPages && parsePages(prompt);update(local?{material:prompt,mode:'local'}:{prompt,...(pages?{pages}:{})})}}),
        h('div',{className:'ld-compose-tools'},
          h('div',{className:'ld-source'},wantPosts ? chooser(tr('source'),d.id,sourceOptions,id=>update({id}),busy) :
            btn(tr('none'),requestPosts,'ld-link',busy,{'aria-label':tr('source')})),
          h('span',{className:'ld-small'},local&&d.id ? tr('loaded') : `${value.length} / 3000`))),
      (missing || (wantPosts && flags.postsFailed) || flags.failed || short || (wantPosts && flags.loaded && !posts.length)) ? h('div',{className:'ld-line ld-msg',role:'status'},
        missing ? tr('missing') : wantPosts && flags.postsFailed ? tr('noArticles') : flags.failed ? tr('infoFailure') : short ? tr('short') : tr('noSources'),
        flags.postsFailed||flags.failed||missing ? btn(tr('retry'),load,'ld-link',busy) : null) : null,
      h('div',{className:'ld-options'},
        select('purpose',[4,0,1,2,3].map(i=>[deckDictionary.zh[`ppt.purpose${i}`],tr(`purpose${i}`)])),
        field(tr('audience'),h('input',{type:'text',placeholder:tr('audienceHint'),disabled:busy,value:d.audience,maxLength:70,onChange:e=>update({audience:e.target.value})})),
        select('duration',[...new Set([0,3,5,10,15,20,30,45,60,90,120,d.duration])].sort((a,b)=>a-b).map(v=>[v,v?`${v} ${tr('minutes')}`:tr('auto')]),v=>update({duration:Number(v)})),
        select('pages',Array.from({length:10},(_,i)=>[i+3,`${i+3} ${tr('page')}`]),v=>update({pages:Number(v),explicitPages:true})),
        select('density',['regular','concise'].map(id=>[id,tr(id)])),
        field(tr('model'),chooser(tr('model'),d.mode,canAI || !local ? [['ai',tr('ai')],['local',tr('local')]] : [['local',tr('local')]],mode=>update({mode}),busy||!flags.checked||(!canAI&&local)))),
      h('section',null,
        h('div',{className:'ld-line ld-between'},h('h2',{className:'ld-template-head'},tr('design'))),
        h('div',{className:'ld-designs',role:'group','aria-label':tr('design')},Object.keys(DESIGNS).map(id=>
          btn([h('span',{key:'art',className:'ld-style-art'},h(Art,{design:id,slide:{kind:'cover',title:presetTitles[id]},decorative:true})),
            h('span',{key:'label'},h('strong',null,tr(id),d.design===id ? icon('check') : null), h('span',{className:'ld-small'},tr(`${id}Note`)))],
          ()=>update({design:id,result:null}),'ld-design',busy,{key:id,'aria-label':tr(id),'aria-pressed':id===d.design})))),
      h('div',{className:'ld-submit'},
        h('div',{className:'ld-line'},d.slides.length ? btn(tr('draft'),()=>update({step:'outline'}),'ld-link',busy) : null,
          btn(tr('htmlMake'),()=>runHtml?.(),'ld-subtle',disabled,{key:'html'}),
          btn([busy ? tr('working') : tr(local?'localAction':'make'),icon('next')],start,'ld-primary',disabled))),
      recent,
    ))
  }

  function Editor({ data:d, update, selectPage, askRemove, askLayout }) {
    const {slides,active:i,design}=d
    const slide = slides[i], n = slides.length, middle = i > 0 && i < n-1
    const change = s => update({slides:slides.map((old,j)=>i===j?s:old),result:null})
    const patch = delta => change({...slide,...delta})
    const input = (fieldName, value, put, rows = 0, placeholder = '', aria = tr(fieldName==='title'?'slideTitle':fieldName)) => {
      const count=Array.from(value||'').length, max=LIMITS[fieldName]
      return h('span',{className:'ld-input-box'},h(rows?'textarea':'input',{
        rows:rows||undefined,'aria-label':aria,placeholder,value:value||'','aria-invalid':count>max,onChange:e=>put(e.target.value),
      }),h('small',{className:'ld-small'},count>max?tr('tooLong')+' · ':'',`${count}/${max}`))
    }
    const move = dir => update({slides:moveSlide(slides,i,i+dir),active:i+dir,result:null})
    const add = () => {
      const position = Math.min(i+1,n-1), next = slides.slice()
      next.splice(position,0,{kind:'statement',title:tr('newSlide'),subtitle:'',items:[],notes:''})
      update({slides:next,active:position,result:null})
    }
    const canAdd = ['metric','process','columns'].includes(slide.kind) && slide.items.length < 3
    const canRemove = slide.items.length > (slide.kind === 'metric' ? 1 : 2)
    return h('div',{className:'ld-center'},
      h('nav',{className:'ld-index','aria-label':tr('pagesNav')},slides.map((s,j)=>btn([
        h('span',{className:'ld-no',key:'idx'},pad(j+1)),h('span',{key:'title'},h('strong',null,s.title||tr('slideTitle')),h('small',null,tr(s.kind)))],
      ()=>selectPage(j),'ld-index-row',false,{key:j,'aria-current':i===j?'page':undefined}))),
      h('div',{key:i,className:'ld-scroll'},h('div',{className:'ld-fields'},
        h('div',{className:'ld-line ld-between'},h('div',{className:'ld-edit-heading'},h('span',null,pad(i+1)),middle ?
          chooser(tr('layout'),slide.kind,compatibleLayouts(slide).map(k=>[k,tr(k)]),kind=>{
            const next = withLayout(slide,kind)
            if(next.notes!==slide.notes)askLayout(next);else change(next)
          }) : tr(slide.kind)),
        h('div',{className:'ld-line'},control('moveUp','up',()=>move(-1),!middle||i===1),control('moveDown','down',()=>move(1),!middle||i===n-2),
          btn('+ '+tr('insert'),add,'ld-link',n>=12),middle?btn(tr('remove'),askRemove,'ld-link',n<=3):null)),
        field(tr('slideTitle'),input('title',slide.title,title=>patch({title}))),
        field(tr('subtitle'),input('subtitle',slide.subtitle,subtitle=>patch({subtitle}),2)),
        slide.items.length?h('span',{className:'ld-key'},tr(slide.kind==='metric'?'value':'label'),' / ',tr('detail')):null,
        slide.items.map((it,j)=>{
          const attr = key => input(key,it[key],value=>patch({ items:slide.items.map((v,k)=>j===k?{...v,[key]:value}:v) }),key==='detail'?2:0,tr(key),`${tr(key)} ${j+1}`)
          return h('div',{key:j,className:'ld-item'},attr('label'),attr('detail'),canRemove?control('removePoint','cross',()=>patch({items:slide.items.filter((_,k)=>k!==j)})):null)
        }),
        canAdd?h('div',null,btn('+ '+tr('addPoint'),()=>patch({items:[...slide.items,blankItem()]}),'ld-link')):null,
        field(tr('notes'),input('notes',slide.notes,notes=>patch({notes}),3,tr('notesHint'))),
        h('div',{className:'ld-inline-preview'},h(Art,{slide,design,index:i,total:n,title:slides[0].title})),
      )))
  }

  const {Projects,Bar}=createLibrary(React,{tr,btn,icon,Art})
  const {Rehearsal,Projector}=createStage(React,{Art,tr,btn,control})
  const Revision=createRevision(React,{api,tr,btn,Art})
  function Preview({ data:d,selectPage,edit,busy,play,practice,revise }) {
    const {active:i,slides,design}=d, n=slides.length
    const art = (slide,k,decorative=false)=>h(Art,{slide,design,index:k,total:n,title:slides[0].title,decorative})
    return h('div',{className:'ld-showroom'},
      h('div',{className:'ld-stage'},art(slides[i],i)),
      h('div',{className:'ld-stage-tools'},control('prev','back',()=>selectPage(i-1),!i),
        h('span',{'aria-live':'polite'},`${pad(i+1)} / ${pad(n)}`),control('next','next',()=>selectPage(i+1),i===n-1),
        btn(tr('edit'),edit,'ld-link',busy),revise?btn(tr('revise'),revise,'ld-link',busy):null,
        btn(tr('rehearse'),practice,'ld-link',busy),btn([icon('play'),tr('present')],play,'ld-link',busy),
        i>0?btn(tr('fromStart'),()=>{selectPage(0);play()},'ld-link',busy):null),
      h('nav',{className:'ld-strip','aria-label':tr('pagesNav')},slides.map((s,j)=>btn([
        h('span',{className:'ld-style-art',key:'art'},art(s,j,true)),h('small',{key:'num'},`${pad(j+1)} · ${tr(s.kind)}`)],
      ()=>selectPage(j),'ld-thumb',false,{key:j,'aria-label':`${j+1}. ${s.title}`,'aria-current':i===j?'page':undefined}))))
  }

  function DeckModule({studio,modelRevision,onSeedReport,onOpenLibrary,recentNode,libraryLabel,hideLibrary,libraryBusy,libraryError} = {}) {
    const memory = useRef(studio || {}).current
    const [session,setSession] = useState(()=>{
      if (memory.pendingProject) { const pending=memory.pendingProject; memory.pendingProject=null; return createDeckSession(api,tabStorage(),pending) }
      if (memory.seed) { memory.seeded=true; return createDeckSession(api,tabStorage(),{draft:memory.seed}) }
      if (memory.source) return createDeckSession(api,tabStorage(),{draft:{id:memory.source}})
      return memory.session || createDeckSession(api,tabStorage(),{draft:memory.data})
    })
    const [,redraw]=useState(0)
    const data=session.data
    const [library,setLibrary]=useState(false)
    const [projects,setProjects]=useState([])
    const [recovery,setRecovery]=useState([])
    const [deferred,setDeferred]=useState([])
    const [listVersion,setListVersion]=useState(0)
    const [undo,setUndo]=useState(null)
    const [revising,setRevising]=useState(false)
    const [practice,setPractice]=useState(false)
    const [posts,setPosts] = useState([])
    const [flags,setFlags] = useState({})
    const [reload,setReload] = useState(0)
    const [busy,setBusy] = useState('')
    const [error,setError] = useState('')
    const [confirm,setConfirm] = useState('')
    const [show,setShow] = useState(false)
    const root=useRef(null), alive=useRef(true), lock=useRef(false)
    const {step,active,slides,design}=data
    const notify=()=>redraw(v=>v+1)
    const refresh=()=>setListVersion(v=>v+1)
    const update = (fields,options) => {
      setError(''); setConfirm('')
      if(fields.slides)setUndo(null)
      session.edit(fields,options)
    }
    useEffect(()=>{
      memory.session=session;memory.source='';memory.seed=null
      if(memory.seeded){memory.seeded=false;session.edit({},{immediate:true})}
      const unsubscribe=session.listen(notify)
      const flush=()=>{void session.flush()}
      window.addEventListener('pagehide',flush)
      return ()=>{unsubscribe();window.removeEventListener('pagehide',flush);flush()}
    },[session])
    useEffect(()=>{alive.current=true; return ()=>{alive.current=false}},[])
    useEffect(()=>{
      if (onOpenLibrary) {
        setRecovery(pendingDecks(tabStorage()).filter(p=>p.projectId!==session.projectId))
        return
      }
      let stop=false
      setFlags(f=>({...f,listLoading:true,listFailed:false}))
      api.get('/deck/projects').then(({projects})=>{
        if(stop)return
        setProjects(projects||[])
        setFlags(f=>({...f,listLoading:false}))
        setRecovery(pendingDecks(tabStorage()).filter(p=>p.projectId!==session.projectId))
      }).catch(()=>{if(!stop)setFlags(f=>({...f,listLoading:false,listFailed:true}))})
      return ()=>{stop=true}
    },[listVersion,session])
    useEffect(()=>{
      let cancelled=false
      const get = (url,success,failure)=>api.get(url).then(v=>{if(!cancelled)success(v)}).catch(()=>{if(!cancelled)failure()})
      get('/deck/options',v=>{
        setFlags(f=>({...f,checked:true,ai:v.ai===true,failed:false}))
      },()=>setFlags(f=>({...f,checked:true,failed:true,ai:false})))
      return ()=>{cancelled=true}
    },[reload,modelRevision])
    // Only the optional reference picker needs the article list. A topic alone
    // is sufficient to create a presentation inside the workbench.
    const [wantPosts,setWantPosts]=useState(!!data.id)
    useEffect(()=>{
      if(step!=='brief' || (!wantPosts&&!data.id))return
      let stop=false
      api.get('/posts').then(v=>{if(!stop){setPosts(v.posts||[]);setFlags(f=>({...f,loaded:true,postsFailed:false}))}})
        .catch(()=>{if(!stop)setFlags(f=>({...f,postsFailed:true}))})
      return ()=>{stop=true}
    },[reload,wantPosts,!!data.id,step])
    useEffect(()=>{
      const selected = root.current?.querySelector?.('nav button[aria-current="page"]')
      if(selected?.offsetWidth) selected.scrollIntoView({block:'nearest',inline:'nearest'})
    },[active,step,slides.length,show,practice,library,revising])
    useEffect(()=>{if(step==='preview'&&!library&&!revising)root.current?.focus?.({preventScroll:true})},[step,show,practice,library,revising,session])
    function selectPage(i){ if (i>=0&&i<slides.length) update({active:i},{persist:false}) }
    function exitShow() {
      if(document.fullscreenElement===root.current)document.exitFullscreen?.().catch(()=>{})
      setShow(false)
    }
    function play() {
      setPractice(false);setShow(true)
      // Call during the actual user gesture. Embedded webviews without browser
      // fullscreen use the same slide-only, viewport-sized presentation view.
      root.current?.requestFullscreen?.().catch(()=>{})
    }
    useEffect(()=>{
      if(!show)return
      const changed=()=>{if(!document.fullscreenElement)setShow(false)}
      document.addEventListener('fullscreenchange',changed)
      return ()=>document.removeEventListener('fullscreenchange',changed)
    },[show])
    function enter(next) {
      if(next==='preview') {
        try { checkedSlides(slides) } catch(e) {setError(e.message);return}
      }
      update({step:next},{persist:!!session.projectId})
    }
    async function request(action,work) {
      if(lock.current)return
      lock.current=true;setBusy(action);setConfirm('');setError('')
      try {
        const patch = await work()
        if (patch && alive.current) update(patch,{persist:false})
      } catch (e) {
        if (alive.current) setError(String(e.message||e))
      } finally { lock.current=false; if(alive.current)setBusy('') }
    }
    function switchTo(next) {
      memory.session=next
      if(!alive.current)return
      setConfirm('');setError('');setUndo(null);setRevising(false);setPractice(false)
      setLibrary(false);setSession(next);setWantPosts(!!next.data.id)
    }
    async function commit() {
      if (!await session.flush()) throw new Error(session.error?.message||tr('failed'))
    }
    function create(draft={}) {
      return request('working',async()=>{
        await commit()
        const next=createDeckSession(api,tabStorage(),{draft})
        switchTo(next)
      })
    }
    function generate(target) {
      const {id,prompt,purpose,pages,density,mode,audience,duration}=briefData
      return request('running',async()=>{
        await commit()
        const response=await api.post('/deck/outline',{id,prompt:mode==='local'?(id?'':data.material):prompt,purpose,pages,density,mode,audience,design,duration})
        const next={slides:checkedSlides(response.slides),mode,step:target,origin:response.mode,warning:response.warning||'',active:0,result:null}
        // Regenerating or starting from an example must not replace earlier work.
        if(slides.length || session.data!==data) {
          const fork=createDeckSession(api,tabStorage(),{draft:{...data,...next,name:''}})
          fork.edit({},{immediate:true})
          if (alive.current && session.data===data) switchTo(fork)
        } else session.edit(next,{immediate:true})
      })
    }
    // 同一条写要求也可以直接生成长文档讲解稿（HTML），随后进入内容块编辑器。
    function generateHtml() {
      const {id,prompt,material,purpose,density,mode,audience}=briefData
      return request('reporting',async()=>{
        await commit()
        const localMode=mode==='local'
        const response=await api.post('/report/outline',{
          id,purpose,density,mode,audience,sections:6,
          prompt:localMode?(id?'':material):prompt,
          material:localMode&&!id?material:'',
        })
        const seed={
          name:'',prompt,material,audience,purpose,density,mode,id:id||'',
          sections:6,palette:'teal',report:response.report,step:'edit',origin:response.mode,
          warning:response.warning||'',active:0,result:null,
        }
        // Save before switching views: if the user leaves the module or refreshes
        // while the request is finishing, the report must still exist in 我的作品.
        const saved=await api.post('/report/project',{draft:seed})
        if(!saved?.project?.projectId) throw new Error('讲解稿保存失败，请重试。')
        // "生成 HTML" should hand back an actual HTML artifact, not only a draft.
        // Export right away and open the preview/export view with its download link.
        const exported=await api.post('/report/export',{report:response.report,palette:seed.palette})
        const opened={...saved.project,draft:{...saved.project.draft,step:'preview',result:exported}}
        onSeedReport?.(seed,opened)
      })
    }
    const sample=()=>create({slides:SAMPLE,design,origin:'sample',step:'preview'})
    const blank=()=>create({design,origin:'blank',step:'outline',slides:['cover','statement','closing'].map(kind=>({kind,title:'',subtitle:'',items:[],notes:''}))})
    const showLibrary=()=>request('working',async()=>{await commit();refresh();setLibrary(!library)})
    const open=(entry,op)=>request('working',async()=>{
      await commit()
      if (op==='trash') {
        await api.post('/deck/trash',{projectId:entry.projectId,revision:entry.revision})
        if(entry.projectId===session.projectId)setSession(createDeckSession(api,tabStorage()))
        refresh();return
      }
      const {project}=await api.get(`/deck/project?projectId=${encodeURIComponent(entry.projectId)}`)
      const resumed={...project,draft:resumeDraft(project.draft)}
      if(op==='copy') {
        const {project:copy}=await api.post('/deck/project',{draft:{...resumed.draft,name:`${project.title.slice(0,80)} · ${tr('copy')}`}})
        switchTo(createDeckSession(api,tabStorage(),copy))
      } else switchTo(createDeckSession(api,tabStorage(),resumed))
    })
    const recover=payload=>request('working',async()=>{
      await commit()
      const {project}=await api.post('/deck/project',{draft:payload.draft})
      forgetPending(tabStorage(),payload)
      setRecovery(list=>list.filter(row=>row!==payload))
      switchTo(createDeckSession(api,tabStorage(),project))
    })
    const remove = ()=>update({slides:slides.filter((_,j)=>j!==active),result:null})
    const save = format=>request('saving', async()=>{
      const result = await api.post('/deck/export',{slides:checkedSlides(slides),design,format})
      if (!result.ok || !result.id) throw new Error(tr('unsaved'))
      return {result}
    })
    const edit = ()=>enter('outline')
    const setDesign = design=>update({design,result:null})
    const revise=flags.ai?()=>{setRevising(true);setError('');setConfirm('')}:null
    const applyRevision=slide=>{
      const revised=slides.map((s,i)=>i===active?slide:s)
      update({slides:revised,result:null},{immediate:true})
      setUndo({slides,index:active});setRevising(false)
    }
    const result = data.result
    const layoutChange = typeof confirm==='object'
    const applyLayout = ()=>update({slides:slides.map((s,i)=>i===active?confirm:s),result:null})
    const overlay = confirm ? h('div',{className:'ld-msg ld-line ld-between',role:'alert'},
      tr(layoutChange?'lost':confirm==='remove'?'confirm':'replace'),h('div',{className:'ld-line'},btn(tr('cancel'),()=>setConfirm('')),
      btn(tr(layoutChange?'change':confirm==='remove'?'yes':'replaceOk'),layoutChange?applyLayout:confirm==='remove'?remove:()=>generate(confirm),'ld-primary'))) : null
    const shell=(...content)=>h('div',{className:'lz-deck',ref:root,'data-step':library?'library':step,'data-show':String(show),tabIndex:-1,'aria-busy':!!busy,
      onKeyDown:e=>{
        if(e.key==='Escape' && show) {exitShow();return}
        if(e.key==='Escape' && practice) {setPractice(false);return}
        if(e.key==='Escape' && revising) {setRevising(false);return}
        if(e.key==='Escape' && confirm) {setConfirm('');return}
        if (library || revising || ['SELECT','INPUT','TEXTAREA'].includes(e.target.tagName) || e.altKey||e.metaKey||e.ctrlKey)return
        if(step!=='preview')return
        if(e.key===' '&&e.target.tagName==='BUTTON')return
        const i=navigationTarget(e.key,active,slides.length)
        if(i!==null){e.preventDefault();e.stopPropagation();selectPage(i)}
      }},
      h('style',null,DECK_CSS),...content)
    if(show)return shell(h(Projector,{d:data,selectPage,exit:exitShow}))
    if(practice)return shell(h(Rehearsal,{d:data,selectPage,exit:()=>setPractice(false)}))
    if(revising)return shell(h(Revision,{data,close:()=>setRevising(false),apply:applyRevision}))
    const listProps={projects,open,busy:!!busy,all:showLibrary,loading:flags.listLoading,failed:flags.listFailed,retry:refresh}
    const noAI=flags.checked&&!flags.ai
    // Preserve an AI brief if the model is temporarily unavailable. Never
    // reinterpret it as local evidence or transmit pasted text after reconnect.
    const briefData=noAI && !data.prompt.trim() && data.mode!=='local'?{...data,mode:'local'}:data
    return shell(
      h(Bar,{data,session,library,goLibrary:onOpenLibrary||showLibrary,newDeck:()=>create(),libraryLabel,hideLibrary,busy:!!busy||libraryBusy,update}),
      busy?h('div',{className:'ld-msg',role:'status'},tr(busy),h('progress',{'aria-label':tr(busy)})):null,
      (error || libraryError)?h('div',{className:'ld-msg ld-error',role:'alert'},error || libraryError):null,
      session.error?h('div',{className:'ld-msg ld-line ld-error',role:'alert'},session.error.message,
        session.state==='conflict'?btn(tr('duplicate'),()=>session.fork()):btn(tr('retry'),()=>session.flush())):null,
      (step==='brief'||library) && recovery.some(r=>!deferred.includes(r.projectId)) ? h('div',{className:'ld-msg',role:'status'},tr('recovering'),
        recovery.filter(r=>!deferred.includes(r.projectId)).map(r=>h('div',{className:'ld-line',key:r.projectId},
          h('strong',null,String(r.draft.name||r.draft.slides?.[0]?.title||r.draft.prompt||r.draft.material||tr('untitled')).slice(0,38)),
          `${r.draft.slides?.length || 0} ${tr('page')}`,btn(tr('recover'),()=>recover(r),'ld-subtle',!!busy),
          btn(tr('later'),()=>setDeferred(ids=>[...ids,r.projectId]),'ld-link',!!busy)))):null,
      overlay,
      library ? h('div',{className:'ld-scroll'},h(Projects,listProps)) :
      step==='brief' ? h(Brief,{data:briefData,update,posts,flags,wantPosts:wantPosts||!!data.id,requestPosts:()=>setWantPosts(true),load:()=>setReload(v=>v+1),
        run:target=>slides.length?setConfirm(target):generate(target),runHtml:generateHtml,sample,blank,busy:!!busy||!!confirm||libraryBusy,recent:recentNode ? recentNode(!!busy||!!confirm,session.revision) : h(Projects,{...listProps,compact:true})}) :
        h('div',{className:'ld-work'},
          h('div',{className:'ld-head'},
            h('div',{className:'ld-line'},h('nav',{className:'ld-steps','aria-label':tr('steps')},['brief','outline','preview'].map(k=>
              btn(tr(k==='brief'?k:k+'Tab'),()=>enter(k),'',!!busy||!!confirm,{key:k,'aria-current':step===k?'step':undefined}))),
              h('strong',{className:'ld-small'},tr(data.origin)),styleSelect(design,setDesign,!!busy)),
            h('div',{className:'ld-line'},step==='outline' && revise ? btn(tr('revise'),revise,'ld-link',!!confirm):null,
              step==='outline' ? btn([tr('ready'),icon('next')],()=>enter('preview'),'ld-primary',!!confirm) :
              [btn(tr('toReport'),()=>onSeedReport?.({name:slides[0]?.title||'',report:reportFromSlides(slides),id:data.id||'',palette:'teal',origin:'deck',step:'edit'}),'ld-subtle',!!busy,{key:'report'}),btn(tr('offline'),()=>save('html'),'ld-subtle',!!busy,{key:'html'}),btn([icon('download'),tr('save')],()=>save('pptx'),'ld-primary',!!busy,{key:'pptx'})])),
          undo && active===undo.index? h('div',{className:'ld-line'},btn(tr('undoRevision'),()=>update({slides:undo.slides,result:null}),'ld-link',!!busy)):null,
          data.warning?h('div',{className:'ld-msg',role:'status'},data.warning):null,
          result && step==='preview'?h('div',{className:'ld-msg',role:'status'},
            h('div',{className:'ld-line ld-between'},h('strong',null,`${tr('saved')} · ${result.total} ${tr('page')}`),
              h('a',{href:`/api/luozhi/deck/file?id=${encodeURIComponent(result.id)}`,download:result.name},`${tr('download')} · ${result.name}`)),
            result.format==='pptx'?h('div',{className:'ld-small'},tr('tip')):null):null,
          step==='outline' ? h(Editor,{data,update,selectPage,askRemove:()=>setConfirm('remove'),askLayout:setConfirm}) : h(Preview,{data,selectPage,edit,busy:!!busy,play,practice:()=>setPractice(true),revise}),
        ))
  }
  return { DeckModule, Art, Brief, Editor, Preview }
}

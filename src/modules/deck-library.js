import { draftTitle } from './deck-session.js'

export function createLibrary(React,{tr,btn,icon,Art}) {
  const {createElement:h,useState}=React
  function Projects({projects,open,busy,compact=false,all,loading,failed,retry}) {
    const [query,setQuery]=useState('')
    const [target,setTarget]=useState(null)
    const matches=compact ? projects.slice(0,3) : projects.filter(p=>p.title.toLowerCase().includes(query.trim().toLowerCase()))
    if(compact && !matches.length)return null
    return h('section',{className:compact?'ld-recent':'ld-projects'},
      h('div',{className:'ld-line ld-between'},h('h2',null,tr(compact?'recent':'library')),
        compact?btn(tr('all'),all,'ld-link',busy):h('input',{value:query,type:'search',placeholder:tr('find'),'aria-label':tr('find'),onChange:e=>setQuery(e.target.value)})),
      failed?h('div',{role:'alert',className:'ld-msg'},tr('failedList'),btn(tr('retry'),retry,'ld-link',busy)):
        loading?h('p',{role:'status'},tr('loading')):
        !matches.length?h('div',{className:'ld-empty'},icon('deck',38),h('h3',null,tr(query?'notFound':'emptyLibrary')),query?null:h('p',null,tr('emptyHint'))):null,
      target?h('div',{role:'alert',className:'ld-msg ld-line'},h('strong',null,target.title),tr('trashConfirm'),btn(tr('cancel'),()=>setTarget(null),'ld-link',busy),
        btn(tr('trash'),()=>{open(target,'trash');setTarget(null)},'ld-subtle',busy)):null,
      h('div',{className:'ld-project-grid'},matches.map(p=>{
        const updated=new Date(p.updated)
        const when=updated.toLocaleString(undefined,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
        return h('article',{key:p.projectId},
          btn([h('span',{className:'ld-style-art',key:'cover'}, p.cover?h(Art,{slide:p.cover,design:p.design,total:p.total,decorative:true}):
            h('span',{className:'ld-paper'},icon('file',28),tr('draftOnly'))),
          h('strong',{key:'title'},p.title),h('span',{key:'time',className:'ld-small'},`${p.total?`${p.total} ${tr('page')}`:tr('draftOnly')} · ${when}`)],
          ()=>open(p,'open'),'ld-project-card',busy,{'aria-label':`${tr('open')} · ${p.title}`,title:p.title}),
          !compact?h('div',{className:'ld-line'},btn(tr('open'),()=>open(p,'open'),'ld-link',busy),
            btn(tr('duplicate'),()=>open(p,'copy'),'ld-link',busy),btn(tr('trash'),()=>setTarget(p),'ld-tool',busy)):null)
      })))
  }

  function Bar({data,library,goLibrary,newDeck,libraryLabel,hideLibrary=false,busy,update}) {
    const [naming,setNaming]=useState(false)
    const text=draftTitle(data)
    // brief 首页本来就能重新填一份（还有「空白演示」），不再放「新建演示」；
    // 「我的演示」列表页和大纲/预览步骤里仍需要它来另起一份。
    const showNew=library || data.step!=='brief'
    return h('div',{className:'ld-bar'},
      h('div',{className:'ld-mark'},icon('deck',21),tr('title')),
      !library && text && (naming ? h('input',{className:'ld-name',value:data.name,placeholder:text,autoFocus:true,'aria-label':tr('projectName'),maxLength:100,
        onChange:e=>update({name:e.target.value}),onKeyDown:e=>{if((e.key==='Enter'||e.key==='Escape')&&!e.nativeEvent?.isComposing)e.currentTarget.blur()},onBlur:()=>setNaming(false)}) :
        btn(text,()=>setNaming(true),'ld-title',busy,{'aria-label':tr('rename'),title:`${tr('rename')} · ${text}`})),
      h('div',{className:'ld-line ld-command'},
        !hideLibrary ? btn(library?tr('back'):(libraryLabel||tr('library')),goLibrary,'ld-link',busy) : null,
        showNew?btn('+ '+tr('newDeck'),newDeck,'ld-subtle',busy):null))
  }
  return {Projects,Bar}
}

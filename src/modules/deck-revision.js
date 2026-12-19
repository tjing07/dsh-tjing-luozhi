export function createRevision(React,{api,tr,btn,Art}) {
  const {createElement:h,useEffect,useState,useRef}=React
  return function Revision({data,close,apply}) {
    const [instruction,setInstruction]=useState('')
    const [candidate,setCandidate]=useState(null)
    const [error,setError]=useState('')
    const [loading,setLoading]=useState(false)
    const alive=useRef(true)
    useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
    const {slides,active,design,purpose,audience,duration}=data
    const slide=slides[active]
    const request=async()=>{
      if(loading||!instruction.trim())return
      setLoading(true);setError('');setCandidate(null)
      try {
        const out=await api.post('/deck/revise',{mode:'ai',slide,instruction,page:active+1,pages:slides.length,purpose,audience,duration})
        if(alive.current)setCandidate(out.slide)
      } catch(e) { if(alive.current)setError(e.message) }
      finally {if(alive.current)setLoading(false)}
    }
    function render(s,key) {
      return h('section',{className:'ld-revision-page'},h('h3',null,tr(key)),
        h(Art,{slide:s,design,index:active,total:slides.length,title:slides[0].title}),
        h('p',{className:'ld-small'},s.notes))
    }
    return h('div',{className:'ld-scroll'},h('div',{className:'ld-revision'},
      h('div',{className:'ld-line ld-between'},h('h2',null,`${active+1} / ${slides.length} · ${tr('whatChange')}`),btn(tr('cancel'),close,'ld-link')),
      h('textarea',{autoFocus:true,rows:2,'aria-label':tr('whatChange'),placeholder:tr('revHint'),value:instruction,maxLength:1000,disabled:loading,
        onChange:e=>{setInstruction(e.target.value);setCandidate(null)},onKeyDown:e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.nativeEvent.isComposing)request()}}),
      h('div',{className:'ld-line ld-between'},h('p',{className:'ld-small'},tr('revScope')),
        h('div',{className:'ld-line'},btn(tr(loading?'working':'propose'),request,candidate?'ld-subtle':'ld-primary',loading||!instruction.trim()),
          candidate?btn(tr('apply'),()=>apply(candidate),'ld-primary'):null)),
      loading?h('progress',{'aria-label':tr('working')}):null,
      error?h('p',{className:'ld-msg ld-error',role:'alert'},error):null,
      h('div',{className:'ld-compare-revision'},render(slide,'original'),candidate?render(candidate,'candidate'):null)))
  }
}

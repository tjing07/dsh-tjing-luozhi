// Rehearsal never enters fullscreen. Presentation renders a separate subtree
// without notes, draft details, other slides, filenames or editor controls.
export function navigationTarget(key, active, total) {
  if (['ArrowRight','ArrowDown','PageDown',' '].includes(key)) return Math.min(total-1,active+1)
  if (['ArrowLeft','ArrowUp','PageUp'].includes(key)) return Math.max(0,active-1)
  if (key==='Home') return 0
  if (key==='End') return total-1
  return null
}

export const clock = seconds => [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':')

export function createStage(React,{Art,tr,btn,control}) {
  const {createElement:h,useState,useEffect,useRef}=React
  function Rehearsal({d,selectPage,exit}) {
    const {slides,design,active:i,duration}=d
    const [running,setRunning]=useState(true)
    const [elapsed,setElapsed]=useState(0)
    const start=useRef(Date.now())
    useEffect(()=>{
      if (!running) return
      const timer=setInterval(()=>setElapsed(Math.floor((Date.now()-start.current)/1000)),500)
      return ()=>clearInterval(timer)
    },[running])
    const toggle=()=>{
      if(!running) start.current=Date.now()-elapsed*1000
      setRunning(!running)
    }
    return h('div',{className:'ld-rehearse ld-work'},
      h('div',{className:'ld-head'},btn(tr('exitRehearsal'),exit,'ld-link'),
        h('div',{className:'ld-line'},h('strong',{'data-over':!!duration && elapsed>duration*60},`${tr('timing')} ${clock(elapsed)}`),
          duration?h('span',{className:'ld-small'},`/ ${clock(duration*60)}`):null,
          btn(tr(running?'pause':'resume'),toggle),btn(tr('resetTimer'),()=>{start.current=Date.now();setElapsed(0)},'ld-link'))),
      h('div',{className:'ld-practice'},
        h('div',{className:'ld-showroom'},h('div',{className:'ld-stage'},h(Art,{slide:slides[i],design,index:i,total:slides.length,title:slides[0].title})),
          h('div',{className:'ld-stage-tools'},control('prev','back',()=>selectPage(i-1),!i),`${i+1} / ${slides.length}`,control('next','next',()=>selectPage(i+1),i===slides.length-1))),
        h('aside',{className:'ld-speaker',key:i},h('h2',null,tr('notes')),
          h('p',null,slides[i].notes || tr('emptyNotes')),
          h('div',{className:'ld-small'},slides[i+1]?`${tr('nextUp')}  /  ${slides[i+1].title}`:tr('last')))))
  }

  function Projector({d,selectPage,exit}) {
    const {slides,design,active:i}=d
    const [visible,setVisible]=useState(true)
    const timer=useRef()
    function reveal() {
      setVisible(true)
      clearTimeout(timer.current)
      timer.current=setTimeout(()=>setVisible(false),2400)
    }
    useEffect(()=>{reveal();return ()=>clearTimeout(timer.current)},[])
    return h('div',{className:'ld-projector','data-controls':visible,onPointerMove:reveal,onFocus:reveal},
      h('div',{className:'ld-screen',onClick:e=>{
        const rect=e.currentTarget.getBoundingClientRect()
        selectPage(i+(e.clientX < rect.left + rect.width*0.28 ? -1 : 1))
        reveal()
      }},h(Art,{slide:slides[i],design,index:i,total:slides.length,title:slides[0].title})),
      h('div',{className:'ld-show-controls'},control('prev','back',()=>selectPage(i-1),!i),`${i+1} / ${slides.length}`,
        control('next','next',()=>selectPage(i+1),i===slides.length-1),h('span',{className:'ld-small'},tr('keys')),btn(tr('exitShow'),exit,'ld-link')))
  }
  return {Rehearsal,Projector}
}

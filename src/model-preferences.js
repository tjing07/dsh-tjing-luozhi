import { BASE_URLS, imageSizes, imageQualities, protocolsFor } from '../lib/model-protocols.js'

export const modelLabels={
  models:['LLM 配置','LLM settings'],llm:['文本模型','Text model'],image:['生图模型','Image model'],
  advanced:['高级设置','Advanced'],back:['返回','Back'],cancel:['取消','Cancel'],unset:['未配置','Not set'],
  search:['搜索模型','Search models'],noMatch:['没有匹配的模型','No matching models'],
  magpie:['Magpie 路由','Magpie'],
  provider:['服务商','Provider'],openai:['OpenAI 官方','OpenAI'],deepseek:['DeepSeek 官方','DeepSeek'],
  gemini:['Google Gemini 原生','Google Gemini native'],compat:['自定义 · OpenAI 兼容','Custom · OpenAI compatible'],
  endpoint:['接口地址 · Base URL','Base URL'],
  key:['API Key','API key'],stored:['已保存，留空不更改','Saved · leave blank to keep'],
  enterKey:['填写厂商 API Key','Enter provider API key'],optional:['本机可留空','Optional on localhost'],
  noKeys:['DSH 凭据服务不可用，无法保存新密钥。','Credential store unavailable. New keys cannot be saved.'],
  model:['模型 ID','Model ID'],nativeId:['原生模型 ID，不带路由前缀','Provider model ID, without a gateway prefix'],
  fullId:['填写完整模型 ID','Full model ID'],choose:['从列表选择','Choose a model'],
  loadList:['读取列表','Load models'],manual:['手动输入','Type ID'],
  output:['图片尺寸','Image size'],aspect:['图片比例','Aspect ratio'],quality:['画质','Quality'],
  followSlot:['跟随图位','Match placement'],auto:['自动','Auto'],low:['低','Low'],medium:['中','Medium'],high:['高','High'],
  save:['保存','Save'],saved:['已保存','Saved'],saving:['保存中…','Saving…'],fail:['配置未保存，请重试。','Not saved. Please retry.'],
  noList:['列表不可用，可在高级设置中手动填写。','List unavailable. Enter an ID in Advanced.'],
  missingModel:['请填写模型 ID','Enter a model ID'],missingEndpoint:['请填写接口地址','Enter the base URL'],
  missingKey:['请填写 API Key','Enter the API key'],
  loading:['读取中…','Loading…'],retry:['重试','Retry'],loadFailed:['无法读取配置，请重试。','Could not load settings. Retry.'],
}

const kinds=['llm','image']
const path='/settings/llm'
const profile=entry=>entry[entry.route]
const draftFor=entry=>({route:entry.route,revision:entry.revision,...profile(entry)})
const sameBase=(a,b)=>a.protocol===b.protocol && a.endpoint.trim().replace(/\/+$/,'')===b.endpoint
const changed=(entry,base)=>entry.route!==base.route || !!profile(entry).apiKey ||
  ['model','protocol','endpoint','outputSize','quality'].some(key=>profile(entry)[key]!==profile(base)[key])

export const MODEL_CSS=`
.lz-settings .ls-body.lm-quick{gap:0;padding:4px 20px 10px}
.lz-settings button.lm-row{width:100%;min-height:54px;justify-content:space-between;padding:10px 4px;gap:16px;font-size:14px;line-height:1.5}
.lz-settings .lm-row>span:first-child{flex:none;font-weight:550}
.lz-settings .lm-row .lm-name{min-width:0;margin-left:auto;color:var(--caption);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.lz-settings .lm-row:hover .lm-name{color:var(--lz-accent-text)}
.lz-settings .lm-row::after,.lz-settings .lm-more::after{content:'';height:6px;width:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);flex:none;margin:-3px 5px 0 -5px;color:var(--caption)}
.lz-settings .lm-row[aria-expanded=true]::after{transform:rotate(225deg);margin-top:3px}
.lz-settings .lm-quick section+section,.lz-settings .lm-bottom{border-top:1px solid var(--lz-separator-soft)}
.lz-settings .lm-bottom{display:flex;align-items:center;justify-content:space-between;padding-top:5px;font-size:12px;color:var(--caption);gap:12px}
.lz-settings button.lm-more{padding-inline:4px;gap:13px;color:var(--caption);font-size:13px;flex:none}
.lz-settings .lm-more::after{transform:rotate(-45deg);margin-top:0}
.lz-settings .lm-bottom [role=status]{color:var(--lz-accent-text)}
.lz-settings .lm-options{max-height:min(215px,32dvh);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;margin:4px 0 10px}
.lz-settings .lm-options button{display:flex;width:100%;justify-content:space-between;text-align:left;font-size:13px;overflow-wrap:anywhere}
.lz-settings .lm-options button[aria-pressed=true]{color:var(--lz-accent-text);background:var(--lz-accent-soft)}
.lz-settings .lm-options button[aria-pressed=true]::after{content:'✓'}
.lz-settings .lm-quick p{font-size:12px;padding:4px 4px 10px;overflow-wrap:anywhere}
.lz-settings .lm-quick :is(button,input):focus-visible{outline:2px solid var(--lz-accent);outline-offset:-2px}
.lz-settings .lm-section{display:flex;flex-direction:column;gap:12px;scroll-margin:12px}
.lz-settings .lm-section+.lm-section{border-top:1px solid var(--lz-separator);padding-top:17px}
.lz-settings .lm-heading,.lz-settings .lm-input{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0}
.lz-settings .lm-heading h3{font-size:14px;font-weight:650;line-height:1.45;flex:none}
.lz-settings .lm-heading select{width:min(65%,230px);text-overflow:ellipsis}
.lz-settings .lm-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 12px}
.lz-settings .lm-wide{grid-column:1/-1}
.lz-settings .lm-field{display:flex;min-width:0;flex-direction:column;gap:4px;font-size:12px;color:var(--caption)}
.lz-settings .lm-field :is(select,input){color:var(--lz-label);overflow:hidden;text-overflow:ellipsis}
.lz-settings .lm-input>:is(select,input){flex:1 1 0%;min-width:0;overflow:hidden;text-overflow:ellipsis}
.lz-settings .lm-input button{flex:none;background:var(--lz-accent-soft);color:var(--lz-accent-text);font-size:13px;padding-inline:12px;min-height:38px;font-weight:550}
.lz-settings .lm-input button:hover:not(:disabled){background:var(--lz-fill)}
.lz-settings .lm-section [role=alert]{font-size:12px;overflow-wrap:anywhere}
.lz-settings .lm-section :is(select,input):focus-visible{outline:2px solid var(--lz-accent);outline-offset:1px}
.lz-settings .lm-section [data-changed=true]::after{content:' •';color:var(--lz-accent)}
@media(max-height:560px){.lz-settings .ls-body.lm-body{gap:11px;padding-block:12px}.lz-settings .lm-section{gap:7px}.lz-settings .lm-section+.lm-section{padding-top:10px}}
@container(max-width:470px){.lz-settings .lm-fields{grid-template-columns:minmax(0,1fr)}.lz-settings .lm-input{gap:6px}.lz-settings .lm-input button{padding-inline:7px}.lz-settings .ls-body.lm-quick{padding-inline:12px}.lz-settings button.lm-row{gap:10px}}
`

function local(endpoint) {
  try { return /^(?:localhost|127(?:\.\d+){3}|\[::1\])$/.test(new URL(endpoint).hostname) } catch { return false }
}

// Short names in the closed rows only; never save a shortened gateway ID.
export function modelName(entry) {
  const {model}=profile(entry)
  return entry.route==='magpie' ? model.slice(model.lastIndexOf('/')+1)||model : model
}

// The entire page has one transaction, but selections, drafts and lists are
// independent for each section. Only the displayed, changed routes are sent.
export function createModelPreferences(React,api,tr) {
  const {createElement:h,useState,useRef,useEffect}=React
  const button=(text,onClick,props={})=>h('button',{type:'button',onClick,...props},text)
  const option=(key,text)=>h('option',{key,value:key},text)

  function ModelSection({kind,entry,base,update,saving,mark,notify,notice,canStore,reading,browse,choices}) {
    const {route}=entry, row=profile(entry), direct=route==='direct', image=kind==='image'
    const original=base[route], stored=original.hasKey && sameBase(row,original)
    const title=tr(kind)
    const label=key=>title+' · '+tr(key)
    const field=(name,control,wide=false)=>h('label',{className:'lm-field'+(wide?' lm-wide':'')},tr(name),control)
    const patch=values=>update({...entry,[route]:{...row,...values}})
    const setProvider=e=>{
      const protocol=e.target.value
      if(protocol==='magpie')return update({...entry,route:'magpie'})
      const next=protocol===entry.direct.protocol?entry.direct:protocol===base.direct.protocol?base.direct:
        {protocol,endpoint:BASE_URLS[protocol]||'',model:'',hasKey:false,quality:'',outputSize:''}
      update({...entry,route:'direct',direct:next})
    }
    const select=(key,value,items,onChange)=>h('select',{'aria-label':label(key),value,onChange,disabled:saving},items)
    const endpoint=field('endpoint',h('input',{type:'url','aria-label':label('endpoint'),value:row.endpoint,disabled:saving,
      placeholder:direct?'https://api.example.com/v1':BASE_URLS.magpie,maxLength:500,spellCheck:false,autoComplete:'off',
      onChange:e=>patch({endpoint:e.target.value,apiKey:''})}))
    const keyBox=field('key',h('input',{key:route+row.protocol,type:'password','aria-label':label('key'),disabled:saving||!canStore,
      autoComplete:'new-password',maxLength:2048,spellCheck:false,value:row.apiKey||'',placeholder:tr(stored?'stored':local(row.endpoint)?'optional':'enterKey'),
      onChange:e=>patch({apiKey:e.target.value})}))
    const provider=select('provider',direct?row.protocol:'magpie',['magpie',...protocolsFor(kind)].map(id=>option(id,tr(id))),setProvider)
    const showList=choices?.length>0
    const list=showList?h('select',{'aria-label':label('choose'),title:row.model,disabled:saving||reading,value:row.model,
      onChange:e=>{if(e.target.value)patch({model:e.target.value});else notify()}},
      !row.model?option('',tr('choose')):null,
      row.model&&!choices.includes(row.model)?option(row.model,row.model):null,
      choices.map(id=>option(id,id))):null
    const model=h('input',{type:'text','aria-label':label('model'),maxLength:256,spellCheck:false,autoComplete:'off',
      value:row.model,disabled:saving||reading,title:row.model,placeholder:tr(direct?'nativeId':'fullId'),onChange:e=>patch({model:e.target.value})})
    const sizeOptions=imageSizes(row.protocol).map(id=>option(id,id?id.replace('x',' × '):tr('followSlot')))
    const gemini=row.protocol==='gemini'
    return h('section',{className:'lm-section','data-model':kind,'aria-label':title},
      h('div',{className:'lm-heading'},h('h3',{'data-changed':mark},title),provider),
      row.protocol==='compat'?h('div',{className:'lm-fields'},endpoint,keyBox):keyBox,
      h('div',{className:'lm-input'},list||model,button(tr(reading?'loading':showList?'manual':'loadList'),showList?notify:browse,
        {'aria-label':label(showList?'manual':'loadList'),disabled:saving||reading})),
      image && direct?h('div',{className:'lm-fields'},
        field(gemini?'aspect':'output',select(gemini?'aspect':'output',row.outputSize,sizeOptions,e=>patch({outputSize:e.target.value})),gemini),
        !gemini?field('quality',select('quality',row.quality,imageQualities.map(id=>option(id,tr(id||'auto'))),e=>patch({quality:e.target.value}))):null):null,
      direct && !canStore?h('p',{role:'alert'},tr('noKeys')):null,
      notice?h('p',{role:'alert'},notice):null)
  }

  return function useConfiguration(onModelSaved) {
    const [base,setBase]=useState(null),[data,setData]=useState(null)
    const [loading,setLoading]=useState(false),[saving,setSaving]=useState(false)
    const [status,setStatus]=useState(''),[error,setError]=useState('')
    const [lists,setLists]=useState({})
    const [advanced,setAdvanced]=useState(false),[open,setOpen]=useState(''),[query,setQuery]=useState('')
    const tickets=useRef({llm:0,image:0}),alive=useRef(true)
    useEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[])
    useEffect(()=>{
      if(!status)return
      const timer=setTimeout(()=>setStatus(''),1800)
      return ()=>clearTimeout(timer)
    },[status])
    const pending=data?kinds.filter(kind=>changed(data[kind],base[kind])):[]
    const dirty=pending.length>0
    const reading=kinds.some(k=>lists[k]?.reading)
    const accept=value=>{
      if(!value?.llm?.revision||!value?.image?.revision)throw new Error(tr('loadFailed'))
      setBase(value);setData(value);setLists({})
    }
    async function read() {
      if (loading||data)return
      setLoading(true);setError('')
      try {const value=await api.get(path);if(alive.current)accept(value)}
      catch {if(alive.current)setError(tr('loadFailed'))}
      finally {if(alive.current)setLoading(false)}
    }
    const result=(kind,value)=>setLists(prev=>({...prev,[kind]:value}))
    const clear=kind=>{tickets.current[kind]++;result(kind,null)}
    const update=(kind,entry)=>{
      const old=data[kind]
      if(old.route!==entry.route||!sameBase(profile(entry),profile(old))||profile(entry).apiKey!==profile(old).apiKey)clear(kind)
      setData(prev=>({...prev,[kind]:entry}));setError('');setStatus('')
    }
    function check(kind,listing=false) {
      const item=data[kind],row=profile(item),original=base[kind][item.route]
      if(!row.endpoint.trim())return tr('missingEndpoint')
      if(!local(row.endpoint)&&!row.apiKey?.trim()&&!(original.hasKey&&sameBase(row,original)))return tr('missingKey')
      if(!listing&&!row.model.trim())return tr('missingModel')
    }
    async function browse(kind) {
      const invalid=check(kind,true)
      if (invalid) { result(kind,{error:invalid});return }
      const ticket=++tickets.current[kind]
      result(kind,{reading:true});setError('');setStatus('')
      try {
        const {models}=await api.post(path,{op:'models',kind,draft:draftFor(data[kind])})
        if(!Array.isArray(models)||!models.length)throw new Error()
        if(alive.current&&tickets.current[kind]===ticket)result(kind,{choices:models})
      } catch(e) {
        if(alive.current&&tickets.current[kind]===ticket)result(kind,{error:e.status===400?e.message:tr('noList')})
      }
    }
    async function commit(changes) {
      if(saving)return
      setSaving(true);setError('');setStatus('')
      try {
        const saved=await api.post(path,{op:'save',changes})
        if(!alive.current)return
        accept(saved);setAdvanced(false);setOpen('');setStatus(tr('saved'))
        if(changes.llm)onModelSaved?.('llm')
      } catch(e){if(alive.current)setError(e.status===400?e.message:tr('fail'))}
      finally{if(alive.current)setSaving(false)}
    }
    function save() {
      if(!dirty||saving||reading)return
      const changes={}
      for(const kind of pending){
        const invalid=check(kind)
        if(invalid){setError(tr(kind)+'：'+invalid);return}
        changes[kind]=draftFor(data[kind])
      }
      return commit(changes)
    }
    function editConnections(value) {
      kinds.forEach(clear);setData(base);setOpen('');setError('');setStatus('');setAdvanced(value)
    }
    function toggle(kind) {
      if(open)clear(open)
      setError('');setStatus('');setQuery('')
      if(open===kind){setOpen('');return}
      if(!profile(data[kind]).model){editConnections(true);return}
      setOpen(kind);browse(kind)
    }
    function quickRow(kind) {
      const entry=data[kind],{model}=profile(entry),expanded=open===kind
      const {choices=[],reading:busy,error:problem}=lists[kind]||{}
      const filtered=choices.filter(id=>id.toLowerCase().includes(query.trim().toLowerCase()))
      return h('section',{key:kind,onKeyDown:e=>{
        if(expanded&&e.key==='Escape'){e.preventDefault();toggle(kind);e.currentTarget.querySelector('button').focus()}
      }},button([
        h('span',{key:'label'},tr(kind)),h('span',{className:'lm-name',key:'name'},modelName(entry)||tr('unset')),
      ],()=>toggle(kind),{className:'lm-row',title:model,'aria-expanded':expanded,disabled:saving}),
        expanded && (busy?h('p',{role:'status'},tr('loading')):problem?h('p',{role:'alert'},tr('noList')):
          h('div',null,
            choices.length>8?h('input',{type:'search','aria-label':tr('search'),placeholder:tr('search'),value:query,onChange:e=>setQuery(e.target.value)}):null,
            h('div',{className:'lm-options',role:'group','aria-label':tr(kind)},
              filtered.length?filtered.map(id=>button(id,e=>{
                e.currentTarget.closest('section').querySelector('button').focus()
                setOpen('')
                if(id!==model)commit({[kind]:{...draftFor(entry),model:id}})
              },{key:id,disabled:saving,'aria-pressed':model===id})):h('p',null,tr('noMatch'))))))
    }
    if(!advanced) return {dirty,saving,read,footer:null,body:h('div',{className:'ls-body lm-quick'},
      loading?h('p',{role:'status'},tr('loading')):null,
      data?kinds.map(quickRow):null,
      error?h('p',{role:'alert'},error):null,
      data?h('div',{className:'lm-bottom'},button(tr('advanced'),()=>editConnections(true),{className:'lm-more',disabled:saving}),
        h('span',{role:'status'},saving?tr('saving'):status)):!loading?button(tr('retry'),read,{className:'ls-link'}):null)}
    const body=h('div',{className:'ls-body lm-body'},
      loading?h('p',{role:'status'},tr('loading')):null,
      data?kinds.map(kind=>h(ModelSection,{key:kind,kind,entry:data[kind],base:base[kind],canStore:data.keyStore,
        saving,mark:pending.includes(kind),reading:lists[kind]?.reading,notice:lists[kind]?.error,choices:lists[kind]?.choices,
        update:entry=>update(kind,entry),notify:()=>clear(kind),browse:()=>browse(kind)})):null)
    const footer=h('footer',{className:'ls-foot'},button(tr(dirty?'cancel':'back'),()=>editConnections(false),{disabled:saving,className:'ls-link'}),
      h('span',{role:error?'alert':'status'},error),button(tr(saving?'saving':'save'),save,{disabled:!dirty||saving||reading,className:'ls-save'}))
    return {body,footer,dirty,saving,read}
  }
}

import { DEFAULT_SKIN, SKIN_IDS, SKINS, SKIN_TOKENS } from './design-tokens.js'
import { DEFAULT_EDITOR_WIDTH, DEFAULT_SIZE, MAX_EDITOR_WIDTH, MAX_SIZE, MIN_EDITOR_WIDTH, MIN_SIZE, UI_FONTS, uiStyles } from './appearance.js'
import { createModelPreferences, modelLabels, MODEL_CSS } from './model-preferences.js'
import { FONT_GROUPS, FONT_LABELS, filterFontGroups } from './font-catalog.js'

const labels = {
  title:['设置','Settings'], close:['关闭设置','Close settings'], sections:['设置分类','Preferences'],
  display:['外观','Appearance'], ...modelLabels,
  theme:['皮肤','Theme'],font:['界面与正文字体','Interface & body font'],size:['界面字号','Base font size'],
  follow:['跟随皮肤','Theme default'],system:['系统默认','System default'],
  yahei:['微软雅黑','Microsoft YaHei'],SimSun:['宋体','SimSun'],KaiTi:['楷体','KaiTi'],
  ...FONT_LABELS,
  zhSans:['中文无衬线','Chinese sans'],zhSerif:['中文衬线','Chinese serif'],
  zhHand:['中文手写','Chinese script'],zhMono:['中文等宽','Chinese monospace'],
  handwritten:['英文手写','English script'],mono:['英文等宽','English monospace'],
  latinSerif:['西文衬线 · Georgia / Cambria / Palatino','Latin serif · Georgia / Cambria / Palatino'],
  fontSearch:['搜索字体','Search fonts'],fontGroups:['字体列表','Font list'],noFonts:['没有匹配的字体','No fonts found'],
  fontFamilies:['种字体','fonts'],fontPreviewHint:['点击选择，立即生效','Click to apply'],
  fontEnglishPreview:['Handwriting & Code  0123','Handwriting & Code  0123'],
  fontDelimiters:['中文 · 字号 · 排版','中文 · 字号 · 排版'],
  sample:['写作与演示  Aa  123','Write and present  Aa  123'],
  fontNote:['同时用于落纸界面与文章正文字体；未安装的字体会回退。','Used for both the interface and article body. Missing fonts fall back.'],
  reset:['恢复默认外观','Reset appearance'],instant:['即时生效，自动记忆','Applied and saved automatically'],
  readingWidth:['正文阅读宽度','Reading width'],resetWidth:['默认宽度','Default'],
  volatile:['浏览器未能记住外观，本次仍生效。','Applied for now. Browser storage is unavailable.'],
  decrease:['减小字号','Decrease size'],increase:['增大字号','Increase size'],
  discard:['放弃未保存的模型配置？','Discard unsaved model settings?'],
  discardYes:['放弃修改','Discard'],keep:['继续编辑','Keep editing'],
}
export const settingsDictionary = Object.fromEntries(['zh','en'].map((lang,i)=>[lang,
  Object.fromEntries([...Object.entries(labels).map(([key,pair])=>['prefs.'+key,pair[i]]),
    ...SKIN_IDS.map(id=>['prefs.skin.'+id,lang==='zh'?SKINS[id].label:SKINS[id].en])]),
]))
export const settingsLabel = (translate,key) => translate?.('prefs.'+key) || settingsDictionary.zh['prefs.'+key]

export const SETTINGS_CSS = uiStyles(`
.lz-app .lz-settings{position:fixed;inset:0;margin:auto;padding:0;width:min(546px,calc(100vw - 24px));max-width:none;
  max-height:calc(100dvh - 24px);overflow:hidden;color:var(--lz-label);background:var(--lz-bg-cell);
  border:1px solid var(--lz-separator);border-radius:18px;box-shadow:0 20px 65px color-mix(in srgb,var(--lz-label) 16%,transparent);
  font:inherit;text-align:left;container-type:inline-size;--caption:color-mix(in srgb,var(--lz-label) 72%,var(--lz-bg-cell))}
.lz-settings[open]{display:flex;flex-direction:column}
.lz-settings::backdrop{background:color-mix(in srgb,var(--lz-label) 18%,transparent)}
.lz-settings :is(button,select,input){font:inherit;min-width:0;color:inherit;letter-spacing:normal}
.lz-settings button{display:inline-flex;align-items:center;justify-content:center;gap:6px;background:none;cursor:pointer;border:0;border-radius:9px;min-height:34px;padding:6px 10px;line-height:1.35}
.lz-settings button:not(:disabled):hover{background:var(--lz-fill-2)}
.lz-settings button:disabled{cursor:default;opacity:.5}
.lz-settings :is(h2,h3,p){margin:0;color:inherit}
.lz-settings .ls-head,.lz-settings .ls-row,.lz-settings .ls-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.lz-settings .ls-head{padding:15px 19px 10px;flex:none}
.lz-settings h2{font-size:18px;font-weight:680;line-height:1.4}
.lz-settings .ls-close{font-size:19px;min-width:34px;padding:0;color:var(--caption)}
.lz-settings .ls-nav{flex:none;display:flex;flex-wrap:wrap;padding:0 20px;gap:4px 22px;border-bottom:1px solid var(--lz-separator)}
.lz-settings .ls-nav button{border-radius:0;padding:5px 2px 10px;border-bottom:2px solid transparent;color:var(--caption)}
.lz-settings .ls-nav button[aria-pressed=true]{border-bottom-color:var(--lz-accent);color:var(--lz-accent-text);font-weight:650}
.lz-settings .ls-nav button[data-dirty=true]::after{content:'';width:6px;height:6px;border-radius:50%;background:var(--lz-accent)}
.lz-settings .ls-body{display:flex;flex-direction:column;gap:16px;padding:18px 22px 20px;overflow:auto;overscroll-behavior:contain;min-height:0;scrollbar-width:thin}
.lz-settings .ls-body>*{flex:none;min-width:0}
.lz-settings .ls-label{font-size:13px;font-weight:620}
.lz-settings .lz-skin-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:8px}
.lz-settings button.lz-skin-opt{width:100%;font-size:13px;min-height:54px;padding:0 10px;justify-content:flex-start;text-align:left;gap:9px;overflow-wrap:anywhere;border-radius:10px}
.lz-settings button.lz-skin-opt[aria-pressed=true]{color:var(--lz-accent-text);font-weight:600;background:var(--lz-accent-soft)}
.lz-settings .ls-swatch{position:relative;flex:none;width:30px;height:30px;border-radius:50%;border:1px solid color-mix(in srgb,currentColor 12%,transparent)}
.lz-settings .ls-swatch::before{content:'';position:absolute;inset:4px;border-radius:inherit;background:var(--sample-accent)}
.lz-settings button.lz-skin-opt[aria-pressed=true] .ls-swatch{box-shadow:0 0 0 2px var(--lz-bg-cell),0 0 0 3.5px currentColor}
.lz-settings .ls-check{margin-inline-start:auto;flex:none}
.lz-settings .ls-reading{width:min(65%,260px);display:flex;flex-direction:column;gap:9px}
.lz-settings .ls-reading>div{display:flex;gap:7px;justify-content:flex-end}
.lz-settings .ls-reading output{flex:1;text-align:left;min-width:0;font-variant-numeric:tabular-nums}
.lz-settings .ls-reading input{width:100%;height:14px;min-height:0;padding:0;border:0;border-radius:0;accent-color:var(--lz-accent);cursor:pointer;background:transparent}
.lz-settings input,.lz-settings select{display:block;background:var(--lz-bg-cell);border:1px solid var(--lz-separator);border-radius:9px;padding:7px 10px;line-height:1.45;width:100%;height:auto;min-height:38px;font-size:13px}
.lz-settings .ls-row>select,.lz-settings .ls-picker{width:min(66%,260px)}
.lz-settings .ls-body{position:relative}
.lz-settings .ls-picker{justify-content:space-between;border:1px solid var(--lz-separator);border-radius:9px;padding:8px 11px;text-align:left;min-height:38px;line-height:1.45;font-size:13px;background:var(--lz-bg-cell)}
.lz-settings .ls-picker[aria-expanded=true]{border-color:var(--lz-accent);color:var(--lz-accent-text)}
.lz-settings .ls-picker:hover:not(:disabled){background:var(--lz-bg-cell);border-color:var(--lz-accent)}
.lz-settings .ls-fonts{position:absolute;inset:8px;z-index:8;display:flex;flex-direction:column;min-height:0;min-width:0;background:var(--lz-bg-cell);border:1px solid var(--lz-separator);border-radius:12px;box-shadow:0 3px 15px color-mix(in srgb,var(--lz-label) 10%,transparent);overflow:hidden}
.lz-settings .ls-font-tools{display:flex;align-items:center;gap:8px;flex:none;padding:9px 10px 9px 14px}
.lz-settings .ls-font-tools h3{font-size:14px;flex:none}
.lz-settings .ls-font-tools input{flex:1 1 0%;min-width:0;height:34px;min-height:34px;padding:6px 9px}
.lz-settings .ls-font-tools button{flex:none;font-size:18px;min-width:34px;padding:0}
.lz-settings .ls-font-list{padding:0 9px 6px;overflow:auto;overscroll-behavior:contain;min-height:0;scrollbar-width:thin}
.lz-settings .ls-font-list h4{padding:6px 5px 4px;margin:0;font-size:12px;font-weight:550;color:var(--caption)}
.lz-settings .ls-font-option{display:grid;width:100%;grid-template-columns:minmax(0,1fr) minmax(0,auto);gap:2px 10px;text-align:left;justify-content:stretch;padding:8px 10px;line-height:1.45;border-radius:8px}
.lz-settings .ls-font-option>span:first-child{font-size:14px;font-weight:550}
.lz-settings .ls-font-option>span:nth-child(2){font-size:11px;text-overflow:ellipsis;overflow:hidden;white-space:nowrap;color:var(--caption);max-width:190px;align-self:center}
.lz-settings .ls-font-option>span:last-child{grid-column:1/-1;color:var(--lz-label);font-size:14px;overflow-wrap:anywhere}
.lz-settings .ls-font-option[aria-pressed=true]{background:var(--lz-accent-soft)}
.lz-settings .ls-font-option[aria-pressed=true]>span:first-child{color:var(--lz-accent-text)}
.lz-settings .ls-font-option[aria-pressed=true]::after{content:'✓';grid-column:2;grid-row:1;color:var(--lz-accent-text);justify-self:end}
.lz-settings .ls-font-footer{display:flex;flex-wrap:wrap;justify-content:space-between;flex:none;gap:4px 10px;padding:7px 14px;border-top:1px solid var(--lz-separator-soft);font-size:11px;color:var(--caption)}
.lz-settings .ls-font-list .ls-note{padding:14px 6px}
.lz-settings .ls-step{display:flex;align-items:center;gap:8px;border:1px solid var(--lz-separator);border-radius:10px}
.lz-settings .ls-step button{font-size:17px;min-width:36px;padding:3px 9px;color:var(--lz-accent-text)}
.lz-settings output{font-variant-numeric:tabular-nums;min-width:55px;text-align:center}
.lz-settings .ls-preview{border:1px solid var(--lz-separator-soft);border-radius:12px;background:var(--lz-bg);padding:13px 15px;overflow-wrap:anywhere}
.lz-settings .ls-preview p{font-size:14px;font-weight:550;margin-bottom:3px}
.lz-settings .ls-note,.lz-settings .ls-foot{font-size:12px;color:var(--caption);line-height:1.6}
.lz-settings .ls-link{padding-inline:3px;color:var(--lz-accent-text);font-weight:600;font-size:13px}
.lz-settings .ls-foot{border-top:1px solid var(--lz-separator-soft);padding:10px 22px;flex:none}
.lz-settings .ls-foot>span{flex:1;min-width:100px;overflow-wrap:anywhere}
.lz-settings .ls-save{background:var(--lz-accent-text);color:var(--lz-bg-cell);font-weight:600;padding-inline:16px;font-size:13px}
.lz-settings .ls-save:not(:disabled):hover{background:var(--lz-accent-text);filter:brightness(1.08)}
.lz-settings [role=alert]{color:var(--lz-error-text)}
${MODEL_CSS}
@container (max-width:430px){.lz-settings .ls-nav{padding-inline:12px;gap:0 12px;font-size:12px}.lz-settings .lz-skin-list{grid-template-columns:repeat(2,minmax(0,1fr))}.lz-settings .ls-body{padding:14px;gap:12px}.lz-settings .ls-foot{padding:8px 14px}.lz-settings .ls-row>select{width:100%}}
@media (max-height:560px){.lz-settings .ls-head{padding:7px 16px 2px}.lz-settings .ls-body{padding-block:9px;gap:8px}.lz-settings .ls-foot{padding-block:6px}.lz-settings .ls-nav button{padding-bottom:6px}.lz-settings .ls-preview{padding:8px 12px}.lz-settings button.lz-skin-opt{min-height:38px;padding-block:5px}}
`)

export function createSettings(React, {api,translate}={}) {
  const {createElement:h,useRef,useState,useEffect}=React
  const tr=key=>settingsLabel(translate,key)
  const button=(text,onClick,props={})=>h('button',{type:'button',onClick,...props},text)

  const fontChoices=FONT_GROUPS.flatMap(group=>group.ids)
  const sampleFont=(id,prefs)=>{
    const skin=SKINS[prefs.skin]
    return (id===prefs.font?UI_FONTS[id]:'') || SKIN_TOKENS[prefs.skin][skin.dark?'dark':'light'].uiFont || UI_FONTS.system
  }

  function Appearance({prefs,change,readingWidth,changeReadingWidth}) {
    const {skin,font,size}=prefs
    const [search,setSearch]=useState(''),[browsing,setBrowsing]=useState(false)
    const options=filterFontGroups(search,tr('search')==='Search fonts'?'en':'zh')
    const select=id=>{change({font:id});setBrowsing(false)}
    const swatches=SKIN_IDS.map(id=>{
      const sample=SKIN_TOKENS[id][SKINS[id].dark?'dark':'light']
      const label=tr('skin.'+id)
      return button([
        h('span',{key:'swatch',className:'ls-swatch','aria-hidden':true,style:{background:sample.bgCell,'--sample-accent':sample.accent}}),
        h('span',{key:'label'},label),
        id===skin?h('span',{key:'check',className:'ls-check','aria-hidden':true},'✓'):null,
      ],()=>change({skin:id}),{key:id,className:'lz-skin-opt','aria-pressed':skin===id,'aria-label':label})
    })
    const spinner=h('div',{className:'ls-row'},h('span',{className:'ls-label'},tr('size')),
      h('div',{className:'ls-step',role:'group','aria-label':tr('size')},
        button('−',()=>change({size:size-1}),{disabled:size<=MIN_SIZE,'aria-label':tr('decrease')}),
        h('output',{'aria-live':'polite'},`${size} px`),
        button('+',()=>change({size:size+1}),{disabled:size>=MAX_SIZE,'aria-label':tr('increase')})))
    const widthControl=h('div',{className:'ls-row'},
      h('label',{className:'ls-label',htmlFor:'lz-reading-width'},tr('readingWidth')),
      h('div',{className:'ls-reading'},
        h('div',null,h('output',{id:'lz-reading-width',htmlFor:'lz-width-range'},`${readingWidth} px`),
          button(tr('resetWidth'),()=>changeReadingWidth(DEFAULT_EDITOR_WIDTH,true),{className:'ls-link','aria-label':tr('resetWidth'),disabled:readingWidth===DEFAULT_EDITOR_WIDTH})),
        h('input',{id:'lz-width-range',type:'range','aria-label':tr('readingWidth'),'aria-valuetext':`${readingWidth} px`,
          min:MIN_EDITOR_WIDTH,max:MAX_EDITOR_WIDTH,step:10,value:readingWidth,onChange:e=>changeReadingWidth(Number(e.target.value),true)})))
    const fontPicker=browsing?h('div',{className:'ls-fonts',role:'dialog','aria-label':tr('fontGroups')},
      h('div',{className:'ls-font-tools'},h('h3',null,tr('font')),
        h('input',{type:'search','aria-label':tr('fontSearch'),placeholder:tr('fontSearch'),value:search,onChange:e=>setSearch(e.target.value),autoFocus:true}),
        button('×',()=>setBrowsing(false),{'aria-label':tr('close')})),
      h('div',{className:'ls-font-list'},options.length?options.map(({group,ids})=>h('section',{key:group},
        h('h4',null,tr(group)),ids.map(id=>button([h('span',{key:'a'},id==='theme'?tr('follow'):labels[id]?.[0]||id),
          h('span',{key:'b'},id==='theme'?tr('follow'):id==='system'?tr('system'):labels[id]?.[1]||id),
          h('span',{key:'p',style:{fontFamily:sampleFont(id,prefs)}},tr((labels[id]?.[0]||id).match(/[\u3400-\u9fff]/)?(id==='theme'||id==='system'?'sample':'fontDelimiters'):id==='mono'||id==='zhMono'?'fontEnglishPreview':'sample')),
        ],()=>select(id),{key:id,className:'ls-font-option','aria-pressed':id===font,'aria-label':id==='theme'?tr('follow'):labels[id]?.[0]||id,'data-font':id}
        )))):h('p',{className:'ls-note'},tr('noFonts'))),
      h('footer',{className:'ls-font-footer'},h('span',null,`${fontChoices.length} ${tr('fontFamilies')}`),h('span',null,tr('fontPreviewHint')))):null
    return h('div',{className:'ls-body','data-font':font},
      h('section',null,h('h3',{className:'ls-label'},tr('theme')),
        h('div',{className:'lz-skin-list',role:'group','aria-label':tr('theme')},swatches)),
      h('div',{className:'ls-row'},h('span',{className:'ls-label'},tr('font')),
        button(`${font==='theme'?tr('follow'):labels[font]?.[0]||font} ▾`,()=>setBrowsing(!browsing),
          {className:'ls-picker','aria-label':tr('font'),'aria-haspopup':'dialog','aria-expanded':browsing})),
      fontPicker,spinner,readingWidth!==undefined?widthControl:null)
  }

  const useConfiguration=createModelPreferences(React,api,tr)

  function Settings({prefs,change,persisted,onClose,onModelSaved,readingWidth,changeReadingWidth,onResetAppearance}) {
    const dialog=useRef(null)
    const [page,setPage]=useState('display')
    const [discard,setDiscard]=useState(false)
    const [dialogOpen,setDialogOpen]=useState(0)
    const models=useConfiguration(onModelSaved)
    const {dirty,saving}=models
    const dismiss=()=>{dialog.current?.close();onClose()}
    const close=()=>{if(!saving)dirty?setDiscard(true):dismiss()}
    useEffect(()=>{
      const node=dialog.current
      const open=()=>{setDialogOpen(n=>n+1);node.showModal()}
      node.addEventListener('close',open)
      node.showModal()
      return ()=>{node.removeEventListener('close',open);node.close()}
    },[])
    return h('dialog',{className:'lz-settings',ref:dialog,'aria-label':tr('title'),'data-page':page,
      onCancel:e=>{e.preventDefault();if(discard)setDiscard(false);else close()},
      onClick:e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}}},
      h('style',null,SETTINGS_CSS),
      h('header',{className:'ls-head'},h('h2',null,tr('title')),button('×',close,{className:'ls-close','aria-label':tr('close'),disabled:saving})),
      h('div',{className:'ls-nav',role:'group','aria-label':tr('sections')},['display','models'].map(id=>button(tr(id),()=>{
        setPage(id);setDiscard(false);if(id==='models')models.read()
      },{key:id,'aria-pressed':page===id,'data-dirty':id==='models'&&dirty,disabled:saving}))),
      page==='display'?h(Appearance,{key:`display-${dialogOpen}`,prefs,change,readingWidth,changeReadingWidth}):models.body,
      discard ? h('footer',{className:'ls-foot'},h('span',{role:'alert'},tr('discard')),button(tr('keep'),()=>setDiscard(false)),button(tr('discardYes'),dismiss,{className:'ls-save'})) :
        page==='display'?h('footer',{className:'ls-foot'},h('span',{role:persisted?'status':'alert'},tr(persisted?'instant':'volatile')),
          button(tr('reset'),onResetAppearance||(()=>change({skin:DEFAULT_SKIN,font:'theme',size:DEFAULT_SIZE})),{className:'ls-link'})):
        models.footer)
  }
  return {Settings,Appearance}
}

import { UI_FONTS } from './appearance.js'

// Keep a small default list; the font picker groups the full set by purpose.
export const FONT_GROUPS = [
  ['system','theme','system','OPPO Sans 4.0','yahei','PingFang SC','Noto Sans SC','DengXian','SimHei','Microsoft JhengHei','Yu Gothic'],
  ['zhSerif','Noto Serif SC','SimSun','KaiTi','FangSong','STKaiti','STFangsong','STXingkai','STLiti'],
  ['zhHand','LXGWWenKaiScreen'],['zhMono','LXGWWenKaiMonoScreen','Maple Mono NF CN'],
  ['mono','JetBrains Mono'],['latinSerif','Georgia','Cambria','Palatino'],['handwritten','Segoe Print','Lucida Handwriting'],
].map(([group,...ids])=>({group,ids:ids.filter(id=>Object.hasOwn(UI_FONTS,id))})).filter(group=>group.ids.length)

export const FONT_LABELS = {
  KaiTi:['楷体','KaiTi'],'PingFang SC':['苹方','PingFang SC'],'Noto Serif SC':['思源宋体 · Noto Serif SC','Noto Serif SC'],
  'Noto Sans SC':['思源黑体 · Noto Sans SC','Noto Sans SC'],
  DengXian:['等线','DengXian'],SimHei:['黑体','SimHei'],'Microsoft JhengHei':['微软雅黑 · 繁体中文','Microsoft JhengHei'],
  FangSong:['仿宋','FangSong'],LXGWWenKaiScreen:['霞鹜文楷','LXGW WenKai'],
  LXGWWenKaiMonoScreen:['霞鹜文楷等宽','LXGW WenKai Mono'],
  STKaiti:['华文楷体','STKaiti'],STFangsong:['华文仿宋','STFangsong'],STXingkai:['华文行楷','STXingkai'],STLiti:['华文隶书','STLiti'],
  'Maple Mono NF CN':['Maple Mono NF CN','Maple Mono NF CN'],'JetBrains Mono':['JetBrains Mono','JetBrains Mono'],
  Georgia:['Georgia','Georgia'],Cambria:['Cambria','Cambria'],Palatino:['Palatino Linotype','Palatino Linotype'],
  'Segoe Print':['Segoe Print','Segoe Print'],'Lucida Handwriting':['Lucida Handwriting','Lucida Handwriting'],'Yu Gothic':['Yu Gothic','Yu Gothic'],
}

export function filterFontGroups(query,language='zh') {
  const needle=String(query||'').trim().toLocaleLowerCase()
  return FONT_GROUPS.map(({group,ids})=>({group,ids:ids.filter(id=>
    !needle || id.toLocaleLowerCase().includes(needle) || language==='zh'&&(FONT_LABELS[id]?.[0]||id).toLocaleLowerCase().includes(needle),
  )})).filter(group=>group.ids.length)
}

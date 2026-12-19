// 落纸 v2 设计系统（design tokens）。
//
// 这是「风格待选」问题的解法：界面代码只引用语义 token，
// 不写死任何颜色。换风格 = 换一套 token 映射，六个皮肤
// （A 书房 / B 画布 / C 无界面 / D macOS / E 玉青 / F 暖白）
// 在这里各给一份值。默认 skin 由 DSH localStorage 记忆，
// 上线前把选定皮肤设为 default 即可，界面代码一行不改。
//
// 结构遵循 apple-design-skill 的双层模型（liquid-glass.md）：
//   内容层（--lz-bg*）不透明、无模糊；
//   功能层（--lz-glass*）玻璃，只用于侧栏/工具栏/浮层。
// 亮度自适应：每个皮肤给 light/dark 两组值，由
// prefers-color-scheme 自动切换，不提供 app 内开关（dark-mode.md）。

export const SKIN_IDS = ['study', 'atelier', 'frameless', 'daylight', 'jade', 'warm']

export const DEFAULT_SKIN = 'jade'

/** 皮肤元信息：给设置页与切换 UI 用。 */
export const SKINS = {
  study: { id: 'study', label: '书房', en: 'Study', dark: false, note: '米白宣纸 + 深墨 + 朱砂' },
  atelier: { id: 'atelier', label: '画布', en: 'Atelier', dark: true, note: '深夜蓝黑 + 蓝紫渐变' },
  frameless: { id: 'frameless', label: '无界面', en: 'Frameless', dark: false, note: '纯白无卡片，⌘K 驱动' },
  daylight: { id: 'daylight', label: 'macOS 白昼', en: 'Daylight', dark: false, note: '系统蓝 + 检查器布局' },
  jade: { id: 'jade', label: '玉青', en: 'Jade', dark: false, note: '青玉主色 + 东方气质' },
  warm: { id: 'warm', label: '暖白', en: 'Warm Paper', dark: false, note: '暖米底 + 深棕' },
}

/** 每个皮肤的 token 值（light / dark 两组）。 */
export const SKIN_TOKENS = {
  // ---- A 书房 ----
  study: {
    light: {
      bg: '#f5f1e8', bgCell: '#faf7f0', bgSunken: '#efe9dc',
      label: '#1f1b16', label2: '#4a443a', label3: '#8a8172',
      accent: '#a63c2f', accentText: '#8f3529', accentSoft: 'rgba(166,60,47,.08)',
      fill: 'rgba(31,27,22,.08)', fill2: 'rgba(31,27,22,.05)',
      separator: 'rgba(31,27,22,.14)', separatorSoft: 'rgba(31,27,22,.07)',
      glass: 'rgba(245,241,232,.9)', glassBorder: 'rgba(31,27,22,.12)',
      shadow: '0 1px 3px rgba(31,27,22,.08)',
      radius: '6px', radiusLarge: '10px',
      contentFont: '"Noto Serif SC",Georgia,serif', uiFont: '"OPPO Sans 4.0","PingFang SC","Microsoft YaHei",sans-serif',
      contentSize: '17px', lineHeight: '2.0',
    },
    dark: {
      bg: '#171410', bgCell: '#1e1a15', bgSunken: '#120f0b',
      label: '#ece5d8', label2: '#b8ae9d', label3: '#7a7161',
      accent: '#d4776a', accentText: '#e08a7d', accentSoft: 'rgba(212,119,106,.12)',
      fill: 'rgba(236,229,216,.08)', fill2: 'rgba(236,229,216,.05)',
      separator: 'rgba(236,229,216,.16)', separatorSoft: 'rgba(236,229,216,.08)',
      glass: 'rgba(30,26,21,.86)', glassBorder: 'rgba(236,229,216,.1)',
      shadow: '0 2px 10px rgba(0,0,0,.4)',
      radius: '6px', radiusLarge: '10px',
      contentFont: '"Noto Serif SC",Georgia,serif', uiFont: '"OPPO Sans 4.0","PingFang SC","Microsoft YaHei",sans-serif',
      contentSize: '17px', lineHeight: '2.0',
    },
  },
  // ---- B 画布 ----
  atelier: {
    light: {
      bg: '#eef1f7', bgCell: '#ffffff', bgSunken: '#e4e9f4',
      label: '#171c2b', label2: '#4c556e', label3: '#8b93ab',
      accent: '#4f7df4', accentText: '#3a64d8', accentSoft: 'rgba(79,125,244,.12)',
      fill: 'rgba(23,28,43,.08)', fill2: 'rgba(23,28,43,.05)',
      separator: 'rgba(23,28,43,.14)', separatorSoft: 'rgba(23,28,43,.06)',
      glass: 'rgba(255,255,255,.8)', glassBorder: 'rgba(23,28,43,.1)',
      shadow: '0 8px 30px rgba(31,45,90,.12)',
      radius: '14px', radiusLarge: '18px',
      contentFont: '"OPPO Sans 4.0","PingFang SC",sans-serif', uiFont: '"OPPO Sans 4.0","PingFang SC",sans-serif',
      contentSize: '15.5px', lineHeight: '1.95',
    },
    dark: {
      bg: '#0d0f14', bgCell: '#151922', bgSunken: '#0a0c10',
      label: '#e7ebf3', label2: '#a9b3c9', label3: '#5b6479',
      accent: '#5b8def', accentText: '#7da4f7', accentSoft: 'rgba(91,141,239,.16)',
      fill: 'rgba(231,235,243,.08)', fill2: 'rgba(231,235,243,.05)',
      separator: 'rgba(122,134,166,.16)', separatorSoft: 'rgba(122,134,166,.08)',
      glass: 'rgba(21,25,34,.8)', glassBorder: 'rgba(231,235,243,.08)',
      shadow: '0 16px 50px rgba(0,0,0,.45)',
      radius: '14px', radiusLarge: '18px',
      contentFont: '"OPPO Sans 4.0","PingFang SC",sans-serif', uiFont: '"OPPO Sans 4.0","PingFang SC",sans-serif',
      contentSize: '15.5px', lineHeight: '1.95',
    },
  },
  // ---- C 无界面 ----
  frameless: {
    light: {
      bg: '#fdfdfc', bgCell: '#fdfdfc', bgSunken: '#f6f6f4',
      label: '#191919', label2: '#424242', label3: '#8a8a86',
      accent: '#191919', accentText: '#191919', accentSoft: 'rgba(25,25,25,.06)',
      fill: 'rgba(25,25,25,.08)', fill2: 'rgba(25,25,25,.05)',
      separator: '#e7e7e2', separatorSoft: '#efefec',
      glass: 'rgba(253,253,252,.92)', glassBorder: 'rgba(25,25,25,.08)',
      shadow: '0 1px 2px rgba(25,25,25,.05)',
      radius: '6px', radiusLarge: '8px',
      contentFont: '"Noto Serif SC",Georgia,serif', uiFont: '"OPPO Sans 4.0","PingFang SC",sans-serif',
      contentSize: '16px', lineHeight: '2.1',
    },
    dark: {
      bg: '#0c0c0c', bgCell: '#0c0c0c', bgSunken: '#131313',
      label: '#f2f2f0', label2: '#b9b9b6', label3: '#6e6e6a',
      accent: '#f2f2f0', accentText: '#f2f2f0', accentSoft: 'rgba(242,242,240,.08)',
      fill: 'rgba(242,242,240,.1)', fill2: 'rgba(242,242,240,.06)',
      separator: '#262626', separatorSoft: '#1c1c1c',
      glass: 'rgba(12,12,12,.9)', glassBorder: 'rgba(242,242,240,.08)',
      shadow: '0 1px 2px rgba(0,0,0,.5)',
      radius: '6px', radiusLarge: '8px',
      contentFont: '"Noto Serif SC",Georgia,serif', uiFont: '"OPPO Sans 4.0","PingFang SC",sans-serif',
      contentSize: '16px', lineHeight: '2.1',
    },
  },
  // ---- D macOS 白昼 ----
  daylight: {
    light: {
      bg: '#f2f2f7', bgCell: '#ffffff', bgSunken: '#e9e9ef',
      label: '#000000', label2: 'rgba(60,60,67,.73)', label3: 'rgba(60,60,67,.32)',
      accent: '#007aff', accentText: '#0062cc', accentSoft: 'rgba(0,122,255,.1)',
      fill: 'rgba(120,120,128,.2)', fill2: 'rgba(118,118,128,.12)',
      separator: 'rgba(60,60,67,.18)', separatorSoft: 'rgba(60,60,67,.09)',
      glass: 'rgba(255,255,255,.72)', glassBorder: 'rgba(255,255,255,.65)',
      shadow: '0 1px 3px rgba(0,0,0,.08)',
      radius: '10px', radiusLarge: '14px',
      contentFont: 'ui-serif,"New York",Georgia,"Noto Serif SC",serif', uiFont: '-apple-system,"Segoe UI","OPPO Sans 4.0","PingFang SC",sans-serif',
      contentSize: '17px', lineHeight: '1.95',
    },
    dark: {
      bg: '#000000', bgCell: '#1c1c1e', bgSunken: '#0a0a0c',
      label: '#ffffff', label2: 'rgba(235,235,245,.6)', label3: 'rgba(235,235,245,.3)',
      accent: '#0a84ff', accentText: '#3f9eff', accentSoft: 'rgba(10,132,255,.16)',
      fill: 'rgba(120,120,128,.36)', fill2: 'rgba(118,118,128,.24)',
      separator: 'rgba(84,84,88,.6)', separatorSoft: 'rgba(84,84,88,.3)',
      glass: 'rgba(28,28,30,.66)', glassBorder: 'rgba(255,255,255,.1)',
      shadow: '0 2px 12px rgba(0,0,0,.5)',
      radius: '10px', radiusLarge: '14px',
      contentFont: 'ui-serif,"New York",Georgia,"Noto Serif SC",serif', uiFont: '-apple-system,"Segoe UI","OPPO Sans 4.0","PingFang SC",sans-serif',
      contentSize: '17px', lineHeight: '1.95',
    },
  },
  // ---- E 玉青 ----
  jade: {
    light: {
      // stringers 式精修：背景加一丝青调暖白，分隔线更轻（0.12/0.06），
      // 阴影近乎无（0 1px 4px），圆角放软（12/18），正文行高升到 2.05。
      bg: '#eef2ef', bgCell: '#fbfdfb', bgSunken: '#e6ebe7',
      label: '#12291f', label2: 'rgba(30,58,47,.68)', label3: 'rgba(30,58,47,.38)',
      accent: '#0c7a5e', accentText: '#0a6b52', accentSoft: 'rgba(12,122,94,.08)',
      fill: 'rgba(70,110,95,.16)', fill2: 'rgba(70,110,95,.09)',
      separator: 'rgba(30,58,47,.12)', separatorSoft: 'rgba(30,58,47,.06)',
      glass: 'rgba(251,253,251,.82)', glassBorder: 'rgba(255,255,255,.75)',
      shadow: '0 1px 4px rgba(30,58,47,.06)',
      radius: '12px', radiusLarge: '18px',
      contentFont: '"Noto Serif SC",ui-serif,Georgia,serif', uiFont: '-apple-system,"Segoe UI","OPPO Sans 4.0","PingFang SC",sans-serif',
      contentSize: '16.5px', lineHeight: '2.05',
    },
    dark: {
      // 深色走「夜灯玉」：底色近墨、面板抬一档、边框低到 0.16/0.08。
      bg: '#060d0a', bgCell: '#0e1613', bgSunken: '#040806',
      label: '#edf4ef', label2: 'rgba(224,238,231,.6)', label3: 'rgba(224,238,231,.34)',
      accent: '#22b28a', accentText: '#4cc79e', accentSoft: 'rgba(34,178,138,.12)',
      fill: 'rgba(120,160,142,.26)', fill2: 'rgba(120,160,142,.16)',
      separator: 'rgba(160,190,175,.16)', separatorSoft: 'rgba(160,190,175,.08)',
      glass: 'rgba(14,22,19,.74)', glassBorder: 'rgba(255,255,255,.08)',
      shadow: '0 2px 14px rgba(0,0,0,.42)',
      radius: '12px', radiusLarge: '18px',
      contentFont: '"Noto Serif SC",ui-serif,Georgia,serif', uiFont: '-apple-system,"Segoe UI","OPPO Sans 4.0","PingFang SC",sans-serif',
      contentSize: '16.5px', lineHeight: '2.05',
    },
  },
  // ---- F 暖白 ----
  warm: {
    light: {
      bg: '#f4f1ea', bgCell: '#faf8f3', bgSunken: '#ece7dc',
      label: '#221c14', label2: 'rgba(62,52,38,.7)', label3: 'rgba(62,52,38,.36)',
      accent: '#8a5a24', accentText: '#8a5a24', accentSoft: 'rgba(138,90,36,.09)',
      fill: 'rgba(122,102,72,.2)', fill2: 'rgba(122,102,72,.11)',
      separator: 'rgba(62,52,38,.15)', separatorSoft: 'rgba(62,52,38,.08)',
      glass: 'rgba(250,248,243,.78)', glassBorder: 'rgba(255,255,255,.6)',
      shadow: '0 2px 10px rgba(62,52,38,.08)',
      radius: '10px', radiusLarge: '14px',
      contentFont: '"Noto Serif SC",ui-serif,Georgia,serif', uiFont: '-apple-system,"Segoe UI","OPPO Sans 4.0","PingFang SC",sans-serif',
      contentSize: '17px', lineHeight: '2.05',
    },
    dark: {
      bg: '#0e0c08', bgCell: '#161310', bgSunken: '#090806',
      label: '#f3eee3', label2: 'rgba(238,230,215,.6)', label3: 'rgba(238,230,215,.3)',
      accent: '#d19a54', accentText: '#d8a863', accentSoft: 'rgba(209,154,84,.12)',
      fill: 'rgba(200,180,150,.3)', fill2: 'rgba(200,180,150,.16)',
      separator: 'rgba(190,175,150,.2)', separatorSoft: 'rgba(190,175,150,.1)',
      glass: 'rgba(22,19,16,.7)', glassBorder: 'rgba(255,255,255,.08)',
      shadow: '0 4px 18px rgba(0,0,0,.5)',
      radius: '10px', radiusLarge: '14px',
      contentFont: '"Noto Serif SC",ui-serif,Georgia,serif', uiFont: '-apple-system,"Segoe UI","OPPO Sans 4.0","PingFang SC",sans-serif',
      contentSize: '17px', lineHeight: '2.05',
    },
  },
}

/**
 * 取一套皮肤 token。
 * @param {string} skinId - SKIN_IDS 之一，未知值回落默认。
 * @param {'light'|'dark'|'auto'} [mode] - 亮度模式，auto 按系统。
 * @returns {{values: object, skin: object, mode: 'light'|'dark'}} 解析后的 token。
 */
export function resolveSkin(skinId, mode = 'auto') {
  const id = SKIN_IDS.includes(skinId) ? skinId : DEFAULT_SKIN
  const scheme = mode === 'auto'
    ? (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : (mode === 'dark' ? 'dark' : 'light')
  return { values: SKIN_TOKENS[id][scheme], skin: SKINS[id], mode: scheme }
}

/**
 * 把 token 注入为 CSS 自定义属性（挂在给定元素或 :root 上）。
 * 界面代码从此只用 var(--lz-*)。
 */
export function applySkinTokens(target, skinId, mode = 'auto') {
  const host = target || (typeof document !== 'undefined' ? document.documentElement : null)
  if (!host) return { values: null, skin: null, mode: mode }
  const { values, skin, mode: resolved } = resolveSkin(skinId, mode)
  for (const [key, value] of Object.entries(values)) {
    // 驼峰转 kebab：bgCell → bg-cell
    const cssName = '--lz-' + key.replace(/([a-z])([A-Z0-9])/g, '$1-$2').toLowerCase()
    host.style.setProperty(cssName, value)
    if (key === 'accentText') host.style.setProperty('--lz-content-accent', value)
  }
  host.style.setProperty('--lz-error-text', resolved === 'dark' ? '#ff9f95' : '#ad3025')
  host.style.setProperty('color-scheme', resolved)
  host.dataset.lzSkin = skin.id
  host.dataset.lzMode = resolved
  return { values, skin, mode: resolved }
}

/** 皮肤切换的 CSS 变量清单（文档与检查用）。 */
export const TOKEN_NAMES = Object.keys(SKIN_TOKENS[DEFAULT_SKIN].light)

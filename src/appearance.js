import { applySkinTokens, DEFAULT_SKIN, SKIN_IDS } from './design-tokens.js'

export const UI_FONTS = {
  theme: '',
  system: 'system-ui, sans-serif',
  'OPPO Sans 4.0': '"OPPO Sans 4.0", "OPPO Sans", sans-serif',
  yahei: '"Microsoft YaHei", sans-serif',
  'PingFang SC': '"PingFang SC", sans-serif',
  DengXian: '"DengXian", "Noto Sans SC", sans-serif',
  'Noto Sans SC': '"Noto Sans SC", "Source Han Sans SC", sans-serif',
  SimHei: 'SimHei, "Noto Sans SC", sans-serif',
  'Microsoft JhengHei': '"Microsoft JhengHei", "Noto Sans SC", sans-serif',
  'Noto Serif SC': '"Noto Serif SC", "Source Han Serif SC", serif',
  SimSun: 'SimSun, serif',
  KaiTi: 'KaiTi, STKaiti, serif',
  FangSong: 'FangSong, STFangsong, "Noto Serif SC", serif',
  STKaiti: 'STKaiti, "Noto Serif SC", serif',
  STFangsong: 'STFangsong, FangSong, "Noto Serif SC", serif',
  STXingkai: 'STXingkai, KaiTi, serif',
  STLiti: 'STLiti, SimSun, serif',
  LXGWWenKaiScreen: '"LXGW WenKai Screen", "霞鹜文楷 屏幕阅读版", "Noto Serif SC", serif',
  LXGWWenKaiMonoScreen: '"LXGW WenKai Mono Screen", "霞鹜文楷等宽 屏幕阅读版", "Noto Sans SC", ui-monospace, monospace',
  'Maple Mono NF CN': '"Maple Mono NF CN", "Noto Sans SC", ui-monospace, monospace',
  'JetBrains Mono': '"JetBrains Mono", "Noto Sans SC", ui-monospace, monospace',
  Georgia: 'Georgia, "Noto Serif SC", serif',
  Cambria: 'Cambria, "Noto Serif SC", serif',
  Palatino: '"Palatino Linotype", Palatino, "Noto Serif SC", serif',
  'Segoe Print': '"Segoe Print", "Noto Sans SC", cursive',
  'Lucida Handwriting': '"Lucida Handwriting", "Noto Sans SC", cursive',
  'Yu Gothic': '"Yu Gothic", "Noto Sans SC", sans-serif',
}
export const DEFAULT_SIZE = 14
export const MIN_SIZE = 12
export const MAX_SIZE = 20
export const DEFAULT_EDITOR_WIDTH = 700
export const MIN_EDITOR_WIDTH = 520
export const MAX_EDITOR_WIDTH = 1440
const SKIN_KEY = 'luozhi.skin'
const TYPE_KEY = 'luozhi.uiType'

export function editorWidth(value) {
  return typeof value==='number' && Number.isFinite(value)
    ? Math.round(Math.min(MAX_EDITOR_WIDTH,Math.max(MIN_EDITOR_WIDTH,value))) : DEFAULT_EDITOR_WIDTH
}

export function readEditorWidth(storage) {
  try {
    const value=Number(storage?.getItem('luozhi.width'))
    return Number.isFinite(value)&&value>0?editorWidth(value):DEFAULT_EDITOR_WIDTH
  } catch { return DEFAULT_EDITOR_WIDTH }
}

function typography(value) {
  const {font,size}=value||{}
  return {
    font: typeof font === 'string' && Object.hasOwn(UI_FONTS, font) ? font : 'theme',
    size: Number.isInteger(size) && size >= MIN_SIZE && size <= MAX_SIZE ? size : DEFAULT_SIZE,
  }
}

export function readStoredSkin(storage) {
  try {
    const id = storage?.getItem(SKIN_KEY)
    if (SKIN_IDS.includes(id)) return id
  } catch { /* Private browsing. */ }
  return DEFAULT_SKIN
}

export function writeStoredSkin(storage, id) {
  if (!storage || !SKIN_IDS.includes(id)) return false
  try { storage.setItem(SKIN_KEY, id); return true } catch { return false }
}

export function readAppearance(storage) {
  let type
  try { type = JSON.parse(storage?.getItem(TYPE_KEY)) } catch { /* Use defaults. */ }
  return {skin:readStoredSkin(storage), ...typography(type || {})}
}

export function storeAppearance(storage, prefs) {
  if (!writeStoredSkin(storage, prefs.skin)) return false
  try { storage.setItem(TYPE_KEY, JSON.stringify(typography(prefs))); return true } catch { return false }
}

export function applyAppearance(root, prefs, mode='auto') {
  const {font,size} = typography(prefs)
  const {values} = applySkinTokens(root, prefs.skin, mode)
  const chosenFont = UI_FONTS[font] || values.uiFont
  root.style.setProperty('--lz-ui-font', chosenFont)
  // "跟随皮肤" keeps each skin's distinct reading face; an explicit choice
  // applies to both the interface and the content typography.
  root.style.setProperty('--lz-content-font', font === 'theme' ? values.contentFont : chosenFont)
  root.style.setProperty('--lz-ui-size', `${size}px`)
  root.style.setProperty('--lz-ui-scale', String(size / DEFAULT_SIZE))
  root.style.setProperty('--lz-editor-width', `${editorWidth(prefs.editorWidth)}px`)
  root.dataset.uiFont = font
}

// Convert only fixed UI type sizes, once per module. Layout pixels, SVG text,
// editor typography, and file exports keep their own units and line breaks.
export function uiStyles(css) {
  return css.replace(/font-size:\s*(\d+(?:\.\d+)?)px\b/g, 'font-size:calc($1px * var(--lz-ui-scale,1))')
}

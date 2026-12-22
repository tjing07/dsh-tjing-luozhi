// The briefing studio reuses the deck workbench shell (rail, steps, fields) and
// adds block-editor pieces on top.
import { DECK_CSS } from './deck-css.js'
import { uiStyles } from '../appearance.js'

export const REPORT_CSS = DECK_CSS + uiStyles(`
.lz-deck .lr-doc{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--rule);border-radius:var(--small);background:var(--surface)}
.lz-deck .lr-block{border:1px solid var(--rule);border-radius:var(--small);padding:12px;display:flex;flex-direction:column;gap:10px;background:var(--surface)}
.lz-deck .lr-block-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.lz-deck .lr-type{font-size:12px;font-weight:650;color:var(--muted)}
.lz-deck .lr-grid{display:grid;gap:8px;min-width:0}
.lz-deck .lr-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;align-items:start}
.lz-deck .lr-item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:start}
.lz-deck .lr-table{display:grid;gap:4px;overflow-x:auto;padding-bottom:4px}
.lz-deck .lr-table input{min-width:110px;padding:6px 8px;font-size:13px}
.lz-deck .lr-add{display:flex;flex-wrap:wrap;gap:6px}
.lz-deck .lr-add button{font-size:12px;padding:5px 9px;min-height:30px}
.lz-deck .lr-check{display:flex;align-items:center;gap:6px}
.lz-deck .lr-check input{width:auto;min-height:0}
.lz-deck .lr-preview{flex:1;min-height:320px;display:flex;background:#fff}
.lz-deck .lr-frame{flex:1;width:100%;border:0;background:#fff}
.lz-deck .lr-index-add{margin-top:4px}
`)

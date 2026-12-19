// The layout tracks the panel, not the viewport: DSH sidebars can resize it.
import { uiStyles } from '../appearance.js'

export const DECK_CSS = uiStyles(`
.lz-deck{container:lzdeck/size;min-width:0;min-height:0;flex:1;display:flex;flex-direction:column;overflow:hidden;isolation:isolate;
  --surface:var(--lz-bg-cell,var(--dsw-alias-bg-base));--raised:var(--lz-bg,var(--dsw-alias-bg-layer-1));--rule:var(--lz-separator,var(--dsw-alias-border-l1));
  --ink:var(--lz-label,var(--dsw-alias-label-primary));--muted:color-mix(in srgb,var(--ink) 68%,var(--surface));--action:var(--lz-accent-text,var(--dsw-alias-brand-primary));
  --on-action:var(--surface);--tint:var(--lz-accent-soft,var(--dsw-alias-bg-layer-2));--corner:var(--lz-radius-large,16px);--small:var(--lz-radius,10px);
  color:var(--ink);background:var(--surface);font:400 var(--lz-ui-size,14px)/1.5 var(--lz-ui-font,system-ui);text-align:left}
.lz-deck :is(button,select,textarea,input){font:inherit;color:inherit;min-width:0;margin:0;box-sizing:border-box;letter-spacing:normal}
.lz-deck :is(button,select){cursor:pointer}
.lz-deck button{appearance:none;background:none;border:0;border-radius:var(--small);display:inline-flex;align-items:center;justify-content:center;gap:7px;line-height:1.25;min-height:36px;padding:8px 12px;transition:background .14s,color .14s;white-space:nowrap;font-size:13px;font-weight:550}
.lz-deck button:disabled{cursor:default;opacity:.45}
.lz-deck button:not(:disabled):hover{background:var(--tint);color:var(--action)}
.lz-deck :is(button,textarea,input,select,a):focus-visible{outline:2px solid var(--action);outline-offset:3px}
.lz-deck button.ld-primary{background:var(--action);color:var(--on-action);padding:10px 18px;min-height:40px;box-shadow:var(--lz-shadow)}
.lz-deck button.ld-primary:not(:disabled):hover{color:var(--on-action);background:color-mix(in srgb,var(--action) 84%,var(--ink))}
.lz-deck button.ld-subtle{border:1px solid var(--rule);background:var(--surface)}
.lz-deck button.ld-link{color:var(--action);padding-inline:8px}
.lz-deck button.ld-tool{padding:7px;min-width:32px;min-height:32px}
.lz-deck :is(h1,h2,h3,p){margin:0;letter-spacing:normal;color:inherit}
.lz-deck :is(input,select,textarea){background:var(--surface);border:1px solid var(--rule);padding:8px 10px;line-height:1.45;border-radius:var(--small);width:100%;font-size:13px}
.lz-deck :is(input,textarea)::placeholder{opacity:1;color:var(--muted)}
.lz-deck textarea{resize:vertical;line-height:1.7}
.lz-deck select{min-height:max(38px,2.25em);text-overflow:ellipsis}
.lz-deck .ld-key{color:var(--muted);display:flex;align-items:center;gap:5px;font-size:12px;font-weight:550}
.lz-deck label.ld-field{display:flex;flex-direction:column;gap:6px;min-width:0}
.lz-deck .ld-line{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0}
.lz-deck .ld-between{justify-content:space-between}
.lz-deck .ld-small{font-size:12px;line-height:1.55;color:var(--muted);overflow-wrap:anywhere}
.lz-deck .ld-bar{display:flex;align-items:center;gap:12px;justify-content:space-between;min-height:57px;padding:10px 26px;border-bottom:1px solid var(--rule);flex:none}
.lz-deck .ld-mark{font-size:15px;display:flex;align-items:center;gap:9px;white-space:nowrap;font-weight:670}
.lz-deck .ld-mark svg{color:var(--action)}
.lz-deck .ld-steps{display:flex;gap:2px;align-items:center;background:var(--raised);padding:3px;border-radius:var(--small)}
.lz-deck .ld-steps button{min-height:28px;padding:4px 9px;font-size:12px;color:var(--muted)}
.lz-deck .ld-steps button[aria-current]{color:var(--action);font-weight:650;background:var(--surface);box-shadow:var(--lz-shadow)}
.lz-deck .ld-scroll{min-height:0;min-width:0;flex:1;overflow:auto;overscroll-behavior:contain}
.lz-deck .ld-setup{max-width:1030px;margin:0 auto;padding:clamp(22px,4cqw,55px) clamp(20px,4.6cqw,55px) 0;display:flex;flex-direction:column;gap:22px}
.lz-deck .ld-heading{font:650 clamp(24px,3.2cqw,34px)/1.38 var(--lz-content-font,inherit);letter-spacing:-.015em}
.lz-deck .ld-composer{box-shadow:0 7px 30px color-mix(in srgb,var(--ink) 5%,transparent);border-radius:var(--corner);border:1px solid var(--rule);background:var(--surface);overflow:hidden}
.lz-deck .ld-composer:focus-within{border-color:color-mix(in srgb,var(--action) 70%,transparent)}
.lz-deck textarea.ld-prompt{border:none;outline:0;display:block;font-size:16px;line-height:1.7;min-height:108px;padding:17px 20px 8px;border-radius:0;max-height:34vh}
.lz-deck .ld-compose-tools{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px 14px;flex-wrap:wrap}
.lz-deck .ld-source{display:flex;align-items:center;gap:8px;background:var(--raised);border-radius:var(--small);padding-left:12px;max-width:72%;min-width:0;color:var(--muted)}
.lz-deck .ld-source select{background:var(--raised);border:0;max-width:345px;padding-left:0;color:var(--ink)}
.lz-deck .ld-source svg{flex-shrink:0}
.lz-deck .ld-options{display:grid;grid-template-columns:1.12fr 1.62fr 1fr .8fr .9fr 1.14fr;gap:12px}
.lz-deck .ld-template-head{font-size:15px;font-weight:650}
.lz-deck .ld-designs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:15px;margin-top:12px}
.lz-deck .ld-designs button{flex-direction:column;align-items:stretch;gap:10px;padding:0;min-width:0;text-align:left;white-space:normal;border-radius:0}
.lz-deck .ld-designs button:hover:not(:disabled){background:none}
.lz-deck .ld-style-art{overflow:hidden;border-radius:calc(var(--small)*.8);width:100%;position:relative;outline:1px solid var(--rule);outline-offset:-1px}
.lz-deck .ld-designs button[aria-pressed=true] .ld-style-art,.lz-deck .ld-thumb[aria-current] .ld-style-art{outline:2px solid var(--action);outline-offset:3px}
.lz-deck .ld-designs button[aria-pressed=true] strong{color:var(--action)}
.lz-deck .ld-designs strong{font-size:14px;display:flex;align-items:center;gap:5px}
.lz-deck .ld-designs .ld-small{display:block;margin-top:2px}
.lz-deck .ld-visual{width:100%;aspect-ratio:16/9;display:block;height:auto;max-height:100%;border:0;overflow:hidden;direction:ltr;letter-spacing:0;line-height:normal}
.lz-deck .ld-visual text{letter-spacing:0;text-transform:none}
.lz-deck .ld-submit{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;border-top:1px solid var(--rule);padding:14px 0;position:sticky;bottom:0;background:var(--surface);z-index:1}
.lz-deck .ld-submit>.ld-small{flex:1;min-width:min(245px,100%)}
.lz-deck .ld-msg{padding:10px 14px;background:var(--tint);font-size:13px;overflow-wrap:anywhere;border-radius:var(--small)}
.lz-deck .ld-error{color:var(--dsw-alias-state-error-primary,var(--lz-error-text));border-inline-start:3px solid currentColor}
.lz-deck .ld-msg a{color:var(--action);font-weight:650;text-decoration:underline;cursor:pointer}
.lz-deck .ld-msg code{display:block;font-size:12px;white-space:normal;word-break:break-all;user-select:text;padding:4px 0;color:var(--muted)}
.lz-deck progress{width:100%;height:5px;accent-color:var(--action);display:block;margin:6px 0}
.lz-deck .ld-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px 20px;border-bottom:1px solid var(--rule)}
.lz-deck .ld-head h2{font-size:16px;font-weight:650}
.lz-deck .ld-head select{max-width:155px;width:auto}
.lz-deck .ld-work{flex:1;display:flex;flex-direction:column;min-height:0;min-width:0}
.lz-deck .ld-center{display:grid;grid-template-columns:clamp(195px,26cqw,285px) minmax(0,1fr);min-height:0;flex:1}
.lz-deck .ld-index{min-height:0;overflow:auto;background:var(--raised);padding:12px;display:flex;flex-direction:column;gap:6px;border-right:1px solid var(--rule)}
.lz-deck button.ld-index-row{flex:none;text-align:left;justify-content:start;align-items:start;white-space:normal;width:100%;gap:12px;padding:12px 10px;border:1px solid transparent}
.lz-deck .ld-index-row[aria-current]{background:var(--surface);border-color:var(--rule);box-shadow:var(--lz-shadow);color:var(--action)}
.lz-deck .ld-index-row .ld-no{font-weight:560;color:var(--action);font-variant-numeric:tabular-nums}
.lz-deck .ld-index-row strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:1.55;overflow:hidden;overflow-wrap:anywhere}
.lz-deck .ld-index-row small{display:block;font-size:11px;color:var(--muted);margin-top:4px}
.lz-deck .ld-fields{display:flex;flex-direction:column;gap:16px;padding:20px clamp(16px,3.2cqw,40px) 30px;max-width:850px;margin:auto}
.lz-deck .ld-edit-heading{font-size:16px;font-weight:650;display:flex;gap:10px;align-items:center}
.lz-deck .ld-edit-heading select{width:auto}
.lz-deck .ld-item{display:grid;grid-template-columns:minmax(105px,1fr) 2.5fr auto;gap:10px;align-items:center}
.lz-deck .ld-input-box{min-width:0;display:grid;gap:2px}
.lz-deck .ld-input-box small{text-align:right;font-size:11px;line-height:1.2}
.lz-deck .ld-input-box [aria-invalid=true]+small{color:var(--dsw-alias-state-error-primary,var(--lz-error-text));font-weight:700}
.lz-deck .ld-item input,.lz-deck .ld-item textarea{font-size:13px}
.lz-deck .ld-inline-preview{max-width:420px;width:100%;align-self:center;box-shadow:var(--lz-shadow)}
.lz-deck .ld-showroom{display:flex;flex-direction:column;min-height:0;flex:1;overflow:auto;background:var(--raised)}
.lz-deck .ld-stage{min-height:196px;flex:1;display:grid;place-items:center;padding:16px;container-type:size;min-width:0}
.lz-deck .ld-stage>.ld-visual{width:min(100cqw,177.777cqh);box-shadow:0 6px 25px color-mix(in srgb,var(--ink) 12%,transparent)}
.lz-deck .ld-stage-tools{display:flex;align-items:center;justify-content:center;gap:18px;padding-inline:12px;font-size:13px;font-variant-numeric:tabular-nums;flex-wrap:wrap}
.lz-deck .ld-strip{display:flex;gap:14px;align-items:start;padding:12px 22px;flex:none;overflow-x:auto;scrollbar-width:thin;background:var(--surface);border-top:1px solid var(--rule)}
.lz-deck .ld-strip button.ld-thumb{display:block;text-align:left;flex:none;width:112px;padding:0;white-space:normal;min-width:0;border-radius:0}
.lz-deck .ld-thumb span{display:block}
.lz-deck .ld-thumb small{font-size:11px;color:var(--muted);padding:6px 1px 0;display:block}
.lz-deck .ld-work>.ld-msg,.lz-deck>.ld-msg{margin:8px 16px;max-height:22vh;overflow:auto;flex:none}
@container lzdeck (max-width: 760px){
  .lz-deck .ld-options{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
  .lz-deck .ld-bar,.lz-deck .ld-head{padding:10px 14px}
  .lz-deck .ld-setup{gap:18px}.lz-deck .ld-index{padding:6px}.lz-deck .ld-center{grid-template-columns:165px minmax(0,1fr)}
  .lz-deck .ld-item{grid-template-columns:minmax(0,1fr) 38px;gap:5px}.lz-deck .ld-item .ld-input-box:first-child{grid-column:1/-1}
}
@container lzdeck (max-width: 580px){
  .lz-deck .ld-mark svg{display:none}
  .lz-deck .ld-options,.lz-deck .ld-designs{grid-template-columns:repeat(2,minmax(0,1fr))}
  .lz-deck .ld-source{max-width:100%;width:100%}.lz-deck .ld-compose-tools{padding:10px}
  .lz-deck .ld-center{display:flex;flex-direction:column}.lz-deck .ld-index{flex-direction:row;flex:none;max-height:114px;border-bottom:1px solid var(--rule);border-right:0}.lz-deck button.ld-index-row{width:150px}
  .lz-deck .ld-line,.lz-deck .ld-head,.lz-deck .ld-submit{gap:6px}.lz-deck .ld-bar{flex-wrap:wrap}
  .lz-deck .ld-head select{max-width:125px}.lz-deck .ld-fields{padding:14px}.lz-deck .ld-strip button.ld-thumb{width:88px}
  .lz-deck .ld-stage{min-height:160px;padding:8px}.lz-deck .ld-stage-tools{gap:6px}
  .lz-deck .ld-work{overflow:auto}.lz-deck .ld-showroom,.lz-deck .ld-center{min-height:300px}
}
.lz-deck:focus{outline:none}
.lz-deck[data-show=true] :is(.ld-head,.ld-strip,.ld-bar,.ld-msg){display:none}
.lz-deck[data-show=true] .ld-stage{padding:0}
.lz-deck .ld-form{scroll-padding-bottom:100px}
.lz-deck .ld-submit::before{content:'';position:absolute;inset:0 -8px;background:var(--surface);z-index:-1}
@container lzdeck (max-height: 670px){
  .lz-deck .ld-strip{display:none}
  .lz-deck .ld-head,.lz-deck .ld-bar{padding-block:7px;min-height:44px}
  .lz-deck .ld-stage{padding:6px 12px}
  .lz-deck .ld-setup{gap:15px;padding-top:14px}.lz-deck .ld-heading{font-size:24px}
  .lz-deck textarea.ld-prompt{min-height:62px;height:76px;padding-block:10px;font-size:14px}
  .lz-deck .ld-compose-tools{padding:6px 12px 10px}.lz-deck .ld-submit{padding:9px 0}
  .lz-deck .ld-visual{max-height:100%}.lz-deck .ld-fields{gap:10px;padding-block:14px}
}
@container lzdeck (max-height: 590px) and (min-width: 725px){
  .lz-deck .ld-setup{max-width:955px;padding:10px 22px 0;display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);gap:10px 24px}
  .lz-deck .ld-setup>.ld-line,.lz-deck .ld-setup>.ld-submit{grid-column:1/-1}
  .lz-deck .ld-setup>section{grid-row:2/4;grid-column:2;align-self:start}
  .lz-deck .ld-setup>.ld-msg{grid-column:1;grid-row:4}
  .lz-deck .ld-options{grid-template-columns:repeat(6,minmax(0,1fr));gap:7px 10px;grid-column:1;grid-row:3}
  .lz-deck .ld-options .ld-field{grid-column:span 2;gap:3px}
  .lz-deck .ld-options .ld-field:nth-child(2){grid-column:span 2}
  .lz-deck .ld-composer{grid-column:1;grid-row:2}.lz-deck .ld-source{max-width:78%}
  .lz-deck .ld-options :is(select,input),.lz-deck .ld-source select{height:33px;min-height:max(33px,2.1em);padding-block:5px}
  .lz-deck .ld-designs{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:8px}
  .lz-deck .ld-designs button{gap:5px}.lz-deck .ld-designs strong{font-size:12px}
  .lz-deck .ld-designs .ld-small{display:none}.lz-deck .ld-heading{font-size:22px}
  .lz-deck .ld-setup .ld-submit{margin-top:0;align-self:end;grid-row:5}
  .lz-deck .ld-setup>.ld-recent{grid-row:6;grid-column:1/-1}
}
.lz-deck .ld-mark{flex-shrink:0}
.lz-deck .ld-command{margin-left:auto;justify-content:flex-end}
.lz-deck .ld-save-state{font-size:12px;color:var(--muted)}
.lz-deck button.ld-title{display:block;max-width:36%;flex:1 1 auto;text-overflow:ellipsis;overflow:hidden;text-align:left;font-weight:600}
.lz-deck input.ld-name{max-width:36%;height:34px}
.lz-deck .ld-edit-heading span{color:var(--muted);font-variant-numeric:tabular-nums}
.lz-deck .ld-projects,.lz-deck .ld-revision{max-width:1140px;margin:auto;padding:clamp(18px,4cqw,48px)}
.lz-deck .ld-projects h2,.lz-deck .ld-revision h2{font-size:22px;font-weight:650}
.lz-deck .ld-projects input[type=search]{max-width:248px}
.lz-deck .ld-projects .ld-msg{margin-block:16px}
.lz-deck .ld-recent{padding:12px 0 40px}.lz-deck .ld-recent h2{font-size:16px}
.lz-deck .ld-project-grid{display:grid;gap:24px 18px;grid-template-columns:repeat(auto-fill,minmax(min(262px,100%),1fr));margin-top:18px}
.lz-deck .ld-project-grid article{min-width:0}
.lz-deck .ld-project-grid .ld-line{justify-content:space-between;gap:2px}
.lz-deck .ld-project-grid .ld-line button{font-size:12px;padding:4px 6px}
.lz-deck button.ld-project-card{display:flex;flex-direction:column;align-items:stretch;text-align:left;padding:0 0 8px;gap:4px;width:100%}
.lz-deck .ld-project-card .ld-style-art{display:block;margin-bottom:6px}
.lz-deck .ld-project-card strong{font-size:15px;text-overflow:ellipsis;overflow:hidden;line-height:1.7}
.lz-deck .ld-project-card:hover:not(:disabled){background:none}
.lz-deck .ld-project-card:hover .ld-style-art{outline:2px solid var(--action);outline-offset:3px}
.lz-deck .ld-paper,.lz-deck .ld-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:18px;color:var(--muted);background:var(--raised)}
.lz-deck .ld-paper{aspect-ratio:16/9}.lz-deck .ld-empty{margin-top:28px;min-height:210px;border-radius:var(--corner)}
.lz-deck .ld-practice{display:grid;min-height:0;flex:1;grid-template-columns:1.7fr minmax(270px,1fr)}
.lz-deck .ld-speaker{padding:22px;overflow:auto;min-height:0;white-space:pre-wrap;overflow-wrap:anywhere}
.lz-deck .ld-speaker h2{font-size:15px;color:var(--action)}
.lz-deck .ld-speaker p{font-size:clamp(16px,1.65cqw,21px);line-height:1.8;padding-block:14px 24px}
.lz-deck .ld-speaker .ld-small{padding-top:12px;border-top:1px solid var(--rule)}
.lz-deck .ld-rehearse strong{font-size:17px;font-variant-numeric:tabular-nums}
.lz-deck .ld-rehearse strong[data-over=true]{color:var(--dsw-alias-state-error-primary,var(--lz-error-text))}
.lz-deck[data-show=true]{position:fixed;inset:0;width:100%;height:100%;z-index:2147483002;background:var(--raised)}
.lz-deck .ld-projector{position:relative;display:grid;place-items:center;width:100%;height:100%;background:var(--raised)}
.lz-deck .ld-screen{width:min(100cqw,177.777cqh);cursor:pointer}
.lz-deck .ld-show-controls{position:absolute;bottom:12px;max-width:96%;display:flex;align-items:center;gap:12px;border:1px solid var(--rule);background:var(--surface);padding:4px 10px;border-radius:var(--corner);box-shadow:var(--lz-shadow);font-size:13px;transition:opacity .15s}
.lz-deck .ld-projector[data-controls=false] .ld-show-controls:not(:hover):not(:focus-within){opacity:0;pointer-events:none}
.lz-deck .ld-revision{display:flex;flex-direction:column;gap:16px}
.lz-deck .ld-revision .ld-line p{flex:1;min-width:min(245px,100%)}
.lz-deck .ld-compare-revision{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:20px}
.lz-deck .ld-revision-page{display:grid;align-content:start;gap:12px;min-width:0}
.lz-deck .ld-revision-page h3{font-size:14px;color:var(--muted)}
.lz-deck .ld-revision-page p{font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}
.lz-deck .ld-revision-page .ld-visual{border-radius:var(--small)}
.lz-deck .ld-stage-tools{gap:12px}
@container lzdeck (max-width: 700px){
  .lz-deck .ld-bar{gap:6px;flex-wrap:wrap}.lz-deck .ld-command{gap:3px}.lz-deck .ld-command button{padding-inline:6px}
  .lz-deck .ld-mark{font-size:13px}.lz-deck .ld-name,.lz-deck button.ld-title{order:3;max-width:59%}
  .lz-deck .ld-practice{display:flex;flex-direction:column;overflow:auto}.lz-deck .ld-practice .ld-showroom{min-height:220px;flex:1.15}
  .lz-deck .ld-practice .ld-speaker{flex:1;min-height:135px}.lz-deck .ld-show-controls .ld-small{display:none}
  .lz-deck .ld-stage-tools{gap:4px}.lz-deck .ld-stage-tools button{padding:5px}
}
@container lzdeck (max-height: 590px){
  .lz-deck .ld-bar{padding-block:4px;padding-inline:18px}
  .lz-deck .ld-head{padding:5px 16px}.lz-deck .ld-head button{min-height:34px;padding-block:6px}
  .lz-deck .ld-submit{gap:8px}.lz-deck .ld-submit .ld-small{min-width:min(175px,100%)}
}
@media (prefers-reduced-motion: reduce){.lz-deck button{transition:none}}
`)

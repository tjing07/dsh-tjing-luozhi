// A 960 × 540 point canvas (13⅓ × 7½ in). Preview, offline HTML and native
// PowerPoint share positions, line breaks and vector artwork. No model HTML.
export const DESIGNS = {
  orbit: { name: '深空轨道', caption: '科技 · 发布', bg: '#0A1632', ink: '#F5F9FF', sub: '#BAD1ED', accent: '#6BE4E1', soft: '#162B50', line: '#36567C', on: '#092944' },
  landscape: { name: '青山留白', caption: '人文 · 分享', bg: '#F3F3E9', ink: '#123E38', sub: '#47635D', accent: '#12695A', soft: '#E0E9DE', line: '#A8BFB4', on: '#F6FAF2', serif: true },
  imprint: { name: '赤陶年鉴', caption: '品牌 · 叙事', bg: '#FBF1DF', ink: '#38251D', sub: '#705046', accent: '#BC3F21', soft: '#F3DEC9', line: '#CAA48F', on: '#FFF2DE', serif: true },
  prism: { name: '棱镜提案', caption: '商业 · 汇报', bg: '#F1F3F6', ink: '#151826', sub: '#49546B', accent: '#4134BE', soft: '#E0E2F8', line: '#B3BAD2', on: '#FFFFFF' },
}
export const LAYOUTS = { cover: '封面', statement: '核心观点', columns: '并列要点', compare: '左右对比', process: '步骤流程', metric: '关键数字', closing: '行动收尾' }
export const LIMITS = { title: 30, subtitle: 64, label: 12, detail: 44, notes: 600 }
const counts = { cover: [0, 0], statement: [0, 0], columns: [2, 3], compare: [2, 2], process: [2, 3], metric: [1, 3], closing: [0, 0] }

// Treat edits, including tool input, as data. Do not accept raw SVG/CSS,
// filenames or URLs for rendering. No silent truncation on export.
export function checkedSlides(slides) {
  if (!Array.isArray(slides) || slides.length < 3 || slides.length > 12) throw new Error('请保留 3–12 页，包含封面和结尾。')
  return slides.map((s, i) => {
    const issue = message => { throw new Error(`第 ${i + 1} 页：${message}`) }
    const kind = s?.kind
    if (typeof kind !== 'string' || !Object.hasOwn(LAYOUTS, kind) || (i === 0) !== (kind === 'cover') || (i === slides.length - 1) !== (kind === 'closing')) issue('请检查版式顺序。')
    function field(value, name, required = false) {
      if (value != null && typeof value !== 'string') issue('文本格式不正确。')
      const clean = (value || '').replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/gu, '').trim()
      if (required && !clean) issue(name === 'title' ? '请填写标题。' : '请填写要点名称。')
      if ([...clean].length > LIMITS[name]) issue(`文字超出 ${LIMITS[name]} 字限制，请精简。`)
      return name === 'notes' ? clean : clean.replace(/\s+/gu, ' ')
    }
    const [min, max] = counts[kind]
    const items = s.items ?? []
    if (!Array.isArray(items) || items.length < min || items.length > max) issue(`「${LAYOUTS[kind]}」需要 ${min === max ? max : `${min}–${max}`} 个要点。`)
    return { kind, title: field(s.title, 'title', true), subtitle: field(s.subtitle, 'subtitle'), notes: field(s.notes, 'notes'), items: items.map(item => ({ label: field(item?.label, 'label', true), detail: field(item?.detail, 'detail') })) }
  })
}

const pad = n => String(n).padStart(2, '0')
const measure = str => Array.from(str).reduce((len, char) => len + (/[MW@%]/.test(char) ? 1 : /[A-Z]/.test(char) ? 0.8 : /[\x20-\x7e]/.test(char) ? 0.62 : 1.03), 0)
function wrap(text, limit) {
  const lines = []
  let current = ''
  const flush = () => { if (current.trim()) lines.push(current.trim()); current = '' }
  for (const token of text.match(/[A-Za-z0-9][A-Za-z0-9.\-/%]*|./gu) || []) {
    if (measure(current + token) > limit && !/^[，。！？、：；》）”]$/u.test(token)) flush()
    if (measure(token) > limit) {
      for (const c of token) {
        if (measure(current + c) > limit) flush()
        current += c
      }
    } else current += token
  }
  flush()
  // Balance short headlines, prefer a clause boundary, and avoid leaving one
  // orphaned CJK character on its own line. Never split an English word here.
  const tail = lines.slice(-2).join('')
  if (lines.length === 2 || (lines.length > 2 && !/[\x20-\x7e]/.test(tail) && measure(lines.at(-1)) < limit * .42)) {
    const chars = Array.from(lines.length === 2 ? text : tail)
    let best = Infinity
    for (let i=1; i<chars.length; i++) {
      if (/[\w\d]/.test(chars[i-1]) && /[\w\d]/.test(chars[i])) continue
      if (/^[，。！？、：；》）”]/u.test(chars[i]) || /[“《（]/u.test(chars[i-1])) continue
      const a=chars.slice(0,i).join('').trim(), b=chars.slice(i).join('').trim()
      const first=measure(a), second=measure(b)
      if (Math.max(first,second)>limit || Math.min(first,second)<1.5) continue
      const brokenPhrase=/[一二三四五六七八九十两]$/.test(a)&&/^[次个种件步套条页张份天年]/.test(b)
      const score=Math.abs(first-second) + (brokenPhrase?limit:0) - (/[：，。？！、,.?!: ]$/.test(chars[i-1])?limit*0.5:0)
      if(score<best) {best=score;lines[lines.length-2]=a;lines[lines.length-1]=b}
    }
  }
  return lines
}

export function slideScene(slide, theme = 'orbit', index = 0, total = 1, deckTitle = '') {
  const t = DESIGNS[theme] || DESIGNS.orbit
  const { kind, title = '', subtitle = '', items = [] } = slide
  const elements = []
  const rect = (x, y, w, h, fill) => elements.push({ type: 'rect', x, y, w, h, fill })
  const oval = (cx, cy, rx, ry, fill, stroke, weight = 1, rotate = 0) => elements.push({ type: 'ellipse', x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2, fill, stroke, weight, rotate })
  const disc = (cx, cy, r, color) => oval(cx, cy, r, r, color)
  const poly = (fill, coords) => elements.push({ type: 'polygon', fill, points: coords })
  const text = (value, x, y, w, h, maxSize, color, bold = false, serif = false, align = 'left') => {
    // Invalid, oversized pastes remain editable in the form. Bound layout work
    // while the author corrects them; export validation rejects the full value.
    const clean = String(value || '').slice(0,160).trim().replace(/\s+/gu, ' ')
    if (!clean) return
    let lines, size = maxSize
    for (; size >= 8; size--) {
      lines = wrap(clean, w * 0.935 / size)
      if (lines.length * size * 1.3 <= h && lines.every(l => measure(l) * size <= w * 0.995)) break
    }
    const step = size * 1.3
    elements.push({ type: 'text', lines, x, y: y + (h - step * lines.length) / 2, w, h: step * lines.length, size, step, color, bold, serif, align })
  }
  const counter = `${pad(index + 1)}   /   ${pad(total)}`
  if (kind === 'closing') {
    const bg = theme==='orbit' ? '#112958' : t.ink
    const ink = theme==='orbit' ? t.ink : t.bg
    const color = ({landscape:'#A9D5BE',orbit:t.accent,imprint:'#FF905D',prism:'#D8F65C'})[theme]
    text(deckTitle,62,43,685,32,15,ink,true)
    text(counter,750,43,146,32,14,ink,true,false,'right')
    rect(62,105,834,1,color)
    rect(62,239,67,6,color)
    poly(color,[[103,215],[112,215],[139,242],[112,269],[103,269],[130,242]])
    text(title,174,147,706,182,48,ink,true,t.serif)
    text(subtitle,174,344,690,106,22,color)
    return {background:bg,elements}
  }
  if (kind === 'cover') {
    const art = theme === 'landscape' ? 'mountains' : theme === 'imprint' ? 'print' : theme === 'prism' ? 'fold' : 'orbits'
    if (art === 'mountains') {
      disc(769, 145, 69, '#D66B41')
      const ridges = [
        ['#CDDBCB', [[410,442],[508,383],[558,349],[604,346],[703,262],[748,276],[828,193],[858,205],[923,125],[960,109]]],
        ['#96B6A6', [[267,496],[380,456],[468,439],[574,386],[623,363],[668,315],[695,308],[736,322],[803,280],[839,265],[888,219],[924,224],[960,190]]],
        ['#538A7C', [[0,501],[165,477],[264,486],[383,456],[464,467],[553,427],[622,385],[672,379],[716,344],[770,347],[865,310],[916,257],[960,240]]],
        ['#175448', [[0,532],[104,495],[301,514],[476,486],[565,463],[629,431],[669,435],[730,413],[807,376],[847,345],[878,351],[960,311]]],
        ['#123F38', [[340,540],[608,504],[711,461],[768,452],[816,430],[904,405],[960,368]]],
      ]
      for (const [fill, path] of ridges) poly(fill, [...path,[960,540],[path[0][0],540]])
      for (const [x,y] of [[638,177],[659,163],[671,186]]) poly(t.ink, [[x,y],[x+7,y+2],[x+13,y-3],[x+7,y+5]])
      rect(59, 55, 9, 25, '#CD5838'); rect(74, 55, 3, 25, '#CD5838')
    } else if (art === 'print') {
      rect(528, 0, 432, 540, '#F26236')
      rect(570, 46, 348, 448, '#341F20')
      for (let i = 0; i < 6; i++) {
        const r = 154 - i * 22
        const fill = i % 2 ? '#341F20' : '#FBEED6'
        disc(744, 250, r, fill); rect(744 - r, 250, r * 2, 244, fill)
      }
      disc(744, 249, 37, '#F26236')
      rect(56, 48, 416, 3, t.ink); rect(56, 489, 416, 1, t.ink)
    } else if (art === 'fold') {
      rect(548,0,412,540,'#D8F65C')
      for (let i=0; i<7; i++) {
        const x=580+i*40, y=121+Math.abs(i-4)*30
        poly('#231E55', [[x,y+18],[x+36,y],[x+36,436-i*11],[x,454-i*11]])
        poly('#5748E7', [[x+36,y],[x+69,y+34],[x+69,470-i*11],[x+36,436-i*11]])
        poly('#9D93FF', [[x,y+18],[x+36,y],[x+69,y+34],[x+32,y+52]])
      }
      rect(54, 48, 62, 10, t.accent); rect(54, 62, 32, 10, t.accent)
    } else {
      const cx = 732, cy = 270
      for (let i = 0; i < 5; i++) oval(cx, cy, 216 - i * 14, 216 - i * 14, null, '#1C345C', 1)
      disc(cx,cy,147,'#113578')
      for (let i=0;i<15;i++) oval(cx,cy,146,24 + i * 8,null, i%3 === 0 ? '#66E0E6' : '#4586DF',1.7, i*9-56)
      oval(cx, cy, 215, 79, null, '#99EBF1', 2.2, -31)
      for(const [x,y,r] of [[546,373,7],[865,124,10],[890,397,3],[585,101,4],[726,475,3],[906,232,4]]) disc(x,y,r,t.accent)
      for (let k=0;k<3;k++) rect(57 + k*10, 45 + (2-k)*6, 6, 13 + k*6, t.accent)
    }
    const width = art === 'print' ? 418 : art === 'mountains' ? 495 : 446
    const tx = 56
    if (art !== 'mountains') text(counter, tx, 435, 210, 32, 14, t.sub, true)
    else text(counter, 765, 475, 140, 32, 14, t.bg, true, false, 'right')
    const oneLineSize = Math.floor(width * 0.93 / measure(title))
    const titleSize = oneLineSize >= 40 ? Math.min(59, oneLineSize) : 57
    text(title, tx, subtitle ? 120 : 146, width, subtitle ? 176 : 216, titleSize, t.ink, true, t.serif)
    if (subtitle) {
      if (art !== 'mountains') rect(tx,304,42,3,t.accent)
      const subWidth = art === 'mountains' ? 410 : width
      const smallSize = Math.floor(subWidth * .93 / measure(subtitle))
      text(subtitle, tx, 321, subWidth, 97, smallSize>=17 ? Math.min(smallSize,21) : 21, t.sub)
    }
    return { background: t.bg, elements }
  }

  // A small running header, one assertion per slide, and a stable baseline
  // leave the middle of the page for the relationship between the arguments.
  if (kind === 'statement') {
    // A pause, not a duplicate cover: an oversized claim, its rationale and a
    // small reference to the parent deck, with no decorative boilerplate.
    rect(0,0,960,540,t.soft)
    rect(0,0,12,540,t.accent)
    text(deckTitle,74,40,671,30,15,t.sub,true)
    text(counter,757,40,134,30,14,t.sub,true,false,'right')
    for (const x of [76,114]) {
      disc(x+13,145,14,t.accent)
      poly(t.accent,[[x-1,145],[x+3,128],[x+21,108],[x+29,113],[x+17,134],[x+16,145]])
    }
    text(title,74,172,810,166,51,t.ink,true,t.serif)
    rect(74,358,68,4,t.accent)
    text(subtitle,74,377,770,99,22,t.sub)
    return {background:t.soft,elements}
  }
  if(theme==='orbit') {disc(57,48,6,t.accent);oval(57,48,10,10,null,t.accent)}
  else if(theme==='landscape') {rect(52,40,5,16,'#CD5838');rect(60,40,2,16,'#CD5838')}
  else if(theme==='imprint') {disc(57,46,7,t.accent);rect(50,46,14,10,t.accent)}
  else poly(t.accent,[[51,43],[63,38],[63,53],[51,58]])
  text(deckTitle,80,33,675,29,14,t.sub,true)
  text(counter,757,33,150,29,14,t.sub,true,false,'right')
  text(title,52,73,856,90,35,t.ink,true,t.serif)
  if (subtitle) text(subtitle,52,164,856,58,19,t.sub)
  const top = subtitle ? 254 : 213
  const gap = 18, n = Math.max(1,items.length), col = (856 - gap * (n - 1)) / n
  if (kind === 'process') {
    rect(54,top+25,844,2,t.line)
    poly(t.accent, [[893,top+19],[908,top+26],[893,top+33]])
  }
  items.forEach(({label, detail}, i) => {
    const x = 52 + i * (col + gap)
    if (kind === 'compare') {
      const fill = i === 0 ? t.soft : t.accent
      rect(x,top,col,490-top,fill)
      text(i ? 'B' : 'A',x+24,top+17,90,29,17,i ? t.on : t.accent,true)
      rect(x+24,top+58,col-48,1,i ? t.on : t.line)
      text(label,x+24,top+68,col-48,52,27,i ? t.on : t.ink,true,t.serif)
      text(detail,x+24,top+123,col-48,98,20,i ? t.on : t.sub)
    } else if (kind === 'process') {
      disc(x+28,top+26,26,t.accent)
      text(pad(i+1),x+3,top+5,50,42,17,t.on,true,false,'center')
      text(label,x,top+70,col-8,58,24,t.ink,true,t.serif)
      text(detail,x,top+134,col-9,104,19,t.sub)
    } else if (kind === 'metric') {
      if (i) rect(x-13,top+8,1,203,t.line)
      text(label,x,top,col-12,110,n === 1 ? 86 : 64,t.accent,true)
      rect(x,top+116,46,4,t.accent)
      text(detail,x,top+136,col-14,100,21,t.ink)
    } else {
      rect(x,top,col,2,i === 0 ? t.accent : t.line)
      text(pad(i+1),x,top+12,col,54,33,t.accent,true,t.serif)
      text(label,x,top+73,col-12,56,24,t.ink,true,t.serif)
      text(detail,x,top+130,col-10,104,19,t.sub)
    }
  })
  rect(52,511,856,2,t.line)
  rect(52,511,856*(index+1)/Math.max(1,total),2,t.accent)
  return { background:t.bg, elements }
}

// SVG descriptors are shared between React rendering and safe offline HTML.
export function vectorElements(scene) {
  const out = [['rect', { width: 960, height: 540, fill: scene.background }]]
  for (const el of scene.elements) {
    const { x, y, w, h, fill } = el
    if (el.type === 'text') {
      el.lines.forEach((line, i) => out.push(['text', {
        x: el.align === 'center' ? x+w/2 : el.align === 'right' ? x+w : x,
        y: y + (i+0.5)*el.step + el.size*0.35,
        fill: el.color, textAnchor: el.align === 'center' ? 'middle' : el.align === 'right' ? 'end' : 'start',
        fontFamily: el.serif ? 'Noto Serif SC, Songti SC, SimSun, serif' : 'Microsoft YaHei, PingFang SC, Noto Sans SC, sans-serif',
        fontWeight: el.bold ? 700 : 400, fontSize: el.size,
      }, line]))
    } else if (el.type === 'polygon') out.push(['polygon',{fill,points:el.points.map(p=>p.join(',')).join(' ')}])
    else if (el.type === 'ellipse') out.push(['ellipse', {cx:x+w/2, cy:y+h/2, rx:w/2, ry:h/2,fill:fill||'none',stroke:el.stroke||'none',strokeWidth:el.weight, transform:`rotate(${el.rotate} ${x+w/2} ${y+h/2})`}])
    else out.push(['rect', { x, y, width:w, height:h, fill }])
  }
  return out
}

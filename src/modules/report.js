import { BLOCK_TYPES, LIMITS, PALETTES, blankBlock, checkedReport, emptyReport, renderReportHtml } from '../../lib/report.js'
import { createSession, forgetPending, pendingDecks, resumeDraft } from './deck-session.js'
import { reportDictionary, SAMPLE_REPORT } from './report-copy.js'
import { REPORT_CSS } from './report-css.js'

export const REPORT_PREFIX = 'luozhi:report:pending:'
const PURPOSES = ['方案汇报', '技术分享', '产品发布', '课程培训', '主题分享']
const SECTION_CHOICES = [3, 4, 5, 6, 8, 10, 12, 16]
const TONES = ['info', 'warn', 'danger']
const STEP_TONES = ['plain', 'pain', 'gain', 'decision']
const tabStorage = () => { try { return window.sessionStorage } catch { return null } }
const pad = (n) => String(n).padStart(2, '0')

export const freshReport = () => ({
  name: '', step: 'brief', id: '', prompt: '', material: '', audience: '', purpose: '方案汇报',
  sections: 6, density: 'regular', mode: 'ai', palette: 'teal',
  report: emptyReport(), active: 0, warning: '', origin: '', result: null,
})

export function reportTitle(data) {
  return (data.name?.trim() || data.report?.title?.trim() || data.prompt?.trim() || data.material?.trim() || '').split('\n')[0].slice(0, 80)
}

function reportFields(data) {
  const { result, ...draft } = data
  // An empty draft must still be resumable after a refresh.
  if (!draft.report?.sections?.length && !reportTitle(data)) draft.name = '未命名讲解稿'
  return draft
}

export const REPORT_SESSION = {
  delay: 600, path: '/report/project', prefix: REPORT_PREFIX, fresh: freshReport,
  title: reportTitle, fields: reportFields, content: (data) => data.report?.sections?.length > 0,
}

const hasSections = (draft) => draft?.report?.sections?.length > 0

export function createReportModule(React, { api, translate }) {
  const { useEffect, useRef, useState, createElement: h } = React
  const tr = (key) => translate?.(`report.${key}`) ?? reportDictionary.zh[`report.${key}`] ?? key
  const btn = (label, onClick, className = 'ld-subtle', disabled = false, more = {}) => h('button', { type: 'button', onClick, disabled, className, ...more }, label)
  const glyphs = {
    doc: 'M6 3h8.5L19 7.5V21H6V3Z M14 3v5h5 M9.5 12h5M9.5 16h5',
    file: 'M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6 M9 17h4',
    next: 'M4 12h16m-6-6 6 6-6 6',
    up: 'M12 20V4m-6 6 6-6 6 6', down: 'M12 4v16m-6-6 6 6 6-6',
    cross: 'M6 6l12 12M6 18 18 6', play: 'M7 4l13 8-13 8z',
    download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  }
  const icon = (name, size = 16) => h('svg', { key: name, width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: glyphs[name] }))
  const control = (key, name, fn, disabled = false) => btn(icon(name), fn, 'ld-tool', disabled, { title: tr(key), 'aria-label': tr(key) })
  const field = (label, input) => h('label', { className: 'ld-field' }, h('span', { className: 'ld-key' }, label), input)
  const chooser = (label, value, options, set, disabled = false) => h('select', { 'aria-label': label, value, onChange: (e) => set(e.target.value), disabled }, options.map(([id, name]) => h('option', { key: id, value: id }, name)))
  const newSession = (saved = {}) => createSession(api, tabStorage(), saved, REPORT_SESSION)

  function Bar({ data, library, goLibrary, newReport, onBack, libraryLabel, hideLibrary=false, busy, update }) {
    const [naming, setNaming] = useState(false)
    const text = reportTitle(data)
    const showNew = library || data.step !== 'brief'
    return h('div', { className: 'ld-bar' },
      h('div', { className: 'ld-mark' }, icon('doc', 21), tr('title')),
      !library && text && (naming
        ? h('input', { className: 'ld-name', value: data.name, placeholder: text, autoFocus: true, 'aria-label': tr('projectName'), maxLength: 100,
          onChange: (e) => update({ name: e.target.value }), onKeyDown: (e) => { if ((e.key === 'Enter' || e.key === 'Escape') && !e.nativeEvent?.isComposing) e.currentTarget.blur() }, onBlur: () => setNaming(false) })
        : btn(text, () => setNaming(true), 'ld-title', busy, { 'aria-label': tr('rename'), title: `${tr('rename')} · ${text}` })),
      h('div', { className: 'ld-line ld-command' },
        !hideLibrary ? btn(library ? tr('back') : (libraryLabel || tr('library')), goLibrary, 'ld-link', busy) : null,
        onBack ? btn(tr('toSlides'), onBack, 'ld-link', busy) : null,
        showNew ? btn('+ ' + tr('newReport'), newReport, 'ld-subtle', busy) : null))
  }

  function Projects({ projects, open, busy, compact = false, all, loading, failed, retry }) {
    const [target, setTarget] = useState(null)
    const matches = compact ? projects.slice(0, 3) : projects
    if (compact && !matches.length) return null
    return h('section', { className: compact ? 'ld-recent' : 'ld-projects' },
      h('div', { className: 'ld-line ld-between' }, h('h2', null, tr(compact ? 'recent' : 'library')),
        compact ? btn(tr('all'), all, 'ld-link', busy) : null),
      failed ? h('div', { role: 'alert', className: 'ld-msg' }, tr('failedList'), btn(tr('retry'), retry, 'ld-link', busy))
        : loading ? h('p', { role: 'status' }, tr('loading'))
          : !matches.length ? h('div', { className: 'ld-empty' }, icon('doc', 38), h('h3', null, tr('emptyLibrary')), h('p', null, tr('emptyHint'))) : null,
      target ? h('div', { role: 'alert', className: 'ld-msg ld-line' }, h('strong', null, target.title), tr('trashConfirm'),
        btn(tr('cancel'), () => setTarget(null), 'ld-link', busy), btn(tr('trash'), () => { open(target, 'trash'); setTarget(null) }, 'ld-subtle', busy)) : null,
      h('div', { className: 'ld-project-grid' }, matches.map((p) => {
        const when = new Date(p.updated).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
        return h('article', { key: p.projectId },
          btn([
            h('span', { key: 'art', className: 'ld-style-art' }, h('span', { className: 'ld-paper' }, icon('doc', 28), `${p.total || 0} ${tr('sectionCount')}`)),
            h('strong', { key: 'title' }, p.title),
            h('span', { key: 'time', className: 'ld-small' }, `${p.chars || 0} ${tr('chars')} · ${when}`),
          ], () => open(p, 'open'), 'ld-project-card', busy, { 'aria-label': `${tr('open')} · ${p.title}`, title: p.title }),
          !compact ? h('div', { className: 'ld-line' },
            btn(tr('open'), () => open(p, 'open'), 'ld-link', busy),
            btn(tr('duplicate'), () => open(p, 'copy'), 'ld-link', busy),
            btn(tr('trash'), () => setTarget(p), 'ld-tool', busy)) : null)
      })))
  }

  function Brief({ data: d, update, posts, flags, wantPosts, requestPosts, run, sample, blank, busy, recent }) {
    const local = d.mode === 'local'
    const canAI = flags.ai === true
    const missing = d.id && flags.loaded && !posts.some((p) => p.id === d.id)
    const value = local ? (d.id ? '' : d.material) : d.prompt
    const disabled = busy || !!missing || !(value.trim() || d.id) || (!local && !canAI)
    const sourceOptions = [['', tr(local ? 'pasted' : 'none')], ...posts.map((p) => [p.id, `${p.title} · ${p.chars ?? 0} ${tr('chars')}`])]
    if (d.id && !posts.some((p) => p.id === d.id)) sourceOptions.push([d.id, missing ? tr('missing') : tr('checking')])
    const select = (key, options, set) => field(tr(key), chooser(tr(key), d[key], options, set || ((v) => update({ [key]: v })), busy))
    return h('div', { className: 'ld-scroll ld-form' }, h('div', { className: 'ld-setup' },
      h('div', { className: 'ld-line ld-between' }, h('h1', { className: 'ld-heading' }, tr(local ? 'localTitle' : 'lead')),
        h('div', { className: 'ld-line' }, btn(tr('blank'), blank, 'ld-link', busy), btn([icon('play'), tr('sample')], sample, 'ld-link', busy))),
      h('div', { className: 'ld-composer' },
        h('textarea', { className: 'ld-prompt', 'aria-label': tr(local ? 'localSource' : 'requirements'), rows: 3,
          placeholder: tr(local ? (d.id ? 'localArticle' : 'localPlaceholder') : 'placeholder'), value, disabled: busy || (local && !!d.id), maxLength: 3000,
          onChange: (e) => update(local ? { material: e.target.value } : { prompt: e.target.value }) }),
        h('div', { className: 'ld-compose-tools' },
          wantPosts
            ? h('div', { className: 'ld-source' }, icon('file', 16), chooser(tr('select'), d.id, sourceOptions, (id) => update({ id }), busy))
            : btn([icon('file'), tr('none')], requestPosts, 'ld-subtle', busy),
          h('span', { className: 'ld-small' }, `${Array.from(value).length} / 3000`))),
      flags.checked && !canAI && !local ? h('div', { className: 'ld-msg' }, tr('noModel')) : null,
      flags.failed ? h('div', { className: 'ld-msg' }, tr('infoFailure')) : null,
      flags.postsFailed ? h('div', { className: 'ld-msg' }, tr('noArticles')) : null,
      h('div', { className: 'ld-options' },
        select('purpose', PURPOSES.map((id) => [id, id])),
        field(tr('audience'), h('input', { value: d.audience, 'aria-label': tr('audience'), placeholder: tr('audienceHint'), maxLength: 120, disabled: busy, onChange: (e) => update({ audience: e.target.value }) })),
        select('sections', SECTION_CHOICES.map((n) => [n, `${n} ${tr('sectionCount')}`]), (v) => update({ sections: Number(v) })),
        select('density', ['regular', 'concise'].map((id) => [id, tr(id)])),
        select('model', canAI || !local ? [['ai', tr('ai')], ['local', tr('local')]] : [['local', tr('local')]], (v) => update({ mode: v })),
        select('palette', Object.keys(PALETTES).map((id) => [id, tr(id)]))),
      h('div', { className: 'ld-small' }, tr(local ? 'localHint' : 'send')),
      h('div', { className: 'ld-submit' },
        h('div', { className: 'ld-line' },
          d.report.sections.length ? btn(tr('draft'), () => update({ step: 'edit' }), 'ld-link', busy) : null,
          btn([busy ? tr('working') : tr('make'), icon('next')], run, 'ld-primary', disabled))),
      recent))
  }

  // Block editor: sections on the left, the active section's blocks on the right.
  function Editor({ data: d, update }) {
    const report = d.report
    const sections = report.sections
    const i = Math.min(d.active, Math.max(0, sections.length - 1))
    const section = sections[i]
    const put = (fields) => update({ ...fields, result: null })
    const setReport = (patch) => put({ report: { ...report, ...patch } })
    const setSections = (next, active = i) => put({ report: { ...report, sections: next }, active })
    const setSection = (index, patch) => setSections(sections.map((s, j) => (j === index ? { ...s, ...patch } : s)))
    const setBlock = (bi, patch) => setSection(i, { blocks: section.blocks.map((b, j) => (j === bi ? (typeof patch === 'function' ? patch(b) : { ...b, ...patch }) : b)) })
    const counter = (value, max) => {
      const n = Array.from(value || '').length
      return h('small', { className: 'ld-small' }, n > max ? `${tr('tooLong')} · ` : '', `${n}/${max}`)
    }
    const input = (label, value, putValue, { max = LIMITS.title, rows = 0, placeholder = '' } = {}) => h('span', { className: 'ld-input-box' },
      h(rows ? 'textarea' : 'input', { rows: rows || undefined, 'aria-label': label, placeholder, value: value || '', maxLength: max, onChange: (e) => putValue(e.target.value) }),
      counter(value, max))
    const lines = (label, items, putItems, rows = 4) => input(label, (items || []).join('\n'), (v) => putItems(v.split('\n')), { max: 8000, rows })

    const moveSection = (dir) => {
      const t = i + dir
      if (t < 0 || t >= sections.length) return
      const next = sections.slice()
      next.splice(t, 0, ...next.splice(i, 1))
      setSections(next, t)
    }
    const addSection = () => {
      const next = sections.slice()
      next.splice(i + 1, 0, { title: tr('newSection'), lead: '', blocks: [blankBlock('text')] })
      setSections(next, i + 1)
    }
    const removeSection = () => { if (sections.length > 1) setSections(sections.filter((_, j) => j !== i), Math.max(0, i - 1)) }
    const addBlock = (type) => setSection(i, { blocks: [...section.blocks, blankBlock(type)] })
    const moveBlock = (bi, dir) => {
      const t = bi + dir
      if (t < 0 || t >= section.blocks.length) return
      const next = section.blocks.slice()
      next.splice(t, 0, ...next.splice(bi, 1))
      setSection(i, { blocks: next })
    }
    const removeBlock = (bi) => setSection(i, { blocks: section.blocks.filter((_, j) => j !== bi) })

    const blockEditor = (block, bi) => {
      const head = h('div', { className: 'lr-block-head' },
        h('span', { className: 'lr-type' }, `${pad(bi + 1)} · ${tr(`block_${block.type}`)}`),
        h('div', { className: 'ld-line' },
          control('moveUp', 'up', () => moveBlock(bi, -1), bi === 0),
          control('moveDown', 'down', () => moveBlock(bi, 1), bi === section.blocks.length - 1),
          control('removeBlock', 'cross', () => removeBlock(bi))))
      let body = null
      if (block.type === 'sub') body = input(tr('sectionTitle'), block.title, (v) => setBlock(bi, { title: v }))
      else if (block.type === 'text') body = input(tr('block_text'), block.text, (v) => setBlock(bi, { text: v }), { max: LIMITS.text, rows: 4 })
      else if (block.type === 'list') body = [
        h('label', { className: 'lr-check', key: 'ordered' },
          h('input', { type: 'checkbox', checked: block.ordered, onChange: (e) => setBlock(bi, { ordered: e.target.checked }) }),
          h('span', { className: 'ld-small' }, tr('ordered'))),
        h('div', { key: 'items' }, lines(tr('onePerLine'), block.items, (items) => setBlock(bi, { items }))),
      ]
      else if (block.type === 'table') {
        const cols = block.header.length
        const cell = (value, putValue, label) => h('input', { value, 'aria-label': label, maxLength: LIMITS.cell, onChange: (e) => putValue(e.target.value) })
        body = [
          h('div', { key: 'grid', className: 'lr-table', style: { gridTemplateColumns: `repeat(${cols},minmax(110px,1fr))` } },
            block.header.map((c, ci) => cell(c, (v) => setBlock(bi, (b) => ({ ...b, header: b.header.map((x, j) => (j === ci ? v : x)) })), `${tr('block_table')} ${ci + 1}`)),
            block.rows.flatMap((row, ri) => row.map((c, ci) => cell(c, (v) => setBlock(bi, (b) => ({ ...b, rows: b.rows.map((r, rj) => (rj === ri ? r.map((x, cj) => (cj === ci ? v : x)) : r)) })), `${ri + 1}-${ci + 1}`)))),
          h('div', { key: 'tools', className: 'lr-add' },
            btn(tr('addRow'), () => setBlock(bi, (b) => ({ ...b, rows: [...b.rows, Array.from({ length: b.header.length }, () => '')] })), 'ld-subtle', block.rows.length >= LIMITS.rows),
            btn(tr('addCol'), () => setBlock(bi, (b) => ({ ...b, header: [...b.header, `${tr('addCol')} ${b.header.length + 1}`], rows: b.rows.map((row) => [...row, '']) })), 'ld-subtle', cols >= LIMITS.cols),
            btn(tr('removeRow'), () => setBlock(bi, (b) => ({ ...b, rows: b.rows.slice(0, -1) })), 'ld-link', !block.rows.length),
            btn(tr('removeCol'), () => setBlock(bi, (b) => (b.header.length <= 1 ? b : { ...b, header: b.header.slice(0, -1), rows: b.rows.map((row) => row.slice(0, -1)) })), 'ld-link', cols <= 1)),
        ]
      } else if (block.type === 'cards') body = [
        ...block.items.map((item, ii) => h('div', { className: 'lr-item', key: ii },
          h('div', { className: 'lr-grid' },
            input(tr('cardTitle'), item.title, (v) => setBlock(bi, (b) => ({ ...b, items: b.items.map((x, j) => (j === ii ? { ...x, title: v } : x)) })), { max: LIMITS.cardTitle }),
            input(tr('cardText'), item.text, (v) => setBlock(bi, (b) => ({ ...b, items: b.items.map((x, j) => (j === ii ? { ...x, text: v } : x)) })), { max: LIMITS.cardText, rows: 2 })),
          control('removeItem', 'cross', () => setBlock(bi, (b) => ({ ...b, items: b.items.filter((_, j) => j !== ii) }))))),
        h('div', { key: 'add', className: 'lr-add' },
          btn('+ ' + tr('addItem'), () => setBlock(bi, (b) => ({ ...b, items: [...b.items, { title: '', text: '' }] })), 'ld-link', block.items.length >= LIMITS.rows)),
      ]
      else if (block.type === 'compare') {
        const panel = (key, label) => h('div', { className: 'lr-grid', key },
          h('span', { className: 'ld-key' }, label),
          input(tr('cardTitle'), block[key].title, (v) => setBlock(bi, (b) => ({ ...b, [key]: { ...b[key], title: v } })), { max: LIMITS.cardTitle }),
          lines(tr('onePerLine'), block[key].items, (items) => setBlock(bi, (b) => ({ ...b, [key]: { ...b[key], items } }))))
        body = h('div', { className: 'lr-row' }, [panel('left', tr('left')), panel('right', tr('right'))])
      } else if (block.type === 'flow') body = [
        ...block.steps.map((step, si) => h('div', { className: 'lr-item', key: si },
          h('div', { className: 'lr-grid' },
            h('div', { className: 'lr-row' },
              input(tr('stepTitle'), step.title, (v) => setBlock(bi, (b) => ({ ...b, steps: b.steps.map((x, j) => (j === si ? { ...x, title: v } : x)) })), { max: LIMITS.stepTitle }),
              field(tr('tone'), chooser(tr('tone'), step.tone || 'plain', STEP_TONES.map((t) => [t, tr(`stepTone_${t}`)]), (v) => setBlock(bi, (b) => ({ ...b, steps: b.steps.map((x, j) => (j === si ? { ...x, tone: v } : x)) }))))),
            input(tr('stepText'), step.text, (v) => setBlock(bi, (b) => ({ ...b, steps: b.steps.map((x, j) => (j === si ? { ...x, text: v } : x)) })), { max: LIMITS.stepText, rows: 2 })),
          control('removeItem', 'cross', () => setBlock(bi, (b) => ({ ...b, steps: b.steps.filter((_, j) => j !== si) }))))),
        h('div', { key: 'add', className: 'lr-add' },
          btn('+ ' + tr('addItem'), () => setBlock(bi, (b) => ({ ...b, steps: [...b.steps, { title: '', text: '', tone: 'plain' }] })), 'ld-link', block.steps.length >= LIMITS.rows)),
      ]
      else if (block.type === 'metrics') body = [
        ...block.items.map((item, ii) => h('div', { className: 'lr-item', key: ii },
          h('div', { className: 'lr-row' },
            input(tr('value'), item.value, (v) => setBlock(bi, (b) => ({ ...b, items: b.items.map((x, j) => (j === ii ? { ...x, value: v } : x)) })), { max: LIMITS.metricValue }),
            input(tr('cardText'), item.text, (v) => setBlock(bi, (b) => ({ ...b, items: b.items.map((x, j) => (j === ii ? { ...x, text: v } : x)) })), { max: LIMITS.metricText })),
          control('removeItem', 'cross', () => setBlock(bi, (b) => ({ ...b, items: b.items.filter((_, j) => j !== ii) }))))),
        h('div', { key: 'add', className: 'lr-add' },
          btn('+ ' + tr('addItem'), () => setBlock(bi, (b) => ({ ...b, items: [...b.items, { value: '', text: '' }] })), 'ld-link', block.items.length >= LIMITS.rows)),
      ]
      else if (block.type === 'callout') body = [
        h('div', { key: 'head', className: 'lr-row' },
          field(tr('tone'), chooser(tr('tone'), block.tone, TONES.map((t) => [t, tr(`tone_${t}`)]), (v) => setBlock(bi, { tone: v }))),
          input(tr('calloutTitle'), block.title, (v) => setBlock(bi, { title: v }), { max: LIMITS.calloutTitle })),
        h('div', { key: 'text' }, input(tr('block_callout'), block.text, (v) => setBlock(bi, { text: v }), { max: LIMITS.calloutText, rows: 3 })),
      ]
      else if (block.type === 'code') body = [
        h('div', { key: 'lang' }, input(tr('lang'), block.lang, (v) => setBlock(bi, { lang: v }), { max: LIMITS.lang })),
        h('div', { key: 'code' }, input(tr('code'), block.code, (v) => setBlock(bi, { code: v }), { max: LIMITS.code, rows: 6 })),
      ]
      return h('div', { className: 'lr-block', key: bi }, head, body)
    }

    return h('div', { className: 'ld-center' },
      h('nav', { className: 'ld-index', 'aria-label': tr('steps') },
        h('div', { className: 'lr-doc' },
          input(tr('docTitle'), report.title, (v) => setReport({ title: v })),
          input(tr('docSubtitle'), report.subtitle, (v) => setReport({ subtitle: v }), { max: LIMITS.lead, rows: 2 }),
          input(tr('tags'), (report.chips || []).join('，'), (v) => setReport({ chips: v.split(/[，,]/).map((s) => s.trim()).filter(Boolean).slice(0, LIMITS.chips) }), { max: 200 })),
        sections.map((s, j) => btn([
          h('span', { className: 'ld-no', key: 'idx' }, pad(j + 1)),
          h('span', { key: 'title' }, h('strong', null, s.title || tr('newSection')), h('small', null, `${s.blocks.length} ${tr('block')}`)),
        ], () => update({ active: j }, { persist: false }), 'ld-index-row', false, { key: j, 'aria-current': i === j ? 'page' : undefined })),
        btn('+ ' + tr('addSection'), addSection, 'ld-link lr-index-add', sections.length >= LIMITS.sections)),
      h('div', { className: 'ld-scroll' }, h('div', { className: 'ld-fields' },
        section ? [
          h('div', { className: 'ld-line ld-between', key: 'head' },
            h('div', { className: 'ld-edit-heading' }, h('span', null, pad(i + 1)), tr('sectionTitle')),
            h('div', { className: 'ld-line' },
              control('moveUp', 'up', () => moveSection(-1), i === 0),
              control('moveDown', 'down', () => moveSection(1), i === sections.length - 1),
              control('removeSection', 'cross', removeSection, sections.length <= 1))),
          h('div', { key: 'title' }, input(tr('sectionTitle'), section.title, (v) => setSection(i, { title: v }))),
          h('div', { key: 'lead' }, input(tr('sectionLead'), section.lead, (v) => setSection(i, { lead: v }), { max: LIMITS.lead, rows: 2 })),
          ...(section.blocks.length ? section.blocks.map(blockEditor) : [h('p', { className: 'ld-small', key: 'empty' }, tr('emptySection'))]),
          h('div', { className: 'lr-add', key: 'add' }, BLOCK_TYPES.map((type) => btn(tr(`block_${type}`), () => addBlock(type), 'ld-subtle', section.blocks.length >= LIMITS.blocks, { key: type }))),
        ] : null)))
  }

  function Preview({ data: d, edit, busy, exportReport, result }) {
    const html = renderReportHtml(d.report, { palette: d.palette })
    return h('div', { className: 'ld-work' },
      h('div', { className: 'ld-head' },
        h('div', { className: 'ld-line' }, h('strong', null, tr('preview')), h('span', { className: 'ld-small' }, tr('previewHint'))),
        h('div', { className: 'ld-line' }, btn(tr('editTab'), edit, 'ld-link', busy), btn([icon('download'), tr('export')], exportReport, 'ld-primary', busy))),
      result ? h('div', { className: 'ld-msg', role: 'status' },
        h('div', { className: 'ld-line ld-between' }, h('strong', null, `${tr('saved')} · ${result.total} ${tr('sectionCount')}`),
          h('a', { href: `/api/luozhi/deck/file?id=${encodeURIComponent(result.id)}`, download: result.name }, `${tr('download')} · ${result.name}`))) : null,
      h('div', { className: 'lr-preview' }, h('iframe', { className: 'lr-frame', title: tr('preview'), srcDoc: html, sandbox: '' })))
  }

  function ReportModule({ studio, modelRevision, onBackToSlides, onOpenLibrary, recentNode, libraryLabel, hideLibrary, libraryBusy, libraryError } = {}) {
    const memory = useRef(studio || {}).current
    const [session, setSession] = useState(() => {
      if (memory.pendingProject) { const pending = memory.pendingProject; memory.pendingProject = null; return newSession(pending) }
      if (memory.seed) { memory.seeded = true; return newSession({ draft: memory.seed }) }
      return memory.session || newSession()
    })
    const [, redraw] = useState(0)
    const data = session.data
    const [library, setLibrary] = useState(false)
    const [projects, setProjects] = useState([])
    const [recovery, setRecovery] = useState([])
    const [deferred, setDeferred] = useState([])
    const [listVersion, setListVersion] = useState(0)
    const [posts, setPosts] = useState([])
    const [flags, setFlags] = useState({})
    const [reload, setReload] = useState(0)
    const [busy, setBusy] = useState('')
    const [error, setError] = useState('')
    const root = useRef(null), alive = useRef(true), lock = useRef(false)
    const { step, report } = data
    const notify = () => redraw((v) => v + 1)
    const refresh = () => setListVersion((v) => v + 1)
    const update = (fields, options) => { setError(''); session.edit(fields, options) }

    useEffect(() => {
      memory.session = session
      memory.seed = null
      // A draft converted from a deck must survive a refresh: persist it once.
      if (memory.seeded) { memory.seeded = false; session.edit({}, { immediate: true }) }
      const unsubscribe = session.listen(notify)
      const flush = () => { void session.flush() }
      window.addEventListener('pagehide', flush)
      return () => { unsubscribe(); window.removeEventListener('pagehide', flush); flush() }
    }, [session])
    useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
    useEffect(() => {
      if (onOpenLibrary) {
        setRecovery(pendingDecks(tabStorage(), REPORT_PREFIX).filter(p => p.projectId !== session.projectId))
        return
      }
      let stop = false
      setFlags((f) => ({ ...f, listLoading: true, listFailed: false }))
      api.get('/report/projects').then(({ projects: list }) => {
        if (stop) return
        setProjects(list || [])
        setFlags((f) => ({ ...f, listLoading: false }))
        setRecovery(pendingDecks(tabStorage(), REPORT_PREFIX).filter((p) => p.projectId !== session.projectId))
      }).catch(() => { if (!stop) setFlags((f) => ({ ...f, listLoading: false, listFailed: true })) })
      return () => { stop = true }
    }, [listVersion, session])
    useEffect(() => {
      let cancelled = false
      api.get('/report/options').then((v) => { if (!cancelled) setFlags((f) => ({ ...f, checked: true, ai: v.ai === true, failed: false })) })
        .catch(() => { if (!cancelled) setFlags((f) => ({ ...f, checked: true, failed: true, ai: false })) })
      return () => { cancelled = true }
    }, [reload, modelRevision])
    const [wantPosts, setWantPosts] = useState(!!data.id)
    useEffect(() => {
      if (step !== 'brief' || (!wantPosts && !data.id)) return
      let stop = false
      api.get('/posts').then((v) => { if (!stop) { setPosts(v.posts || []); setFlags((f) => ({ ...f, loaded: true, postsFailed: false })) } })
        .catch(() => { if (!stop) setFlags((f) => ({ ...f, postsFailed: true })) })
      return () => { stop = true }
    }, [reload, wantPosts, !!data.id, step])

    async function request(action, work) {
      if (lock.current) return
      lock.current = true; setBusy(action); setError('')
      try {
        const patch = await work()
        if (patch && alive.current) update(patch, { persist: false })
      } catch (e) {
        if (alive.current) setError(String(e.message || e))
      } finally { lock.current = false; if (alive.current) setBusy('') }
    }
    function switchTo(next) {
      memory.session = next
      if (!alive.current) return
      setError(''); setLibrary(false); setSession(next); setWantPosts(!!next.data.id)
    }
    async function commit() {
      if (!await session.flush()) throw new Error(session.error?.message || tr('failed'))
    }
    const create = (draft = {}) => request('working', async () => { await commit(); switchTo(newSession({ draft })) })
    const sample = () => create({ report: structuredClone(SAMPLE_REPORT), palette: 'teal', origin: 'sample', step: 'edit' })
    const blank = () => create({ report: { ...emptyReport(), sections: [{ title: '', lead: '', blocks: [blankBlock('text')] }] }, origin: 'blank', step: 'edit' })
    const generate = () => {
      const { id, prompt, material, purpose, sections, density, mode, audience } = data
      return request('running', async () => {
        await commit()
        const response = await api.post('/report/outline', { id, prompt, material, audience, purpose, sections, density, mode })
        const next = { report: response.report, mode, step: 'edit', origin: response.mode, warning: response.warning || '', active: 0, result: null }
        // Regenerating or starting from an example must not replace earlier work.
        if (report.sections.length || session.data !== data) {
          const fork = newSession({ draft: { ...data, ...next, name: '' } })
          fork.edit({}, { immediate: true })
          if (alive.current && session.data === data) switchTo(fork)
        } else session.edit(next, { immediate: true })
      })
    }
    const showLibrary = () => request('working', async () => { await commit(); refresh(); setLibrary(!library) })
    const open = (entry, op) => request('working', async () => {
      await commit()
      if (op === 'trash') {
        await api.post('/report/trash', { projectId: entry.projectId, revision: entry.revision })
        if (entry.projectId === session.projectId) setSession(newSession())
        refresh(); return
      }
      const { project } = await api.get(`/report/project?projectId=${encodeURIComponent(entry.projectId)}`)
      if (op === 'copy') {
        const { project: copy } = await api.post('/report/project', { draft: { ...project.draft, name: `${project.title.slice(0, 80)} · ${tr('copy')}` } })
        switchTo(newSession(copy))
      } else switchTo(newSession({ ...project, draft: resumeDraft(project.draft, hasSections, 'edit') }))
    })
    const recover = (payload) => request('working', async () => {
      await commit()
      const { project } = await api.post('/report/project', { draft: payload.draft })
      forgetPending(tabStorage(), payload, REPORT_PREFIX)
      setRecovery((list) => list.filter((row) => row !== payload))
      switchTo(newSession(project))
    })
    const exportReport = () => request('saving', async () => {
      const result = await api.post('/report/export', { report: data.report, palette: data.palette })
      if (!result.ok || !result.id) throw new Error(tr('unsaved'))
      return { result }
    })
    function enter(next) {
      if (next === 'preview') {
        try { checkedReport(report) } catch (e) { setError(String(e.message || e)); return }
      }
      update({ step: next }, { persist: !!session.projectId })
    }

    const shell = (...content) => h('div', { className: 'lz-deck lz-report', ref: root, 'data-step': library ? 'library' : step, tabIndex: -1, 'aria-busy': !!busy },
      h('style', null, REPORT_CSS), ...content)
    const listProps = { projects, open, busy: !!busy, all: showLibrary, loading: flags.listLoading, failed: flags.listFailed, retry: refresh }
    const steps = ['brief', 'edit', 'preview']
    return shell(
      h(Bar, { data, session, library, goLibrary: onOpenLibrary || showLibrary, newReport: () => create(), onBack: onBackToSlides, libraryLabel, hideLibrary, busy: !!busy || libraryBusy, update }),
      busy ? h('div', { className: 'ld-msg', role: 'status' }, tr(busy), h('progress', { 'aria-label': tr(busy) })) : null,
      (error || libraryError) ? h('div', { className: 'ld-msg ld-error', role: 'alert' }, error || libraryError) : null,
      session.error ? h('div', { className: 'ld-msg ld-line ld-error', role: 'alert' }, session.error.message,
        session.state === 'conflict' ? btn(tr('duplicate'), () => session.fork()) : btn(tr('retry'), () => session.flush())) : null,
      (step === 'brief' || library) && recovery.some((r) => !deferred.includes(r.projectId)) ? h('div', { className: 'ld-msg', role: 'status' }, tr('recovering'),
        recovery.filter((r) => !deferred.includes(r.projectId)).map((r) => h('div', { className: 'ld-line', key: r.projectId },
          h('strong', null, String(r.draft.name || r.draft.report?.title || r.draft.prompt || tr('untitled')).slice(0, 38)),
          btn(tr('recover'), () => recover(r), 'ld-subtle', !!busy),
          btn(tr('later'), () => setDeferred((ids) => [...ids, r.projectId]), 'ld-link', !!busy)))) : null,
      library ? h('div', { className: 'ld-scroll' }, h(Projects, listProps))
        : step === 'brief' ? h(Brief, { data, update, posts, flags, wantPosts, requestPosts: () => setWantPosts(true), run: generate, sample, blank, busy: !!busy || libraryBusy, recent: recentNode ? recentNode(!!busy, session.revision) : h(Projects, { ...listProps, compact: true }) })
          : h('div', { className: 'ld-work' },
            h('div', { className: 'ld-head' },
              h('div', { className: 'ld-line' }, h('nav', { className: 'ld-steps', 'aria-label': tr('steps') }, steps.map((k) =>
                btn(tr(k === 'brief' ? 'brief' : `${k}Tab`), () => enter(k), '', !!busy, { key: k, 'aria-current': step === k ? 'step' : undefined }))),
                h('strong', { className: 'ld-small' }, data.origin === 'deck' ? tr('fromDeck') : data.origin)),
              h('div', { className: 'ld-line' },
                step === 'edit' ? btn([tr('ready'), icon('next')], () => enter('preview'), 'ld-primary', !!busy)
                  : null)),
            data.warning ? h('div', { className: 'ld-msg', role: 'status' }, data.warning) : null,
            step === 'edit' ? h(Editor, { data, update }) : h(Preview, { data, edit: () => enter('edit'), busy: !!busy, exportReport, result: data.result })))
  }

  return { ReportModule, Bar, Projects, Brief, Editor, Preview }
}

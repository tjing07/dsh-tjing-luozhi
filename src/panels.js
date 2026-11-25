// 落纸的四个操作面板：排版、配图、发布、设置。
// 面板只做展示与调用 Host 接口，渲染与文件读写都在 Host 侧完成。

/**
 * 图位 → 正文落点：封面在文章开头，插图落到对应小节。
 * 不再提供文末收尾图。
 */
export function slotPlacement(slot) {
  return slot?.role === 'cover' ? 'top' : 'anchor'
}

export function createPanels(React, api) {
  const { useState, useEffect, useRef } = React
  const h = React.createElement

  const PLATFORMS = [
    { id: 'wechat', label: '公众号' },
    { id: 'xiaohongshu', label: '小红书' },
    { id: 'x', label: 'X' },
    { id: 'toutiao', label: '头条号' },
    { id: 'douyin', label: '抖音' },
    { id: 'blog', label: '博客' },
  ]
  // 排版主题：与后端 lib/render.js 的 THEMES 保持一致（8 套，含高饱和新主题）。
  const WECHAT_THEMES = [
    { id: 'ink', label: '墨' },
    { id: 'mist', label: '雾' },
    { id: 'paper', label: '纸' },
    { id: 'jade', label: '玉' },
    { id: 'indigo', label: '靛蓝' },
    { id: 'vermilion', label: '朱红' },
    { id: 'violet', label: '紫罗兰' },
    { id: 'amber', label: '琥珀' },
  ]
  // 封面风格：只有这三套离线 SVG 主题（lib/images.js 的 THEMES）。
  const COVER_THEMES = [
    { id: 'ink', label: '墨' },
    { id: 'mist', label: '雾' },
    { id: 'paper', label: '纸' },
  ]

  function Icon({ name }) {
    const paths = {
      close: ['M6 6l12 12', 'M18 6L6 18'],
      copy: ['M9 9h10v12H9z', 'M5 15V3h10'],
      check: ['M5 12l4 4 10-10'],
      image: ['M3 5h18v14H3z', 'M3 16l5-5 4 4 3-3 6 6'],
      send: ['M4 12l16-8-6 16-3-6-7-2z'],
      gear: ['M12 15a3 3 0 100-6 3 3 0 000 6z', 'M4 12h2M18 12h2M12 4v2M12 18v2'],
    }
    return h('svg', { viewBox: '0 0 24 24', 'aria-hidden': true },
      ...(paths[name] || []).map((d) => h('path', { key: d, d })))
  }

  /** 右侧抽屉：全屏遮罩 + 右滑面板，Esc 关闭。 */
  function Sheet({ title, subtitle, onClose, children, footer, wide }) {
    useEffect(() => {
      const onKey = (event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }
      document.addEventListener('keydown', onKey, true)
      return () => document.removeEventListener('keydown', onKey, true)
    }, [onClose])
    return h('div', {
      className: 'lz-sheet-backdrop',
      onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() },
    },
      h('section', {
        className: 'lz-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title,
        'data-wide': String(Boolean(wide)),
      },
        h('header', { className: 'lz-sheet-head' },
          h('div', { className: 'lz-sheet-title' },
            h('h3', null, title),
            subtitle ? h('p', null, subtitle) : null,
          ),
          h('button', { className: 'lz-icon', type: 'button', 'aria-label': '关闭', title: '关闭', onClick: onClose }, h(Icon, { name: 'close' })),
        ),
        h('div', { className: 'lz-sheet-body' }, children),
        footer ? h('footer', { className: 'lz-sheet-foot' }, footer) : null,
      ),
    )
  }

  function Chips({ items, value, onChange, label }) {
    return h('div', { className: 'lz-chips', role: 'group', 'aria-label': label },
      ...items.map((item) => h('button', {
        key: item.id, type: 'button', className: 'lz-chip-btn',
        'data-on': String(item.id === value),
        onClick: () => onChange(item.id),
      }, item.label)),
    )
  }

  function Notice({ kind, children }) {
    if (!children) return null
    return h('p', { className: 'lz-notice', 'data-kind': kind || 'info', role: kind === 'error' ? 'alert' : undefined }, children)
  }

  async function copyRich(html, text) {
    try {
      if (navigator.clipboard?.write && window.ClipboardItem) {
        await navigator.clipboard.write([new window.ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' }),
        })])
        return true
      }
    } catch { /* 回退到纯文本复制。 */ }
    try { await navigator.clipboard.writeText(text); return true } catch { return false }
  }

  /** 浏览器端把封面 SVG 光栅化成 PNG，交给 Host 存盘。 */
  function rasterizeSvg(svg, width, height) {
    return new Promise((resolve, reject) => {
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const image = new Image()
      image.onload = () => {
        try {
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const context = canvas.getContext('2d')
          context.fillStyle = '#ffffff'
          context.fillRect(0, 0, width, height)
          context.drawImage(image, 0, 0, width, height)
          resolve(canvas.toDataURL('image/png'))
        } catch (error) {
          reject(error)
        } finally {
          URL.revokeObjectURL(url)
        }
      }
      image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('封面渲染失败')) }
      image.src = url
    })
  }

  /* ------------------------------ 排版 ------------------------------ */

  function TypesetPanel({ note, onClose }) {
    const [platform, setPlatform] = useState('wechat')
    const [theme, setTheme] = useState('ink')
    const [data, setData] = useState(null)
    const [error, setError] = useState('')
    const [copied, setCopied] = useState('')

    useEffect(() => {
      let alive = true
      setData(null)
      setError('')
      api.get(`/render?id=${encodeURIComponent(note.id)}&platform=${platform}&theme=${theme}`)
        .then((result) => { if (alive) setData(result) })
        .catch((caught) => { if (alive) setError(String(caught?.message ?? caught)) })
      return () => { alive = false }
    }, [note.id, platform, theme])

    const copy = async () => {
      if (!data) return
      const variant = data.variant || {}
      let html = ''
      let text = ''
      if (platform === 'wechat') {
        html = variant.html || ''
        text = html.replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim()
      } else if (platform === 'blog') {
        text = variant.markdown || ''
        html = `<pre>${text.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]))}</pre>`
      } else {
        text = variant.text || ''
        html = text.split('\n').map((line) => `<p>${line.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch])) || '&nbsp;'}</p>`).join('')
      }
      const ok = await copyRich(html, text)
      setCopied(ok ? '已复制，可直接粘贴到平台编辑器' : '复制失败，请手动选择文本')
      setTimeout(() => setCopied(''), 2400)
    }

    const issues = data?.issues || []
    return h(Sheet, {
      title: '排版预览',
      subtitle: '同一个 Markdown，按各平台规则生成可直接粘贴的版本。',
      onClose,
      wide: true,
      footer: h('div', { className: 'lz-sheet-actions' },
        copied ? h('span', { className: 'lz-muted' }, copied) : null,
        h('button', { className: 'lz-primary', type: 'button', disabled: !data, onClick: copy },
          h(Icon, { name: 'copy' }), ' 复制到平台'),
      ),
    },
      h(Chips, { items: PLATFORMS, value: platform, onChange: setPlatform, label: '平台' }),
      platform !== 'x' ? h('div', { className: 'lz-row' },
        h('span', { className: 'lz-muted' }, '主题'),
        h(Chips, { items: WECHAT_THEMES, value: theme, onChange: setTheme, label: '排版主题' }),
      ) : null,
      error ? h(Notice, { kind: 'error' }, error) : null,
      issues.length > 0 ? h(Notice, { kind: 'warn' }, issues.join('；')) : null,
      h('div', { className: 'lz-preview-wrap' }, renderPreview(platform, data)),
    )
  }

  function renderPreview(platform, data) {
    if (!data) return h('div', { className: 'lz-preview-loading' }, '正在生成…')
    const variant = data.variant || {}
    if (platform === 'x') {
      const tweets = variant.tweets || []
      return h('div', { className: 'lz-preview-thread' },
        ...tweets.map((tweet, index) => h('div', { className: 'lz-tweet', key: index },
          h('span', { className: 'lz-tweet-index' }, `${index + 1}`),
          h('p', null, tweet),
        )),
      )
    }
    // 其余平台（公众号/小红书/头条/抖音/博客）都用后端生成的富文本 HTML 预览，
    // 标题、配色、小标题、引用、代码、列表都带内联样式，一眼看得出排版。
    return h('div', { className: 'lz-preview-paper' }, h('div', { dangerouslySetInnerHTML: { __html: variant.html || '' } }))
  }

  /* ------------------------------ 配图 ------------------------------ */

  function ImagesPanel({ note, onClose, onInsertImage }) {
    const [theme, setTheme] = useState('ink')
    const [cover, setCover] = useState(null)
    const [slots, setSlots] = useState([])
    const [prompt, setPrompt] = useState('')
    const [anchor, setAnchor] = useState('')
    const [position, setPosition] = useState('')
    const [image, setImage] = useState(null)
    const [busy, setBusy] = useState('')
    const [error, setError] = useState('')
    const [message, setMessage] = useState('')
    const [inserted, setInserted] = useState(false)
    // 手动指定「插到正文第 n 段之后」：在文章中间任意位置配图。
    const [paragraph, setParagraph] = useState('')

    // 封面落文首、插图落对应小节；填写了段落序号则优先按段落插。
    const placementOf = slotPlacement
    const paragraphIndex = Number(paragraph)
    const useParagraph = Number.isInteger(paragraphIndex) && paragraphIndex > 0
    const where = position === 'top'
      ? '文首'
      : useParagraph ? `第 ${paragraphIndex} 段之后`
        : anchor ? `「${anchor}」小节` : '文末'
    const placement = position === 'top' ? 'top' : ''

    useEffect(() => {
      let alive = true
      api.get(`/images/plan?id=${encodeURIComponent(note.id)}`)
        .then((result) => {
          if (!alive) return
          const list = result.slots || []
          setSlots(list)
          setPrompt(list[0]?.prompt || '')
          setAnchor(list[0]?.anchorHeading || '')
          setPosition(list[0] ? placementOf(list[0]) : '')
        })
        .catch(() => {})
      return () => { alive = false }
    }, [note.id])

    const makeCover = async () => {
      setBusy('cover'); setError(''); setMessage('')
      try {
        const result = await api.post('/images/cover', { id: note.id, theme })
        setCover(result)
        setMessage('封面已生成并保存到笔记附件，点「插入正文」可放到文章开头')
      } catch (caught) { setError(String(caught?.message ?? caught)) } finally { setBusy('') }
    }

    const savePng = async () => {
      if (!cover?.svg) return
      setBusy('png'); setError('')
      try {
        const dataUrl = await rasterizeSvg(cover.svg, 1080, 720)
        const result = await api.post('/images/save', { id: note.id, dataUrl, slot: 'cover' })
        setMessage(`已保存 PNG：${result.name}`)
      } catch (caught) { setError(String(caught?.message ?? caught)) } finally { setBusy('') }
    }

    // 生成成功后直接写进正文：不点按钮也能在文章里看到这张图。
    const generate = async () => {
      setBusy('ai'); setError(''); setMessage('')
      try {
        const result = await api.post('/images/generate', { id: note.id, prompt, slot: 'ai' })
        setImage(result)
        const done = onInsertImage ? await onInsertImage(result.name, anchor, placement, useParagraph ? paragraphIndex : 0) : false
        setInserted(Boolean(done))
        setMessage(done
          ? `已生成并插入正文（${where}）：${result.name}`
          : `已生成配图：${result.name}，点「插入正文」放进文章`)
      } catch (caught) { setError(String(caught?.message ?? caught)) } finally { setBusy('') }
    }

    const insertCover = async () => {
      if (!onInsertImage || !cover?.name) return
      const ok = await onInsertImage(cover.name, '', 'top', 0)
      setInserted(Boolean(ok))
      setMessage(ok ? '封面已插入正文开头' : '封面插入失败，请重试')
    }
    const insertImage = async () => {
      if (!onInsertImage || !image?.name) return
      const ok = await onInsertImage(image.name, anchor, placement, useParagraph ? paragraphIndex : 0)
      setInserted(Boolean(ok))
      setMessage(ok ? `已插入正文（${where}）` : '插入失败，请重试')
    }

    const assetUrl = (name) => `/api/luozhi/asset?id=${encodeURIComponent(note.id)}&name=${encodeURIComponent(name)}`
    return h(Sheet, {
      title: '配图',
      subtitle: '离线封面不联网，插入时放到文章开头；AI 配图需要先在设置里填好生图接口，生成后直接写进正文。',
      onClose,
      footer: h('div', { className: 'lz-sheet-actions' },
        message ? h('span', { className: 'lz-muted' }, message) : null,
        inserted ? h('button', { className: 'lz-primary', type: 'button', onClick: onClose }, '关闭并查看') : null,
      ),
    },
      error ? h(Notice, { kind: 'error' }, error) : null,
      h('section', { className: 'lz-block' },
        h('h4', null, '封面'),
        h('div', { className: 'lz-row' },
          h('span', { className: 'lz-muted' }, '风格'),
          h(Chips, { items: COVER_THEMES, value: theme, onChange: setTheme, label: '封面风格' }),
        ),
        h('div', { className: 'lz-row' },
          h('button', { className: 'lz-btn', type: 'button', disabled: busy === 'cover', onClick: makeCover }, busy === 'cover' ? '生成中…' : '生成封面'),
          cover ? h('button', { className: 'lz-btn', type: 'button', disabled: busy === 'png', onClick: savePng }, busy === 'png' ? '保存中…' : '另存 PNG') : null,
          cover && onInsertImage ? h('button', { className: 'lz-btn', type: 'button', onClick: insertCover }, '插入正文') : null,
        ),
        cover?.svg ? h('div', { className: 'lz-cover-preview', dangerouslySetInnerHTML: { __html: cover.svg } }) : null,
      ),
      h('section', { className: 'lz-block' },
        h('h4', null, 'AI 配图'),
        slots.length > 0 ? h('div', { className: 'lz-slots' },
          ...slots.map((slot) => h('button', {
            key: slot.id, type: 'button', className: 'lz-slot', 'data-on': String(slot.prompt === prompt),
            title: slot.role === 'cover' ? '插入到文首' : `插入到「${slot.anchorHeading}」小节`,
            onClick: () => { setPrompt(slot.prompt); setAnchor(slot.anchorHeading || ''); setPosition(placementOf(slot)); setParagraph('') },
          }, h('span', { className: 'lz-slot-role' }, slot.role === 'cover' ? '封面' : '插图'),
            h('span', { className: 'lz-slot-ratio' }, slot.ratio))),
        ) : null,
        h('textarea', {
          className: 'lz-input lz-textarea-small', rows: 4, value: prompt,
          placeholder: '描述你想要的画面，例如：晨光下的书桌，笔记本与咖啡，浅景深',
          onChange: (event) => setPrompt(event.target.value),
        }),
        h('div', { className: 'lz-row' },
          h('label', { className: 'lz-inline-field' },
            h('span', { className: 'lz-muted' }, '插到第几段之后'),
            h('input', {
              className: 'lz-input lz-input-inline', type: 'number', min: 1, step: 1, value: paragraph,
              placeholder: '留空则按小节',
              onChange: (event) => setParagraph(event.target.value.replace(/[^\d]/g, '')),
            }),
          ),
          h('span', { className: 'lz-muted' }, `插入位置：${where}`),
        ),
        h('div', { className: 'lz-row' },
          h('button', { className: 'lz-btn', type: 'button', disabled: busy === 'ai' || !prompt.trim(), onClick: generate }, busy === 'ai' ? '生成中…' : '生成配图'),
        ),
        image?.name ? h('div', { className: 'lz-ai-preview' },
          h('img', { src: assetUrl(image.name), alt: '' }),
          onInsertImage ? h('button', { className: 'lz-btn', type: 'button', onClick: insertImage }, '再次插入正文') : null,
        ) : null,
      ),
    )
  }

  /* ------------------------------ 发布 ------------------------------ */

  function PublishPanel({ note, onClose, settings }) {
    const [platforms, setPlatforms] = useState(['wechat', 'xiaohongshu', 'x', 'toutiao'])
    const [variants, setVariants] = useState(null)
    const [busy, setBusy] = useState('')
    const [results, setResults] = useState(null)
    const [error, setError] = useState('')
    const [copied, setCopied] = useState('')

    useEffect(() => {
      let alive = true
      api.get(`/post?id=${encodeURIComponent(note.id)}`)
        .then((result) => { if (alive) setVariants(result.variants || {}) })
        .catch(() => {})
      return () => { alive = false }
    }, [note.id])

    const toggle = (id) => setPlatforms((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id])

    const run = async (dryRun) => {
      setBusy(dryRun ? 'bundle' : 'publish'); setError(''); setResults(null)
      try {
        const result = await api.post('/publish', { id: note.id, platforms, dryRun })
        setResults(result.results || [])
      } catch (caught) { setError(String(caught?.message ?? caught)) } finally { setBusy('') }
    }

    const copyCaption = async (platformId) => {
      const variant = variants?.[platformId]
      if (!variant) return
      const text = variant.text || variant.markdown || ''
      const ok = await copyRich(`<pre>${text.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]))}</pre>`, text)
      setCopied(ok ? `${PLATFORMS.find((item) => item.id === platformId)?.label || platformId} 文案已复制` : '复制失败')
      setTimeout(() => setCopied(''), 2400)
    }

    const account = (id) => (id === 'wechat'
      ? (settings?.accounts?.wechat?.hasSecret ? '已配置' : '未配置 AppSecret')
      : id === 'x'
        ? (settings?.accounts?.x?.hasToken ? '已配置' : '未配置令牌')
        : '导出发布包')

    return h(Sheet, {
      title: '发布',
      subtitle: '公众号与 X 可直接发布；小红书、头条号、抖音生成发布包与文案。',
      onClose,
      footer: h('div', { className: 'lz-sheet-actions' },
        copied ? h('span', { className: 'lz-muted' }, copied) : null,
        h('button', { className: 'lz-btn', type: 'button', disabled: busy !== '', onClick: () => run(true) }, busy === 'bundle' ? '生成中…' : '生成发布包'),
        h('button', { className: 'lz-primary', type: 'button', disabled: busy !== '' || platforms.length === 0, onClick: () => run(false) },
          busy === 'publish' ? '正在发布…' : '开始发布'),
      ),
    },
      error ? h(Notice, { kind: 'error' }, error) : null,
      h('div', { className: 'lz-platform-list' },
        ...PLATFORMS.map((item) => {
          const variant = variants?.[item.id]
          const issues = variant?.issues || []
          const on = platforms.includes(item.id)
          return h('div', { key: item.id, className: 'lz-platform-row', 'data-on': String(on) },
            h('button', { className: 'lz-checkbox', type: 'button', 'aria-pressed': String(on), onClick: () => toggle(item.id) }, on ? h(Icon, { name: 'check' }) : null),
            h('div', { className: 'lz-platform-main' },
              h('span', { className: 'lz-platform-name' }, item.label),
              h('span', { className: 'lz-platform-meta' }, `${account(item.id)}${variant ? ` · ${[...(variant.text || variant.markdown || '')].length} 字` : ''}`),
              issues.length > 0 ? h('span', { className: 'lz-platform-issue' }, issues.join('；')) : null,
            ),
            h('button', { className: 'lz-btn lz-btn-quiet', type: 'button', onClick: () => copyCaption(item.id) }, '复制文案'),
          )
        }),
      ),
      results ? h('section', { className: 'lz-block' },
        h('h4', null, '结果'),
        ...results.map((row) => h('div', { key: row.platform, className: 'lz-result', 'data-ok': String(row.ok) },
          h('span', { className: 'lz-result-name' }, row.label || row.platform),
          h('span', { className: 'lz-result-detail' }, row.error || row.detail || (row.ok ? '完成' : '失败')),
        )),
      ) : null,
    )
  }

  /* ------------------------------ 设置 ------------------------------ */

  function SettingsPanel({ settings, onClose, onSaved }) {
    const [draft, setDraft] = useState(() => shape(settings))
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [message, setMessage] = useState('')

    function shape(value) {
      const source = value || {}
      return {
        postsRoot: source.postsRoot && source.customized ? source.postsRoot : '',
        llmProvider: source.llm?.provider || 'none',
        llmEndpoint: source.llm?.endpoint || '',
        llmModel: source.llm?.model || '',
        llmApiKey: '',
        persona: source.voice?.persona || '',
        styleRules: source.voice?.styleRules || '',
        bannedWords: source.voice?.bannedWords || '',
        visualStyle: source.voice?.visualStyle || 'editorial',
        provider: source.image?.provider || 'none',
        endpoint: source.image?.endpoint || '',
        model: source.image?.model || '',
        apiKey: '',
        appId: source.accounts?.wechat?.appId || '',
        appSecret: '',
        author: source.accounts?.wechat?.author || '',
        bearerToken: '',
      }
    }

    const set = (patch) => setDraft((current) => ({ ...current, ...patch }))

    const save = async () => {
      setBusy(true); setError(''); setMessage('')
      try {
        const payload = {
          postsRoot: draft.postsRoot,
          llm: {
            provider: draft.llmProvider,
            endpoint: draft.llmEndpoint,
            model: draft.llmModel,
            ...(draft.llmApiKey ? { apiKey: draft.llmApiKey } : {}),
          },
          voice: {
            persona: draft.persona,
            styleRules: draft.styleRules,
            bannedWords: draft.bannedWords,
            visualStyle: draft.visualStyle,
          },
          image: {
            provider: draft.provider,
            endpoint: draft.endpoint,
            model: draft.model,
            ...(draft.apiKey ? { apiKey: draft.apiKey } : {}),
          },
          accounts: {
            wechat: {
              appId: draft.appId,
              author: draft.author,
              ...(draft.appSecret ? { appSecret: draft.appSecret } : {}),
            },
            x: { ...(draft.bearerToken ? { bearerToken: draft.bearerToken } : {}) },
          },
        }
        const result = await api.post('/settings', payload)
        setMessage('已保存')
        onSaved?.(result.settings)
        setDraft(shape(result.settings))
      } catch (caught) { setError(String(caught?.message || caught)) } finally { setBusy(false) }
    }

    const field = (label, value, onChange, extra = {}) => h('label', { className: 'lz-field' },
      h('span', null, label),
      h('input', { className: 'lz-input', type: 'text', value, onChange: (event) => onChange(event.target.value), ...extra }),
    )
    const textarea = (label, value, onChange, extra = {}) => h('label', { className: 'lz-field' },
      h('span', null, label),
      h('textarea', {
        className: 'lz-input lz-textarea-small', value,
        onChange: (event) => onChange(event.target.value), ...extra,
      }),
    )

    return h(Sheet, {
      title: '设置',
      subtitle: '保存位置、AI 写作模型、文风档案、生图接口与发布账号都只存在本机。',
      onClose,
      footer: h('div', { className: 'lz-sheet-actions' },
        message ? h('span', { className: 'lz-muted' }, message) : null,
        h('button', { className: 'lz-primary', type: 'button', disabled: busy, onClick: save }, busy ? '保存中…' : '保存'),
      ),
    },
      error ? h(Notice, { kind: 'error' }, error) : null,
      h('section', { className: 'lz-block' },
        h('h4', null, '笔记保存位置'),
        field('目录（留空用默认）', draft.postsRoot, (value) => set({ postsRoot: value }), { placeholder: settings?.defaultPostsRoot || '' }),
        h('p', { className: 'lz-muted' }, `默认：${settings?.defaultPostsRoot || '…'}`),
        h('p', { className: 'lz-muted' }, `当前生效：${settings?.postsRoot || '…'}${settings?.customized ? '（自定义）' : '（默认）'}`),
        h('p', { className: 'lz-muted' }, '只影响之后的新笔记；已有笔记不会被移动。'),
      ),
      h('section', { className: 'lz-block' },
        h('h4', null, 'AI 写作模型'),
        h('p', { className: 'lz-muted' }, '标题工坊、去 AI 味润色、爆款拆解与大纲扩写用它；留空则只跑本地确定性引擎。'),
        h('label', { className: 'lz-field' },
          h('span', null, '接口'),
          h('select', {
            className: 'lz-input', value: draft.llmProvider,
            onChange: (event) => set({ llmProvider: event.target.value }),
          },
            h('option', { value: 'none' }, '不使用（只跑本地引擎）'),
            h('option', { value: 'openai' }, 'OpenAI 兼容接口（含 Magpie 网关）'),
            h('option', { value: 'custom' }, '自定义接口'),
          ),
        ),
        field('接口地址', draft.llmEndpoint, (value) => set({ llmEndpoint: value }), { placeholder: 'http://127.0.0.1:3425/v1' }),
        field('模型', draft.llmModel, (value) => set({ llmModel: value }), { placeholder: 'auto/gpt-6.1-sol 或 deepseek-chat' }),
        field(settings?.llm?.hasKey ? '密钥（已保存，留空不修改）' : '密钥', draft.llmApiKey, (value) => set({ llmApiKey: value }), { type: 'password', placeholder: '本机接口可留空；远程接口填 sk-… 或 magpie 令牌' }),
      ),
      h('section', { className: 'lz-block' },
        h('h4', null, '个人文风档案'),
        h('p', { className: 'lz-muted' }, '会被写进每次 AI 生成的系统提示词，让产出像你自己写的。'),
        textarea('作者人设与定位', draft.persona, (value) => set({ persona: value }), { rows: 3, placeholder: '例如：一线研发工程师，写技术复盘与效率工具，语气克制、爱用短句' }),
        textarea('句式与风格偏好', draft.styleRules, (value) => set({ styleRules: value }), { rows: 3, placeholder: '例如：少用形容词，多用具体数字；每段不超过三行；结尾留一个问题' }),
        textarea('禁用词表（逗号分隔）', draft.bannedWords, (value) => set({ bannedWords: value }), { rows: 2, placeholder: '例如：赋能, 抓手, 闭环, 颠覆式' }),
        h('label', { className: 'lz-field' },
          h('span', null, '全文配图画风'),
          h('select', {
            className: 'lz-input', value: draft.visualStyle,
            onChange: (event) => set({ visualStyle: event.target.value }),
          },
            h('option', { value: 'editorial' }, '编辑插画（浅灰蓝墨色）'),
            h('option', { value: 'minimal-flat' }, '极简矢量'),
            h('option', { value: 'warm-film' }, '胶片人文'),
            h('option', { value: 'tech-diagram' }, '科技等轴'),
          ),
        ),
      ),
      h('section', { className: 'lz-block' },
        h('h4', null, 'AI 生图'),
        h('label', { className: 'lz-field' },
          h('span', null, '接口'),
          h('select', {
            className: 'lz-input', value: draft.provider,
            onChange: (event) => set({ provider: event.target.value }),
          },
            h('option', { value: 'none' }, '不使用（只生成离线封面）'),
            h('option', { value: 'openai' }, 'OpenAI 兼容接口'),
            h('option', { value: 'custom' }, '自定义接口'),
          ),
        ),
        field('接口地址', draft.endpoint, (value) => set({ endpoint: value }), { placeholder: 'https://api.openai.com/v1 或 http://127.0.0.1:3425/v1' }),
        field('模型', draft.model, (value) => set({ model: value }), { placeholder: 'gpt-image-2 或 auto/gpt-image-2' }),
        field(settings?.image?.hasKey ? '密钥（已保存，留空不修改）' : '密钥', draft.apiKey, (value) => set({ apiKey: value }), { type: 'password', placeholder: '本机接口可留空；远程接口填 sk-… 或 magpie 令牌' }),
      ),
      h('section', { className: 'lz-block' },
        h('h4', null, '公众号'),
        field('AppID', draft.appId, (value) => set({ appId: value })),
        field(settings?.accounts?.wechat?.hasSecret ? 'AppSecret（已保存，留空不修改）' : 'AppSecret', draft.appSecret, (value) => set({ appSecret: value }), { type: 'password' }),
        field('作者署名', draft.author, (value) => set({ author: value })),
      ),
      h('section', { className: 'lz-block' },
        h('h4', null, 'X'),
        field(settings?.accounts?.x?.hasToken ? '访问令牌（已保存，留空不修改）' : '访问令牌', draft.bearerToken, (value) => set({ bearerToken: value }), { type: 'password' }),
        h('p', { className: 'lz-muted' }, '需要具备 write 权限的用户上下文令牌。'),
      ),
    )
  }

  return { Sheet, TypesetPanel, ImagesPanel, PublishPanel, SettingsPanel, Chips, WECHAT_THEMES, COVER_THEMES, PLATFORMS }
}

export const PANELS_CSS = `
.lz-sheet-backdrop{position:absolute;inset:0;background:#00000028;display:flex;justify-content:flex-end;z-index:20}
.lz-sheet{width:min(520px,100%);height:100%;background:var(--background,Canvas);color:var(--foreground,CanvasText);display:flex;flex-direction:column;border-left:1px solid color-mix(in srgb,currentColor 10%,transparent);box-shadow:-12px 0 40px #00000012;animation:lz-slide .18s ease-out}
.lz-sheet[data-wide="true"]{width:min(720px,100%)}
@keyframes lz-slide{from{transform:translateX(16px);opacity:.4}to{transform:none;opacity:1}}
.lz-sheet-head{display:flex;align-items:flex-start;gap:12px;padding:20px 22px 14px;border-bottom:1px solid color-mix(in srgb,currentColor 8%,transparent)}
.lz-sheet-title{flex:1;min-width:0}
.lz-sheet-title h3{margin:0;font-size:16px;font-weight:600;letter-spacing:-.2px}
.lz-sheet-title p{margin:5px 0 0;font-size:12px;line-height:1.6;opacity:.55}
.lz-sheet-body{flex:1;min-height:0;overflow-y:auto;padding:18px 22px 28px;display:flex;flex-direction:column;gap:16px}
.lz-sheet-foot{padding:12px 22px;border-top:1px solid color-mix(in srgb,currentColor 8%,transparent)}
.lz-sheet-actions{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap}
.lz-chips{display:flex;flex-wrap:wrap;gap:6px}
.lz-chip-btn{border:1px solid color-mix(in srgb,currentColor 12%,transparent);background:transparent;color:inherit;font:inherit;font-size:12px;padding:4px 11px;border-radius:999px;cursor:pointer;opacity:.7}
.lz-chip-btn:hover{opacity:1}
.lz-chip-btn[data-on="true"]{background:color-mix(in srgb,currentColor 9%,transparent);border-color:color-mix(in srgb,currentColor 30%,transparent);opacity:1}
.lz-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.lz-muted{font-size:12px;line-height:1.6;opacity:.5;margin:0}
.lz-notice{margin:0;padding:9px 12px;border-radius:6px;font-size:12px;line-height:1.6;background:color-mix(in srgb,currentColor 5%,transparent)}
.lz-notice[data-kind="warn"]{background:#C98A2E14;color:#8A5B12}
.lz-notice[data-kind="error"]{background:#C0392B12;color:#A02C1F}
.lz-preview-wrap{margin-top:4px}
.lz-preview-paper{background:#FBFAF8;color:#3A4250;border:1px solid color-mix(in srgb,currentColor 8%,transparent);border-radius:8px;padding:26px 24px;max-width:560px}
.lz-preview-text{margin:0;white-space:pre-wrap;font-family:inherit;font-size:14px;line-height:1.85;color:inherit}
.lz-preview-loading{padding:40px 0;text-align:center;font-size:12px;opacity:.45}
.lz-preview-thread{display:flex;flex-direction:column;gap:10px}
.lz-tweet{display:flex;gap:10px;padding:12px 14px;border:1px solid color-mix(in srgb,currentColor 8%,transparent);border-radius:8px;background:color-mix(in srgb,currentColor 2%,transparent)}
.lz-tweet-index{flex:0 0 20px;font-size:11px;opacity:.4;padding-top:3px}
.lz-tweet p{margin:0;white-space:pre-wrap;font-size:14px;line-height:1.7}
.lz-block{border-top:1px solid color-mix(in srgb,currentColor 8%,transparent);padding-top:16px;display:flex;flex-direction:column;gap:10px}
.lz-block:first-of-type{border-top:0;padding-top:0}
.lz-block h4{margin:0;font-size:13px;font-weight:600;opacity:.8}
.lz-field{display:flex;flex-direction:column;gap:5px;font-size:12px}
.lz-field>span{opacity:.55}
.lz-input{width:100%;box-sizing:border-box;border:1px solid color-mix(in srgb,currentColor 14%,transparent);background:transparent;color:inherit;font:inherit;font-size:13px;padding:7px 10px;border-radius:6px;outline:none}
.lz-input:focus{border-color:color-mix(in srgb,currentColor 38%,transparent)}
/* 原生下拉弹层由浏览器/系统绘制，不继承 .lz-input 的透明背景；
   不显式给 option 配色时，深色模式下就是「白底白字」看不见。这里把
   背景与文字成对写死为同一套宿主色，弹层无论被画成浅色还是深色都可读。 */
select.lz-input{appearance:auto;background-color:var(--background,Canvas);color:var(--foreground,CanvasText);cursor:pointer}
.lz-input option,.lz-input optgroup{background-color:var(--background,Canvas);color:var(--foreground,CanvasText)}
.lz-input option:checked,.lz-input option:hover{background-color:color-mix(in srgb,currentColor 14%,var(--background,Canvas));color:var(--foreground,CanvasText)}
.lz-textarea-small{resize:vertical;line-height:1.7;min-height:72px}
.lz-inline-field{display:inline-flex;align-items:center;gap:6px}
.lz-input-inline{width:80px;padding:4px 8px;font-size:12px}
.lz-primary{border:1px solid color-mix(in srgb,currentColor 26%,transparent);background:color-mix(in srgb,currentColor 10%,transparent);color:inherit;font:inherit;font-size:13px;padding:6px 14px;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.lz-primary:hover{background:color-mix(in srgb,currentColor 14%,transparent)}
.lz-primary:disabled{opacity:.4;cursor:default}
.lz-primary svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.lz-cover-preview{margin-top:6px;max-width:260px;border-radius:8px;overflow:hidden;border:1px solid color-mix(in srgb,currentColor 10%,transparent)}
.lz-cover-preview svg{display:block;width:100%;height:auto}
.lz-ai-preview{display:flex;flex-direction:column;gap:8px;align-items:flex-start}
.lz-ai-preview img{max-width:100%;border-radius:8px;border:1px solid color-mix(in srgb,currentColor 10%,transparent)}
.lz-slots{display:flex;flex-wrap:wrap;gap:6px}
.lz-slot{display:inline-flex;align-items:center;gap:6px;border:1px solid color-mix(in srgb,currentColor 12%,transparent);background:transparent;color:inherit;font:inherit;font-size:12px;padding:4px 10px;border-radius:6px;cursor:pointer;opacity:.7}
.lz-slot[data-on="true"]{opacity:1;background:color-mix(in srgb,currentColor 8%,transparent)}
.lz-slot-ratio{opacity:.5;font-size:11px}
.lz-platform-list{display:flex;flex-direction:column;gap:2px}
.lz-platform-row{display:flex;align-items:center;gap:10px;padding:10px 8px;border-radius:6px}
.lz-platform-row[data-on="true"]{background:color-mix(in srgb,currentColor 3%,transparent)}
.lz-checkbox{width:18px;height:18px;flex:0 0 18px;border:1px solid color-mix(in srgb,currentColor 24%,transparent);border-radius:4px;background:transparent;color:inherit;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
.lz-platform-row[data-on="true"] .lz-checkbox{background:color-mix(in srgb,currentColor 14%,transparent);border-color:color-mix(in srgb,currentColor 40%,transparent)}
.lz-checkbox svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.lz-platform-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.lz-platform-name{font-size:13px}
.lz-platform-meta{font-size:11px;opacity:.45}
.lz-platform-issue{font-size:11px;color:#8A5B12}
.lz-btn-quiet{padding:3px 8px;font-size:12px;opacity:.7}
.lz-result{display:flex;gap:10px;font-size:12px;padding:6px 0;border-bottom:1px solid color-mix(in srgb,currentColor 6%,transparent)}
.lz-result-name{flex:0 0 76px;opacity:.7}
.lz-result-detail{flex:1;overflow-wrap:anywhere;opacity:.6}
.lz-result[data-ok="true"] .lz-result-detail{opacity:.75}
`

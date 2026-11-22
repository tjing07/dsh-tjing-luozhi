/**
 * The platform catalog: the single source of truth for both the renderers and
 * the instructions the model reads. Keeping limits here means the model is
 * never told a rule the code does not enforce.
 */

/** @typedef {{ id: string, label: string, kind: string, delivery: string, limits: object, notes: string[] }} Platform */

/** @type {Record<string, Platform>} */
export const PLATFORMS = {
  wechat: {
    id: 'wechat',
    label: '微信公众号',
    kind: 'html',
    delivery: 'api',
    limits: { titleMax: 64, bodyMax: 20000, imageMax: 100 },
    notes: [
      '正文必须是全内联样式的富文本；外部样式表与 class 会被编辑器丢弃。',
      '正文图片需先上传素材库换成微信域名 URL，外链图片可能被屏蔽。',
      '认证号可用素材/草稿/发布接口；未认证号部分接口受限。',
    ],
  },
  xiaohongshu: {
    id: 'xiaohongshu',
    label: '小红书',
    kind: 'text',
    delivery: 'export',
    limits: { titleMax: 20, bodyMax: 1000, imageMax: 18, tagMax: 10 },
    notes: [
      '标题不超过 20 字，正文不超过 1000 字，超出会被截断。',
      '首图 3:4 决定点击率，正文图最多 18 张，顺序即发布顺序。',
      '个人号没有开放内容接口，交付的是就绪包裹（文案 + 图序）。',
    ],
  },
  x: {
    id: 'x',
    label: 'X',
    kind: 'thread',
    delivery: 'api',
    limits: { tweetMax: 280, tweetCountMax: 25 },
    notes: [
      '每条不超过 280 字；超过时拆成线程。',
      '免费档每月写入条数有限，额度不足时退化为导出。',
    ],
  },
  toutiao: {
    id: 'toutiao',
    label: '头条号',
    kind: 'text',
    delivery: 'export',
    limits: { titleMax: 30, bodyMax: 2000, imageMax: 20 },
    notes: [
      '标题不超过 30 字。',
      '个人号没有开放内容接口，交付的是就绪包裹（文案 + 图序）。',
      '正文过长会截断，长文请在头条编辑器里粘贴 Markdown 转换后的富文本。',
    ],
  },
  douyin: {
    id: 'douyin',
    label: '抖音图文',
    kind: 'text',
    delivery: 'export',
    limits: { titleMax: 30, bodyMax: 1000, imageMax: 35 },
    notes: [
      '竖版图优先，文案越短越好。',
      '开放平台发布需要企业开发者资质，个人号走导出包裹。',
    ],
  },
  blog: {
    id: 'blog',
    label: '静态博客',
    kind: 'markdown',
    delivery: 'file',
    limits: { titleMax: 200, bodyMax: 1000000 },
    notes: ['原样输出 Markdown，可直接提交到仓库。'],
  },
}

/** Every platform id, in catalog order. */
export const PLATFORM_IDS = Object.keys(PLATFORMS)

/**
 * Read one platform, rejecting unknown ids with a message that lists the valid set.
 * @param {string} id - platform id.
 * @returns {Platform} the catalog entry.
 */
export function getPlatform(id) {
  const platform = PLATFORMS[id]
  if (!platform) {
    throw new Error(`unknown platform ${JSON.stringify(id)}; expected one of ${PLATFORM_IDS.join(', ')}`)
  }
  return platform
}

/**
 * Compact catalog rows for the model, without the prose notes.
 * @returns {Array<object>} one row per platform.
 */
export function platformRows() {
  return PLATFORM_IDS.map((id) => {
    const platform = PLATFORMS[id]
    return {
      id: platform.id,
      label: platform.label,
      output: platform.kind,
      delivery: platform.delivery,
      limits: platform.limits,
    }
  })
}

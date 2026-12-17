/**
 * End-to-end demo against the real library: creates one post, renders every
 * platform variant and writes browser previews. Run with `node test/demo.mjs`.
 */

const plugin = await import('../index.js')

const registered = []
plugin.apply({ tools: { register: (definition) => { registered.push(definition); return () => {} } } })
const tool = registered[0]
const call = (args) => tool.execute(args, {})

const article = `# 为什么我不再囤笔记软件

我数过，我的笔记软件里躺着三百多篇收藏，真正回看的不到十篇。

收藏的那一刻很爽，像知识已经属于我。但知识不会因为收藏而属于我——只有写出来、用起来，才算数。

## 后来我改了一件事

**每收藏一篇，必须写下一句自己的话。**

- 写不出来，说明我没读懂，那就别收藏
- 写得出来，这句话本身就是笔记，收藏只是索引
- 一个月后回看，能用的正是这些自己写的话

> 输入过剩、输出为零，是这个时代最普遍的自我欺骗。

我把这条规矩贴在显示器边上。三个月下来，收藏数从三百降到四十，但真正用上的想法，比过去三年加起来还多。

## 三个具体做法

1. **收藏前先写一句**：写不出来就不收藏
2. **每周清理一次**：把没有自己那句话的条目全删掉
3. **每月回看一次**：只回看自己写的那句话，不看原文

| 做法 | 三个月后 |
| --- | --- |
| 收藏数量 | 300 → 40 |
| 实际调用 | 几乎为零 → 每周 2-3 次 |

笔记不是仓库，是工作台。仓库越大越安心，工作台越干净越好用。
`

const created = await call({
  action: 'create',
  title: '为什么我不再囤笔记软件',
  markdown: article,
  tags: ['效率写作', '笔记方法', 'AI'],
  platforms: ['wechat', 'xiaohongshu', 'x', 'douyin'],
  summary: '收藏三百篇不如写一篇：把笔记从仓库改成工作台。',
})
console.log('created:', created.summary)

const id = created.data.id

const rendered = await call({ action: 'render', id })
console.log('\nrender:')
console.log(rendered.summary)

const previews = await call({ action: 'preview', id, platforms: ['wechat', 'xiaohongshu', 'x'] })
console.log('\npreview:')
console.log(previews.summary)

console.log('\nid=' + id)

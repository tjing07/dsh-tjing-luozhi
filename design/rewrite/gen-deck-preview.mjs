import { renderDeckDocument } from '../../lib/deck.js'
import { writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const outDir = join(here, 'deck-preview')
mkdirSync(outDir, { recursive: true })

const post = {
  title: '端侧大模型量化综述：在手机上跑大模型，难在哪里',
  tags: ['量化', '端侧', 'LLM'],
  body: `# 端侧大模型量化综述：在手机上跑大模型，难在哪里

> 内存带宽，而非算力，才是端侧推理真正的天花板。

## 一、为什么量化是生死线

- **隐私**：照片与对话不出设备，处理即焚
- **延迟**：首 token 时延低于 300ms，人眼才觉得「即时」
- **成本**：推理边际成本趋近于零，能力才能普惠
- **功耗**：电池不告急，体验才立得住

## 二、权重与激活的分工

4bit 权重量化已是成熟工艺；真正困难的是激活值的动态范围。

\`\`\`text
W4A8: weight 4bit + activation 8bit
  ↓ 精度损失 0.8%  (W4A16: 1.9%)
\`\`\`

| 方案 | 精度损失 | 适用 |
| --- | :---: | --- |
| W4A16 | 1.9% | 通用 |
| W4A8 | 0.8% | 高吞吐 |
| W8A8 | 0.3% | 保精度 |

![端侧推理示意](assets/style-tech-diagram.jpg "图 1 · 端侧推理的内存带宽瓶颈")

### 2.1 动态范围

> 不同层的激活分布差异极大，一刀切的方案必然顾此失彼。

## 三、展望

- 激活量化仍在快速演进
- 端云协同是务实路线
- 你的记忆，由你自己掌管
`,
}

for (const theme of ['ink', 'jade', 'vermilion']) {
  const { html } = renderDeckDocument(post, { theme, scale: 0.55 })
  writeFileSync(join(outDir, `deck-${theme}.html`), html)
  console.log(`written deck-${theme}.html`)
}

// 复制配图到预览目录
for (const f of ['style-tech-diagram.jpg']) {
  const src = join(here, '..', 'mockup', 'assets', f)
  if (existsSync(src)) { mkdirSync(join(outDir, 'assets'), { recursive: true }); copyFileSync(src, join(outDir, 'assets', f)) }
}

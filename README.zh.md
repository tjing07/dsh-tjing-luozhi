# 落纸 (dsh-tjing-luozhi)

在 DSH 里写 Markdown，顺手排版、配图、做讲稿、搞调研、派 Agent，一屏搞定。

## v2 工作台

左侧图标栏五个模块一键切换，右上角皮肤菜单六种风格现场换：

| 模块 | 作用 |
|---|---|
| **写作** | 三栏：文稿列表 / 实时排版编辑器 / 检查器。输入停 0.8 秒自动写盘，换笔记不丢光标；检查器有标题工坊、去 AI 味润色等 AI 工具与图位规划 |
| **讲稿** | Markdown 结构自动推导幻灯大纲（封面/章节/要点/引言/代码/表格），胶片流逐页预览，八套主题一键切换，导出独立 HTML 讲稿 |
| **图库** | 按文章标题与小节规划图位（封面 + 插图），四画风（编辑插画/极简矢量/胶片人文/科技等轴）选择即重算提示词，生成后一键插入正文 |
| **调研** | 主题调研扩写大纲、爆款文章拆解（钩子/结构/金句）、灵感收件箱升级，产出全部落内容库 |
| **Agent** | 任务台账 + 派单提示词：写下目标选好角色（墨/星/采/简），复制提示词粘进对话，DSH Agent 执行后用 `agents op=record` 回报进展，作战室实时看到阶段与日志 |

编辑器里正文实时呈现标题、强调、列表、引用和代码样式，光标移入一行显示源码，移开隐藏标记，不需要切换预览。

完整能力与验证边界见 [产品说明](docs/PRODUCT.zh.md)、重构方案见 [REBUILD.md](docs/REBUILD.md)。

## 安装

在 DSH 的**插件**页选择「添加插件」，填入本目录的绝对路径；或用 `plugin_manager` 工具的 `install_bundle` 指向本目录。

改了 `client.js` 或 `index.js` 之后需要重载插件才生效（插件管理里关闭再启用本插件，或重启 DSH）。

## 工具动作

| action | 作用 |
|---|---|
| `platforms` | 列出六个平台的字数、图片、交付方式规范 |
| `list` / `read` | 列出内容库 / 读一篇正文与元数据 |
| `create` / `update` | 新建 / 修改标题、正文、标签、状态 |
| `render` / `preview` | 生成各平台版本文件 / 可打开的预览页 |
| `images` | 配图建议、离线封面、AI 生图、精准插入（`op`: plan / cover / generate / insert） |
| `publish` | 生成发布包或调用已配置的平台接口（`dryRun` 只预演） |
| `agents` | Agent 任务台账（`op`: dispatch / list / read / record / remove） |
| `ideas` / `viral` / `assistant` / `metrics` | 灵感库 / 爆款拆解 / 写作助手 / 发布复盘 |
| `trash` | 移入可恢复备份，不永久删除 |
| `settings` | 查看保存目录与账号配置状态 |

## 皮肤

六种设计语言全部 token 化（`src/design-tokens.js`），面板右上角随时切换并记忆：

书房（纸墨）/ 画布（深色工坊）/ 无界面（极简）/ macOS 白昼 / **玉青（默认）**/ 暖白（纸感）。

改默认皮肤：编辑 `src/design-tokens.js` 的 `DEFAULT_SKIN` 一行即可。

## 内容库

默认 `~/.dsh/luozhi`，可用 `LUOZHI_HOME`、`LUOZHI_POSTS`、`LUOZHI_CONFIG` 覆盖。

```
~/.dsh/luozhi/
  settings.json        本机配置（目录、生图接口、账号）
  posts/<id>/
    post.md            唯一事实源（front matter + Markdown 正文）
    assets/            配图与封面
    variants/          派生文件（deck.html 讲稿、平台版本），可随时重建
    publish/           发布包（文案 + 图片 + 发布说明）
  agents.json          Agent 任务台账
  teardowns.json       爆款拆解历史
  trash/               可恢复的回收备份
```

## 开发

```bash
npm ci --ignore-scripts
npm run build          # 源码打包为 client.js
npm test               # 25 个测试文件：编辑器、设计系统、五模块、接口、Host、状态机
```

## 许可

MIT

# 落纸 (dsh-tjing-luozhi)

在 DSH 里写 Markdown，顺手排版、配图、发布。

单栏写作台里实时呈现标题、强调、列表、引用和代码样式，光标移入一行显示源码，移开隐藏标记，不需要切换预览。右上角「更多」菜单提供排版预览、AI 配图、发布、删除与设置。笔记存本机，改动自动写回磁盘。

完整能力与验证边界见 [产品说明](docs/PRODUCT.zh.md)。

## 安装

在 DSH 的**插件**页选择「添加插件」，填入本目录的绝对路径；或用 `plugin_manager` 工具的 `install_bundle` 指向本目录。

## 面板

| 入口 | 作用 |
|---|---|
| 排版预览… | 公众号 / 小红书 / X / 头条号 / 抖音 / 博客六种排版，公众号另有三套主题，一键复制到平台 |
| AI 配图… | 离线封面（三风格、可另存 PNG）、配图建议、调用 AI 生图接口 |
| 发布… | 公众号建草稿、X 发线程、其余平台生成发布包与可复制文案 |
| 设置… | 笔记目录、AI 生图接口、公众号与 X 账号 |

## 工具动作

| action | 作用 |
|---|---|
| `platforms` | 列出六个平台的字数、图片、交付方式规范 |
| `list` / `read` | 列出内容库 / 读一篇正文与元数据 |
| `create` / `update` | 新建 / 修改标题、正文、标签、状态 |
| `render` / `preview` | 生成各平台版本文件 / 可打开的预览页 |
| `images` | 配图建议、离线封面、AI 生图（`op`: plan / cover / generate） |
| `publish` | 生成发布包或调用已配置的平台接口（`dryRun` 只预演） |
| `trash` | 移入可恢复备份，不永久删除 |
| `settings` | 查看保存目录与账号配置状态 |

## 内容库

默认 `~/.dsh/luozhi`，可用 `LUOZHI_HOME`、`LUOZHI_POSTS`、`LUOZHI_CONFIG` 覆盖。

```
~/.dsh/luozhi/
  settings.json        本机配置（目录、生图接口、账号）
  posts/<id>/
    post.md            唯一事实源（front matter + Markdown 正文）
    assets/            配图与封面
    variants/          派生文件，可随时重建
    publish/           发布包（文案 + 图片 + 发布说明）
  trash/               可恢复的回收备份
```

## 开发

```bash
npm ci --ignore-scripts
npm run build          # 源码打包为 client.js
npm test               # 13 个测试：编辑器、配置、配图、发布、接口、面板、Host
```

## 许可

MIT

# 落纸 v2 · 重构总体方案

> 目标：推翻现有面板层，重写为统一个人工作台。**只保留五大模块：写作 / 讲稿 PPT / 图库 / 调研 / Agent**。
> 设计语言待用户从 6 版风格稿（A–F）中选定；本方案与风格无关。
> 旧插件版本 0.0.1（包名 `dsh-tjing-luozhi`），新版本号从 **0.1.0** 起跳，标志架构换代。

## 一、诊断：现在为什么不行

| 症状 | 根因 |
|---|---|
| 面板塞进侧边栏里，写作空间被压扁 | client.js 把整个工作台做成 keyed panel（单栏），没有独立主界面层 |
| 功能不可发现 | 排版/配图/发布全藏在「更多」菜单的抽屉里（panels.js 36KB 的抽屉堆叠） |
| 视觉廉价 | 无设计系统：颜色随手写、无 token、无圆角/间距/字重阶梯 |
| 模块没有主线 | 灵感库/爆款拆解/发布/复盘全部平铺，写作的「主角感」被稀释 |
| 交互链条长 | 写→排→配→发每步都要开抽屉、切 tab、点确认 |

## 二、新架构：Host 不动骨架，Client 全新

### 2.1 保留（这些是资产，验证过、测试全绿）

- **`lib/` 全部 16 个模块**：store / render / images / publish / ai-assistant / compliance / cards / metrics / ideas / viral / markdown / platforms / config / settings / editor-store / api —— 数据、渲染、发布与安全边界都已打磨
- **`lib/api.js` 的 HTTP 契约**：路由、GET/POST 分离、`x-luozhi-request` 保护 —— 客户端只换皮，接口不动
- **`src/live-editor.js` + `live-tables.js`**：CodeMirror 6 实时渲染（块级装饰走 StateField 的踩坑经验在 CONTRACT.md）
- **`test/` 17 个测试**：全部保留继续跑

### 2.2 重写（真正的问题所在）

- **`src/client.js` + `src/panels.js`（75KB）→ 全部推倒**，换成全新 `src/app.js` 骨架：
  ```
  src/
  ├── app.js            # 应用骨架：路由（5 模块）、布局、全局状态
  ├── design-tokens.js  # 设计系统：色板/字号/间距/圆角/阴影 token（风格选型后填充）
  ├── modules/
  │   ├── write/        # 写作（3 栏：文稿列表 / 编辑画布 / 检查器）
  │   ├── deck/         # 讲稿 PPT（胶片流 / 可编辑画布 / 主题）
  │   ├── gallery/      # 图库（风格预审 / 生成 / 入库）
  │   ├── research/     # 调研（问题输入 / 执行 / 综述产出）
  │   └── agents/       # Agent 作战室（编队 / 任务卡 / 日志）
  ├── editor/           # 从 live-editor.js 改造：主题 token 接入
  └── panels/           # 轻量化：只剩发布 sheet 和设置 sheet
  ```
- **新增 `lib/deck.js`**（PPT 引擎，新核心资产）：
  - `planDeck(post)` → 从 Markdown 结构生成幻灯大纲（标题页/章节页/要点页/引用页/结尾页）
  - `renderDeckHtml(slides, theme)` → 可编辑 HTML 讲稿（单文件、无依赖）
  - `exportPptx(slides, theme)` → 生成 .pptx（Python 端 python-pptx 或 JS 端最小 OOXML 写入，选型在实现时定）
  - 复用 `lib/render.js` 的 THEMES（八套排版主题直接成为讲稿主题）

### 2.3 数据流（不变的部分画清楚）

```
┌─────────── 浏览器（新 UI）───────────┐      ┌────────── Host ──────────┐
│ app.js 路由 → 5 模块组件              │      │ lib/api.js 路由不变      │
│ design-tokens.js（风格 token）        │◄────►│ lib/store.js 内容库      │
│ editor/（CodeMirror + 主题）          │ HTTP │ lib/render.js 排版      │
│ modules/*（各模块视图）               │      │ lib/images.js 配图      │
└──────────────────────────────────────┘      │ lib/deck.js（新）PPT     │
                                              │ lib/publish.js 发布     │
                                              └─────────────────────────┘
```

写作模块继续「输入即保存」（0.8s 防抖落盘，换 id 不重挂编辑器）；
讲稿模块读同一篇 `post.md`，派生文件写 `variants/deck.html`、`exports/*.pptx`；
图库模块统一管理 `assets/` + 风格预审批量小图；
调研模块产出写 `research/<id>.md`（新目录，属库内数据）；
Agent 模块只做「指挥与监控」：调 DSH 会话工具派任务，任务状态走 jobs/subagent 通道（Host 侧新增轻量 `lib/agents.js` 代理查询）。

### 2.4 发布链路收编

旧 ideas/viral/metrics（灵感库/爆款拆解/复盘）不再有独立面板，收编为：
- 灵感 → 写作模块左栏底部「灵感盒」（只读列表 + 一键转文稿）
- 爆款拆解 → 调研模块的一个 tab
- 复盘 metrics → 发布 sheet 完成后的「记录数据」入口

## 三、目录与数据布局

```
~/.dsh/luozhi/
├── posts/<id>/{post.md, assets/, variants/, exports/}
├── research/<id>.md          # 新：调研产出
├── trash/                    # 可恢复回收
└── settings.json             # 配置（含新增 deck 主题默认、agents 策略）
```

## 四、落地顺序（依赖排序）

1. **M0 设计 token 层**（等风格选型）→ design-tokens.js + 编辑器主题接入
2. **M1 应用骨架**：app.js 路由 + 5 模块空壳 + 布局（玻璃双层结构）→ 浏览器可切换
3. **M2 写作模块**：3 栏布局 + live-editor 接入 + 自动保存链路（旧能力回填）
4. **M3 图库 + 讲稿**：风格预审页 + lib/deck.js + 可编辑画布
5. **M4 调研 + Agent**：调研视图 + agents 代理
5. **M5 发布 sheet + 设置 sheet**：收编旧 panels 的发布功能
6. **M6 验证**：`npm test` 全绿 + 浏览器加载截图自查 + 真机核对

## 五、验收标准

- [x] 侧边栏进入即全屏工作台（keyed main panel 替换为 app shell，模块注册协议不变）
- [x] 5 模块切换流畅，状态不丢（图标栏路由 + 各模块独立数据壳）
- [x] 写作：输入即保存、实时排版、配图入正文、删除保护（panel-state 真实状态机验证）
- [x] 讲稿：Markdown → 可编辑 HTML 讲稿 → 导出 deck.html（api.mjs 落盘断言）
- [x] 图库：图位规划 → 四画风 → 生成 → 入库 → 插入正文（gallery-module 22 项）
- [x] 调研：主题大纲 / 爆款拆解 / 灵感升级 → 写入内容库（research-module 31 项）
- [x] Agent：派发任务、看进度/日志、收结果（agents 台账 46 项 + 工具链路端到端验证）
- [x] `npm test` 全绿（25 个测试文件）
- [x] 热重载验证：plugin_manager 关/开 tjing-luozhi 后，工具枚举含 agents，
      dispatch→record→remove 真实调用成功；GET/POST /deck 与 GET /agents 路由 200
- [ ] 真机浏览器视觉：Web GUI 需登录令牌（401），待用户在已登录会话打开落纸面板确认视觉
- [ ] 风格选型：六皮肤 token 化（默认 jade），等用户选定后改一行 DEFAULT_SKIN

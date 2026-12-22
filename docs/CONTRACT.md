# 落纸 0.5 内部契约（Host ⇄ Client）

本文件只记录模块之间的数据形状，供并行开发对齐。实现细节以代码为准。

## 目录

- 内容库根：`LUOZHI_HOME || ~/.dsh/luozhi`
- 笔记目录：配置的 `postsRoot` → `LUOZHI_POSTS` → `<库根>/posts`
- 配置文件：`LUOZHI_CONFIG || <库根>/settings.json`（JSON，原子写入，权限 600）
- 每篇笔记：`<postsRoot>/<id>/{post.md, variants/, assets/, publish/}`

## 配置形状（lib/config.js）

```json
{
  "postsRoot": "",
  "image": {
    "provider": "none",
    "endpoint": "https://api.openai.com/v1",
    "model": "",
    "apiKey": "",
    "size": "1024x1024"
  },
  "accounts": {
    "wechat": { "appId": "", "appSecret": "", "author": "", "apiBase": "https://api.weixin.qq.com" },
    "x": { "bearerToken": "", "apiBase": "https://api.x.com" }
  }
}
```

上述为旧配置的最小示例。`llm` 与 `image` 各增加 `route`（`magpie` / `direct`，留空兼容旧配置）、`protocol`、`credentialId`、`alternate`（未激活的另一条连接，不用于自动重试）。`image` 可选 `outputSize` 和 `quality`。新密钥单独由 DSH credentials 存储；凭据记录按模块、连接方式、服务商及地址隔离。`apiKey` 只为兼容旧配置保留。

对外（给浏览器）只返回脱敏视图：

```json
{
  "postsRoot": "…", "defaultPostsRoot": "…", "customized": false,
  "image": { "provider": "none", "endpoint": "…", "model": "", "size": "…", "hasKey": false },
  "accounts": {
    "wechat": { "appId": "", "author": "", "apiBase": "…", "hasSecret": false },
    "x": { "apiBase": "…", "hasToken": false }
  }
}
```

模块导出：

- `readConfig()` → 完整配置（含密钥，仅 Host 内部使用）
- `publicSettings()` → 上面的脱敏视图（含 `postsRoot`/`defaultPostsRoot`/`customized`）
- `saveConfig(patch)` → 深合并 + 校验 + 原子写入，返回脱敏视图；非法值抛错
- `configPath()` → 配置文件绝对路径
- `applyConfig()` → 把配置里的 `postsRoot` 应用到 store/settings 运行时（模块加载时调用一次，保存后再调用）

## 排版（lib/render.js）

- `THEMES` → `{ ink, mist, paper, jade, indigo, vermilion, violet, amber }` 八套主题；
  `THEME_IDS` 为 id 数组。前四套低饱和，后四套（indigo/vermilion/violet/amber）高饱和，切换时标题色一眼可见。
- `renderWechatHtml(blocks, { theme, footnotes, macCode })` → 公众号全内联样式 HTML（无 class/外部样式）。
  H1 带主题色下划线、H2 带左侧色条 + 主题色文字、H3 主题色，引用/代码/表格/图片均卡片化。
- `renderRichHtml(blocks, meta, { theme, platform })` → 可视化富文本预览 HTML（本地预览用，非发布内容），
  供小红书/头条/抖音/博客在「排版预览」抽屉里显示；带大标题 masthead、标签 chips、主题色小标题。
- `renderXiaohongshu` / `renderThread` / `renderToutiao` / `renderDouyin` → 各平台的纯文本 caption/线程，
  仍用于复制与发布（`variant.text`），与上面的 `variant.html` 预览并存。
- `previewDocument(platformId, variant, meta)` → 独立预览页 HTML。

## 配图（lib/images.js）

- `planImages(post, { visualStyle? })` → `{ style, slots: [{ id, role, ratio, anchorHeading, prompt, caption }] }`
  - `role`: `cover` | `inline` | `tail`；`ratio`: `"3:4"` | `"16:9"` | `"1:1"`
  - `inline` 位带 `anchorHeading`（对应二级标题），插入时用它定位
- `coverSvg({ title, subtitle, tags, theme, width, height })` → SVG 字符串（离线、确定性、无网络）
  - `theme`: `ink` | `mist` | `paper`
- `saveCover(post, { svg, theme })` → `{ path, name }`，写入 `assets/cover-<theme>.svg`
- `saveImageBytes(post, { buffer, ext, slot })` → `{ path, name }`，写入 `assets/<slot>-<ts>.<ext>`
- `insertImageAtAnchor(body, imageUrl, { anchorHeading, position, alt })` → 新正文；三种落点：
  - `position: 'top'` → 文首（封面用；正文以与标题同名的一级标题开头时落在该行之下）
  - 带 `anchorHeading` 且命中二级标题 → 该小节首段之后
  - 其余 → 追加文末（尾图）
- `generateImage({ prompt, size })` → `{ buffer, ext }`；`provider === 'none'` 时抛出可读错误
- Magpie / OpenAI 兼容生图请求：`POST <endpoint>/images/generations`，JSON `{ model, prompt, size, n: 1, response_format: 'b64_json' }`，
  头 `authorization: Bearer <apiKey>`（本机网关且密钥为空时不发该头）；响应 `{ data: [{ b64_json }] }` 或 `{ data: [{ url }] }`（再 GET 取字节）。
  兼容模式按接口反馈处理可选参数。OpenAI 原生 GPT Image 不发送 `response_format`；Gemini 使用 `x-goog-api-key`、`models/{id}:generateContent` 和 `inlineData`。直连模式不回退 Magpie。

## 发布（lib/publish.js）

- `deliveryOf(platformId)` → `api` | `export`
- `prepareBundle(post)` → 写 `publish/`（`wechat.html`、`xiaohongshu.txt`、`x-thread.txt`、`toutiao.txt`、`blog.md`、`images/`、`发布说明.md`），
  返回 `{ dir, files: [{ platform, label, path }] }`
- `publishWechat(post, account)` → `{ ok, mediaId, draftId }`；先取 `access_token`，再上传封面素材，再建草稿
- `publishX(post, account)` → `{ ok, ids: string[] }`；逐条 `POST /2/tweets`，后一条用 `reply.in_reply_to_tweet_id`
- `publishPost(post, { platforms, dryRun })` → `{ ok, results: [{ platform, label, mode, ok, detail, error? }] }`
  - `mode`: `api` | `export`
  - `dryRun: true` 只生成发布包与检查，不发外部请求

## 编辑器约束（src/live-editor.js）

- **块级替换装饰只能来自 StateField**：`Decoration.replace({ block: true })` 由 ViewPlugin 提供时，
  CodeMirror 渲染期直接抛 `RangeError: Block decorations may not be specified via plugins`，整批装饰失效
  （表格用 `tableField`、图片用 `imageField`，两者都是 StateField）。
- 块级装饰不要写纵向 `margin`（CodeMirror 用它计算行高），间距用 `padding`。
- 图片高度加载后才确定，`img` 的 `load` 事件里必须 `view.requestMeasure()`。
- 正文里的图片只渲染 `/api/luozhi/asset`、`http(s)` 与同源相对路径；`javascript:`、`data:` 一律不挂载。

## Host 激活约束（踩过的坑）

- **不要导出 `Config`**：Cordis 在激活前会执行 `Config['~standard'].validate(raw)`，
  只接受 schemastery schema。普通对象会让插件在 `apply` 之前就抛
  `Cannot read properties of undefined (reading 'validate')`，结果是 Host 半区整体不加载、
  工具和 HTTP 路由都不存在，而浏览器里的侧边栏面板照常渲染，只能看到「内容库接口未就绪」。
  本插件没有运行时依赖、拿不到 schemastery，因此 patch 里的 `postsRoot` 由 `apply` 就地校验（只认字符串）。
- 路由通过 `ctx.inject(['connection'], scope => scope.connection.fetch.register({ path, methods, requestBody, fetch }))`
  注册；路径必须在 `/api` 前缀下，且按 pathname 精确匹配。`connection` 服务可能比插件晚出现，必须用 `inject` 等待。

## HTTP 路由（lib/api.js，前缀 `/api/luozhi`）

GET/HEAD：

- `/posts` → `{ library, posts }`
- `/post?id=` → `{ post, meta, variants }`（`variants` 已应用平台级微调）
- `/settings` → `{ settings: publicSettings() }`
- `/settings/llm` → `{ llm, image, keyStore }`；每项只有 `route`、`revision`、`magpie`、`direct`。各连接含 `endpoint`、`protocol`、`model`、`hasKey`、`outputSize` 和 `quality`，不返回密钥及底层凭据标识。
- `/settings/model` → `{ llm: { provider, model, local, configured, canConfigureLocal } }`，不返回密钥、地址或其他账户信息
- `/settings/image-model` → `{ image: { provider, model, local, configured, canConfigureLocal } }`，只读生图接口的脱敏信息
- `/render?id=&platform=&theme=&footnotes=&macCode=` → `{ platform, label, issues, variant }`
  - `variant.html` 对公众号是发布用内联 HTML，对小红书/头条/抖音/博客是预览用富文本 HTML（`renderRichHtml`）；
    X 不生成 `variant.html`（线程用 `variant.tweets`）。`theme` 接受 `THEME_IDS` 全部 8 个 id。
- `/images/plan?id=&style=` → `{ style, slots }`
- `/asset?id=&name=` → 图片字节（`content-type` 按扩展名）
- `/ideas` → `{ ideas }`；`/teardowns` → `{ teardowns }`；`/cards?id=` → `{ slides }`

POST（需 `x-luozhi-request: 1` + 同源 + `content-type: application/json`）：

- `/post` `{ id?, title, body, tags?, summary? }` → `{ ok, created, post }`（无 `id` 新建，有 `id` 覆盖保存）
- `/post/meta` `{ id, op: 'override'|'metric', platform?, title?, body?, digest?, views?… }` → `{ ok, meta, variants? }`
- `/settings` `{ postsRoot?, llm?, voice?, image?, accounts? }` → `{ ok, settings }`
- `/settings/llm` `{op:'models',kind:'llm'|'image',draft}` 仅查询用户所选接口。`{op:'save',changes:{llm?:draft,image?:draft}}` 只更新提交的区域，全部预校验并在一次写盘内保存；`draft` 含 `revision`、`route`、该通道的连接参数及可选的新 `apiKey`。密钥与接入授权只在用户界面提交，旧 `/settings` 不接受新模型密钥。
- `/settings/model` `{ op: 'models' }` 从已配置的文本接口读取可选 ID，返回 `{ models }`；`{ op: 'set-model', model, previous? }` 仅切换落纸模型名，返回 `{ llm }`，不会触发推理
- `/settings/model` `{ op: 'connect-local', endpoint, model }` 仅允许用户首次接入本机免密网关；已有连接或存有密钥时拒绝更改地址。
- `/settings/image-model` 同样支持 `models`、`set-model`、`connect-local`，仅读写 `image`；列表按输出类型筛选，缺少标注时按接口或名称判断。保存返回 `{ image }`，不会发起生图。
- `/trash` `{ id }` → `{ ok, id, trashed, path }`
- `/images/cover` `{ id, theme? }` → `{ ok, path, name, svg }`
- `/images/save` `{ id, dataUrl, slot? }` → `{ ok, path, name }`（浏览器 canvas 光栅化后的 PNG）
- `/images/generate` `{ id, prompt, slot?, size? }` → `{ ok, path, name }`
- `/images/insert` `{ id, name, anchorHeading?, position?, alt? }` → `{ ok, body, name, anchorHeading, placed: 'top'|'anchor'|'tail', chars }`
  - 把已落盘的附件按落点写回正文并返回新正文，客户端据此同步编辑器（这是「配图完成后文章里能看到图」的链路）
  - `position: 'top'` 优先于 `anchorHeading`；未给 `position` 时行为不变（命中锚点落小节，否则文末）
- `/publish` `{ id, platforms, dryRun? }` → `{ ok, results }`
- `/ideas` `{ op: 'create'|'clip'|'update'|'trash'|'promote', … }` → `{ ok, idea?, clipped? }`
- `/teardowns` `{ op: 'analyze'|'trash'|'create-post', … }` → `{ ok, teardown? }`
- `/assistant` `{ op: 'titles'|'polish'|'outline'|'compliance', … }` → `{ ok, … }`
- `/cards` `{ op: 'render'|'save', id, theme? }` → `{ ok, slides?, total? }`
- `/report/options` → `{ ai, palettes, blocks }`
- `/report/projects` / `/report/project?projectId=` → 讲解稿项目列表 / 单个项目
- `/report/outline` `{ id?, prompt, material?, audience?, purpose?, sections?, density?, mode? }` → `{ ok, report, mode, warning }`；`mode=local` 原文直出，`mode=ai` 调用写作模型
- `/report/project` `{ projectId?, revision, draft }` → `{ ok, project }`（`draft.report` 为讲解稿文档模型）
- `/report/trash` `{ projectId, revision }` → 移入可恢复备份
- `/report/export` `{ report, palette? }` → 导出单文件讲解稿 HTML（`<uuid>.report.html`），经 `/deck/file?id=` 下载

## 平台

`wechat` 公众号 · `xiaohongshu` 小红书 · `x` · `toutiao` 头条号 · `douyin` 抖音图文 · `blog` 静态博客

- `wechat`：`api`，HTML 内联样式
- `x`：`api`，线程
- `xiaohongshu` / `toutiao` / `douyin` / `blog`：`export`，发布包

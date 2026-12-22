# 落纸插件：本地 Git 维护约定

- 本目录是落纸插件的独立仓库，不在 flitr APK 项目内开发。
- 每次修改完成并通过相应验证后，对本次改动执行 `git add`，保持已确认的改动进入暂存区。
- 用户当前只要求本地维护：不要自动执行 `git commit`、配置提交身份、添加远程或推送。需要这些操作时另行取得用户明确指示。
- **公网身份红线**：永远不要将用户真实姓名、系统自动推断的姓名或私有邮箱写入提交、标签、文档或推送到公网。需要提交时，显式使用本仓库既有的公开作者别名 `hijoywell` 和已有公开邮箱；推送前核对所有待推送提交的作者与提交者。若误推，必须重写全部受影响提交并清理旧引用与对象，不能只改最新提交。
- 源码位于 `src/`；修改客户端源码后执行 `npm run build` 更新 `client.js`，并将源码和构建产物一起暂存。
- 验证使用 `npm test`；依赖目录、环境秘密和临时文件不纳入版本管理。

## 每次改动后必须验证（含 UI）

- 功能：`npm test` 通过；改了客户端要 `npm run build` 重建 `client.js`，再 `plugin_manager set_plugin` 让 DSH 重载。
- **UI 改动必须在真实 DSH 窗口里核对**：改完 reload 后，用 CUA 截 DSH 窗口（必要时切到「落纸」面板）确认实际渲染到位——圆角、裁剪、对齐、间距都要看；只看 verify 页或 `getComputedStyle` 不算。
- verify 页（`verify/verify-host.html`）只能当辅助，宿主样式可能覆盖插件 CSS（必要时加更具体的选择器 / `!important`）。
- 验证后把截图留档，并把源码、`client.js` 一起 `git add`。

## 踩坑记录（2026-12-20）

### DSH 全局 `corner-shape` 把圆和胶囊画成 superellipse —— 「不够圆」的元凶

- DSH 主题 `dsh-client-ui-theme/src/styles/corner-shape.css` 里有一条全局规则：
  `@supports (corner-shape: superellipse(1.5)) { :root { --dsw-corner-shape: superellipse(1.5) } *, *::before, *::after { corner-shape: var(--dsw-corner-shape) } }`
- 它把所有圆角画成 superellipse(1.5)（介于圆弧和 squircle 之间）—— 原注释：*a superellipse deforms a circle into a squircle and squares off capsule ends*。
- 症状：`getComputedStyle` 里 `border-radius:26px`、`height:52px` 都正确，但看起来不是半圆；`border-radius:50%` 的按钮变成 squircle。加 `!important`、换 `999px` 都没用（值本来就没被覆盖）。
- 解决：给要画正圆 / 胶囊的元素加 **`corner-shape: round`**（`.lz-research-askbar`、`.lz-research-askbar-go`、`.lz-research-url`、`.lz-research-url-go` 都已加）。DSH 自己的注释也写了：full-round 形状要自己配 `corner-shape: round` 退出。
- verify 页没有这条宿主 CSS，所以 verify 里看着圆 ≠ DSH 里圆。验证时要在 verify 页注入这条全局规则模拟宿主，或者直接看真机。

### sticky 被父容器约束 → 露出半截

- `.lz-research-askbar` 曾 `position:sticky; bottom:6px` 放在 `.lz-research-qa` 里：sticky 受包含块约束，长内容里浮不上来，只露出半截 → 看起来也不圆。
- 解决：追问条移出滚动区，做成 `.lz-research-askdock` 底部固定条（始终完整可见）。

### 教训

- 计算样式对 ≠ 视觉对：`getComputedStyle` 只能证明声明值，证明不了最终画出来的形状（还有 corner-shape、裁剪、宿主样式）。
- 必须看 DSH 真机截图；verify 页只能当辅助。

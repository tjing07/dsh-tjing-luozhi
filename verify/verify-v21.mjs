const task = await createTaskSpace("luozhi v2.1 verify");
const page = task.page("p1");
await page.goto("http://127.0.0.1:41903/verify/verify-host.html?v=" + Date.now());
await page.waitForTimeout(4000);
// 1) 主页
const home = await page.evaluate(() => ({
  hasHome: Boolean(document.querySelector(".lz-home")),
  heroTitle: document.querySelector(".lz-home-hero h1")?.textContent,
  stats: document.querySelectorAll(".lz-home-stat").length,
  entries: document.querySelectorAll(".lz-home-entry").length,
  notes: document.querySelectorAll(".lz-home-note").length,
  agentRows: document.querySelectorAll(".lz-home-agent").length,
  defaultModule: document.querySelector(".lz-app")?.dataset.module,
  errors: (window.__verifyErrors ?? []).slice(0, 3),
}));
console.log("HOME:", JSON.stringify(home, null, 1));
console.log("shot:", await page.screenshot({ path: "D:/Users/80054321/Documents/aios/dsh-tjing-luozhi/design/rewrite/shots/v21-home.png" }));

// 2) 全屏
await page.evaluate(() => {
  const btn = [...document.querySelectorAll(".lz-rail-btn")].find((b) => b.getAttribute("aria-label") === "全屏");
  btn?.click();
});
await page.waitForTimeout(600);
const focus = await page.evaluate(() => ({
  focusMode: document.querySelector(".lz-app")?.dataset?.focusMode,
  bodyClass: document.body.classList.contains("lz-focus-mode"),
  appFixed: getComputedStyle(document.querySelector(".lz-app")).position,
}));
console.log("FULLSCREEN:", JSON.stringify(focus));
console.log("shot:", await page.screenshot({ path: "D:/Users/80054321/Documents/aios/dsh-tjing-luozhi/design/rewrite/shots/v21-focus.png" }));
// 退出全屏
await page.evaluate(() => {
  const btn = [...document.querySelectorAll(".lz-rail-btn")].find((b) => b.getAttribute("aria-label") === "退出全屏");
  btn?.click();
});

// 3) 皮肤按钮（调色板图标 + 菜单可见性）
await page.evaluate(() => {
  const btn = [...document.querySelectorAll(".lz-rail-btn")].find((b) => b.getAttribute("aria-label") === "切换皮肤");
  btn?.click();
});
await page.waitForTimeout(400);
const skin = await page.evaluate(() => {
  const list = document.querySelector(".lz-skin-list");
  const rect = list?.getBoundingClientRect();
  return {
    menuVisible: list?.dataset.open === "true" && (rect?.width ?? 0) > 0,
    menuTop: rect?.top, menuLeft: rect?.left,
    options: list?.querySelectorAll(".lz-skin-opt").length,
  };
});
console.log("SKIN:", JSON.stringify(skin));
await page.evaluate(() => { [...document.querySelectorAll(".lz-skin-opt")].find((o) => o.textContent.includes("书房"))?.click() });
await page.waitForTimeout(400);
console.log("shot:", await page.screenshot({ path: "D:/Users/80054321/Documents/aios/dsh-tjing-luozhi/design/rewrite/shots/v21-skin-study.png" }));

// 4) 主页入口 → 讲稿（引导 + 文章切换）
await page.evaluate(() => { [...document.querySelectorAll(".lz-rail-btn")].find((b) => b.getAttribute("aria-label") === "主页")?.click() });
await page.waitForTimeout(300);
await page.evaluate(() => { [...document.querySelectorAll(".lz-home-entry")].find((e) => e.textContent.includes("讲稿"))?.click() });
await page.waitForTimeout(1500);
const deck = await page.evaluate(() => ({
  hasDeck: Boolean(document.querySelector(".lz-deck")),
  guide: document.querySelector(".lz-deck-bar")?.textContent?.includes("左侧选页"),
  postSelect: Boolean(document.querySelector(".lz-deck-strip-head select")),
  slides: document.querySelectorAll(".lz-deck-card").length,
  iframe: Boolean(document.querySelector(".lz-deck-canvas iframe")),
}));
console.log("DECK:", JSON.stringify(deck));
console.log("shot:", await page.screenshot({ path: "D:/Users/80054321/Documents/aios/dsh-tjing-luozhi/design/rewrite/shots/v21-deck.png" }));
console.log("done");

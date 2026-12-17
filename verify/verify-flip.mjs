const task = await createTaskSpace("luozhi skin flip");
const page = task.page("p1");
await page.goto("http://127.0.0.1:41903/verify/verify-host.html?flip=" + Date.now());
await page.waitForTimeout(3500);
// 点调色板
await page.evaluate(() => {
  [...document.querySelectorAll(".lz-rail-btn")].find((b) => b.getAttribute("aria-label") === "切换皮肤")?.click();
});
await page.waitForTimeout(400);
const state = await page.evaluate(() => {
  const list = document.querySelector(".lz-skin-list");
  const rect = list?.getBoundingClientRect();
  const vh = window.innerHeight;
  return {
    visible: list && getComputedStyle(list).display !== "none",
    top: Math.round(rect?.top ?? -1),
    bottom: Math.round((rect?.top ?? 0) + (rect?.height ?? 0)),
    viewportH: vh,
    fitsInViewport: rect ? (rect.top >= 0 && rect.top + rect.height <= vh) : false,
    options: list?.querySelectorAll(".lz-skin-opt").length,
    optTexts: [...(list?.querySelectorAll(".lz-skin-opt") ?? [])].map((o) => o.textContent.trim()),
  };
});
console.log("FLIPPED:", JSON.stringify(state, null, 1));
console.log("shot:", await page.screenshot({ path: "D:/Users/80054321/Documents/aios/dsh-tjing-luozhi/design/rewrite/shots/v22-skin-flipped.png" }));

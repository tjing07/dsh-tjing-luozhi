const task = await useTaskSpace("luozhi skin popover");
const page = task.page("p1");
await page.goto("http://127.0.0.1:41903/verify/verify-host.html?s=" + Date.now());
await page.waitForTimeout(3500);
// 点击调色板
await page.evaluate(() => {
  [...document.querySelectorAll(".lz-rail-btn")].find((b) => b.getAttribute("aria-label") === "切换皮肤")?.click();
});
await page.waitForTimeout(400);
const state = await page.evaluate(() => {
  const list = document.querySelector(".lz-skin-list");
  const rect = list?.getBoundingClientRect();
  const rail = document.querySelector(".lz-rail");
  const railRect = rail?.getBoundingClientRect();
  return {
    visible: list && getComputedStyle(list).display !== "none",
    inRail: rail?.contains(list) ?? false,
    rect: rect ? { top: Math.round(rect.top), left: Math.round(rect.left), w: Math.round(rect.width), h: Math.round(rect.height) } : null,
    railRight: railRect?.right,
    outsideRail: rect && railRect ? rect.left > railRect.right - 10 : null,
    options: list?.querySelectorAll(".lz-skin-opt").length,
    optTexts: [...(list?.querySelectorAll(".lz-skin-opt") ?? [])].map((o) => o.textContent.trim()),
  };
});
console.log("POPOVER:", JSON.stringify(state, null, 1));
console.log("shot:", await page.screenshot({ path: "D:/Users/80054321/Documents/aios/dsh-tjing-luozhi/design/rewrite/shots/v22-skin-popover.png" }));

// 点书房换肤
await page.evaluate(() => { [...document.querySelectorAll(".lz-skin-opt")].find((o) => o.textContent.includes("书房"))?.click() });
await page.waitForTimeout(500);
const after = await page.evaluate(() => ({
  menuClosed: getComputedStyle(document.querySelector(".lz-skin-list")).display === "none",
  skin: document.querySelector(".lz-app")?.dataset.lzSkin,
  bg: getComputedStyle(document.querySelector(".lz-app")).getPropertyValue("--lz-bg").trim(),
}));
console.log("AFTER PICK:", JSON.stringify(after));
console.log("shot:", await page.screenshot({ path: "D:/Users/80054321/Documents/aios/dsh-tjing-luozhi/design/rewrite/shots/v22-skin-applied.png" }));
console.log("done");

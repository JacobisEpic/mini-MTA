import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.on("pageerror", console.error);
  await p.goto(process.env.TEST_URL || "http://localhost:3000/?day=Weekday");
  await p.waitForSelector(".marker:visible");
  await p.tap("#play");
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  const snap = async (name) => {
    await p.waitForTimeout(900);
    await p.screenshot({ path: "/tmp/" + name + ".png" });
  };
  assert.equal(await p.locator(".landmark:visible").count(), 0);
  await snap("open");
  await p.tap("#filters");
  await p.tap("#places");
  await snap("panel");
  await p.selectOption("#visit", "0");
  await p.waitForSelector(".landmark:visible");
  await snap("sky");
  assert(
    await p
      .locator(".landmark", { hasText: "Empire State Building" })
      .first()
      .isVisible(),
  );
  await p.tap("#filters");
  await p.tap("#under");
  await p.tap("#routes");
  await p.tap("#done");
  await p.waitForSelector(".marker:visible", { state: "hidden" });
  await p.tap("#filters");
  await p.selectOption("#line", "G");
  assert.match(await p.innerText("article"), /G Line/);
  await p.tap("article .stationRow:first-of-type");
  await p.tap("#close");
  assert.equal(await p.inputValue("#line"), "G");
  await p.fill(".search input", "Times Square");
  assert.equal(await p.locator("#results .stationRow").count(), 1);
  await p.tap("#results .stationRow");
  assert.equal(await p.inputValue("#line"), "");
  await p.tap("#close");
  await p.setViewportSize({ width: 844, height: 390 });
  await p.tap("#filters");
  await p.tap("#places");
  await p.selectOption("#visit", { label: "Yankee Stadium" });
  await snap("stadium");
  await p.setViewportSize({ width: 360, height: 780 });
  await p.tap("#filters");
  await p.selectOption("#visit", { label: "Coney Island Wonder Wheel" });
  await snap("wonder");
  await p.tap("#filters");
  await p.selectOption("#visit", { label: "Unisphere" });
  await snap("globe");
} finally {
  await b.close();
}

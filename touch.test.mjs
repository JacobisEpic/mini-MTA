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
  await p.tap("#filters");
  await p.tap("#info");
  await p.tap(".search input");
  await p.fill(".search input", "Coney Island");
  for (const selector of [".search input", "#day"])
    assert.equal(
      await p.locator(selector).evaluate((el) => getComputedStyle(el).fontSize),
      "16px",
    );
  await p.tap("#results button:first-child", { timeout: 8000 });
  await p.waitForSelector("article:has-text('Scheduled departures')");
  await p.tap("#close");
  await p.tap("#filters");
  await p.tap("#minus");
  await p.tap("#done");
  await p.waitForTimeout(900);
  const positions = () =>
    p
      .locator(".marker:visible")
      .evaluateAll((els) => els.map((el) => el.style.transform));
  const before = await positions();
  assert(before.length);
  await p.touchscreen.tap(195, 422);
  await p.waitForTimeout(900);
  console.log(await p.innerText("article"));
  assert.deepEqual(await positions(), before);
  assert.equal(await p.evaluate(() => visualViewport.scale), 1);
  await p.screenshot({ path: "/tmp/tap.png" });
  await p.tap(".search input");
  await p.screenshot({ path: "/tmp/focus.png" });
} finally {
  await b.close();
}

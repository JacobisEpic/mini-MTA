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
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(process.env.TEST_URL || "http://localhost:3000/?day=Weekday");
  await p.waitForSelector(".marker:visible");
  await p.tap("#play");
  const badge = p.locator(".marker:visible");
  let verified = false;
  for (const el of await badge.all()) {
    const box = await el.boundingBox();
    if (!box || box.y < 145 || box.y > 640 || box.x > 350) continue;
    const destination = (await el.getAttribute("title")).split(" to ").at(-1);
    await el.tap();
    await p.waitForSelector("article:visible");
    assert((await p.innerText("#detail h2")).includes(destination));
    console.log("Verified train selection to", destination);
    verified = true;
    break;
  }
  assert(verified);
  await p.tap("#close");
  await p.tap("#filters");
  await p.tap("#routes");
  await p.waitForSelector(".marker:visible", { state: "hidden" });
  await p.tap("#under");
  await p.tap("#routes");
  await p.tap("#done");
  await p.waitForSelector(".marker:visible");
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}

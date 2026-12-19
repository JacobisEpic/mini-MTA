import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  p.setDefaultTimeout(60000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const url = process.env.TEST_URL || "http://localhost:3000/?day=Weekday";
  const live = !url.includes("day=");
  const snap = async (name) =>
    p.screenshot({ path: "/tmp/" + (live ? "feed" : "sched") + name + ".png" });
  await p.goto(url);
  await p.waitForSelector("#map.compact .marker:visible", { timeout: 60000 });
  if (live)
    await p.waitForSelector("#replay[data-state=live]", { timeout: 60000 });
  const labels = () => p.locator(".marker:visible").count();
  const start = await labels();
  console.log("Overview", start, await p.innerText("#replay"));
  await p.tap("#play");
  await snap("start");
  await p.tap("#filters");
  await p.tap("#network");
  await p.waitForSelector(".marker:visible", { state: "hidden" });
  await snap("wide");
  await p.tap("#filters");
  await p.tap("#reset");
  await p.waitForSelector(".marker:visible");
  await p.tap("#filters");
  await p.tap("#plus");
  await p.tap("#done");
  await p.waitForSelector("#map:not(.compact) .marker:visible");
  console.log("Zoomed", await labels());
  assert((await labels()) > start);
  await snap("zoom");
  const positions = () =>
    p
      .locator(".marker:visible")
      .evaluateAll((els) => els.map((el) => el.style.transform));
  const before = await positions();
  await p.tap("#play");
  await p.waitForFunction(
    (prev) =>
      [...document.querySelectorAll(".marker:not([hidden])")].some(
        (el, i) => el.style.transform !== prev[i],
      ),
    before,
  );
  await p.tap("#play");
  await p.fill(".search input", "Times Square");
  assert.equal(await p.locator("#results .stationRow").count(), 1);
  await snap("search");
  await p.tap("#results .stationRow");
  assert.equal(await p.locator(".platform").count(), 4);
  await p.tap("#play");
  if (live) await p.waitForSelector("article:has-text('Upcoming trains')");
  await p.tap('[data-platform="725"]');
  await p.waitForSelector('.platform[data-platform="725"][aria-pressed=true]');
  const seven = await p.locator(".stationHalo").boundingBox();
  await p.tap('[data-platform="127"]');
  await p.waitForSelector('.platform[data-platform="127"][aria-pressed=true]');
  await p.waitForSelector(".stationHalo:visible");
  assert.notDeepEqual(await p.locator(".stationHalo").boundingBox(), seven);
  const switcher = await p.locator(".stationServices").elementHandle();
  console.log(await p.innerText("article"));
  const card = async () => {
    assert(await p.isVisible("article"));
    assert(!(await p.isVisible("#options")));
    assert(
      await p.isVisible('.platform[data-platform="127"][aria-pressed=true]'),
    );
    assert(await p.isVisible(".stationHalo"));
    const groups = p.locator(".directionGroup");
    assert.equal(await groups.count(), 2);
    for (const [i, label] of [/Uptown/, /Downtown/].entries()) {
      const group = groups.nth(i);
      assert.match(await group.locator("h3").innerText(), label);
      for (const row of await group.locator("li").all()) {
        assert.match(await row.locator(".badge").innerText(), /^[123]$/);
        assert(await row.locator("span:not(.badge)").innerText());
        assert.match(await row.locator("b").innerText(), /Due|\d+ min/);
      }
    }
  };
  await card();
  await snap("card");
  await p.tap("#filters");
  await p.waitForTimeout(1600);
  assert(!(await p.isVisible("article")) && (await p.isVisible("#options")));
  await snap("filters");
  await p.tap("#done");
  assert(await switcher.evaluate((el) => el.isConnected));
  await p.tap("#play");
  await card();
  await p.tap("#filters");
  await p.tap("#filters");
  await card();
  await snap("restored");
  assert.deepEqual(errors, []);
  console.log("Passed");
} finally {
  await b.close();
}

// Exercise Safari-specific markup with Chromium and a 390px iPhone user agent.
// This intentionally never launches an external app or claims to run ActivityKit.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { feedURL } from "./realtime.js";
import { fixture, start, date, chosen, meetup } from "./watch-fixtures.js";
import { watchURL } from "./watch-link.js";

const site = process.env.TEST_URL || "http://127.0.0.1:3013/";
const trip = { id: chosen, date, route: "3" };
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  });
  page.setDefaultTimeout(90000);
  const errors = [],
    launches = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("popup", (p) => launches.push(p.url()));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.enable");
  cdp.on("Page.frameRequestedNavigation", ({ url }) => {
    if (url.startsWith("minimta:")) launches.push(url);
  });
  await page.clock.setFixedTime(new Date(start * 1000));
  await page.route("https://api-endpoint.mta.info/**", (route) =>
    route.fulfill({
      contentType: "application/x-protobuf",
      headers: { "access-control-allow-origin": "*" },
      body: fixture({ numbered: route.request().url() === feedURL("") }),
    }),
  );
  await page.goto(watchURL(site, trip));
  const panel = page.locator("#watchPanel");
  await page.waitForSelector('#watchPanel[data-status="active"]');
  const disclosure = panel.locator("#watchHandoff");
  const summary = disclosure.locator("summary");
  const open = disclosure.locator("a#watchOpenApp");
  await summary.waitFor();
  assert.match(await summary.innerText(), /Follow on Lock Screen/);
  assert.equal(await open.isVisible(), false);
  await summary.tap();
  await open.waitFor();
  const text = await disclosure.innerText();
  assert.match(text, /requires.*app.*installed/i);
  assert.match(text, /Share.*Add to Home Screen/i);
  async function check(meet = "") {
    const expected = watchURL(site, { ...trip, meet });
    assert.equal(page.url(), expected);
    const link = await open.getAttribute("href");
    assert.equal(link, "minimta://watch" + new URL(expected).search);
    assert.deepEqual(launches, []);
  }
  await check();
  await page.selectOption("#watchMeet", meetup);
  await check(meetup);
  await open.scrollIntoViewIfNeeded();
  assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await page.screenshot({ path: "/tmp/ios-handoff.png" });
  await page.selectOption("#watchMeet", "127");
  await check("127");
  await page.selectOption("#watchMeet", "");
  await check();
  await page.clock.setFixedTime(new Date((start + 240) * 1000));
  await page.waitForSelector('#watchPanel[data-status="stale"]');
  assert.equal(await open.isVisible(), false);
  assert.deepEqual(launches, []);
  assert.deepEqual(errors, []);
  console.log(
    "390px Safari UA handoff passed: disclosure, shortcut guidance, exact trip and meetup URLs, no automatic launch, stale state",
  );
} finally {
  await browser.close();
}

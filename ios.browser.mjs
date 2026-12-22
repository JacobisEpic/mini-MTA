// Zero-download recipient flow. Chromium emulates the iPhone Safari user agent
// and viewport. Real iOS/WebKit testing remains a separate device check.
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
  // Trap both one-shot and continuous position access before app code runs.
  await page.addInitScript(() => {
    window.locationRequests = [];
    for (const method of ["getCurrentPosition", "watchPosition"]) {
      Object.defineProperty(navigator.geolocation, method, {
        value: () => {
          window.locationRequests.push(method);
          return 0;
        },
      });
    }
  });
  let now = start,
    phase = "initial";
  await page.clock.setFixedTime(new Date(now * 1000));
  await page.route("https://api-endpoint.mta.info/**", (route) =>
    route.fulfill({
      contentType: "application/x-protobuf",
      headers: { "access-control-allow-origin": "*" },
      body: fixture({
        now,
        phase,
        numbered: route.request().url() === feedURL(""),
      }),
    }),
  );
  const shared = watchURL(site, { ...trip, meet: meetup });
  await page.goto(shared);
  const panel = page.locator("#watchPanel");
  const eta = page.locator("#watchETA");
  const minutes = page.locator("#watchMinutes");
  const advice = page.locator("#leaveResult");
  const walking = page.locator("#walkMinutes");
  await page.waitForSelector('#watchPanel[data-status="active"]');
  assert.equal(page.url(), shared);
  assert.equal(
    await panel.getAttribute("data-key"),
    date + "." + encodeURIComponent(chosen),
  );
  assert.equal(
    await page
      .locator('#watchHandoff,#watchOpenApp,a[href^="minimta:"]')
      .count(),
    0,
  );
  assert.equal(await page.inputValue("#watchMeet"), meetup);
  assert(await eta.isVisible());
  assert.match(await eta.innerText(), /72 St[\s\S]*8\s*min/i);
  assert.match(await minutes.innerText(), /\b8\b/);
  assert.match(await page.innerText("#watchStopCount"), /\b3\b/);
  assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await page.screenshot({ path: "/tmp/safari-shared.png" });
  if (!(await page.locator("#leavePlanner summary").isVisible()))
    await page.tap("#watchMore > summary");
  if (!(await walking.isVisible())) await page.tap("#leavePlanner summary");
  await walking.selectOption("5");
  await advice.waitFor();
  await advice.scrollIntoViewIfNeeded();
  const initial = await advice.innerText();
  assert(initial.trim());
  assert.equal(page.url(), shared);
  await page.screenshot({ path: "/tmp/safari-leave.png" });

  // Move across midnight and delay only this exact run by two minutes.
  now += 30;
  phase = "delayed";
  await page.clock.setFixedTime(new Date(now * 1000));
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await page.waitForFunction(() =>
    /\b10\b/.test(document.querySelector("#watchMinutes")?.textContent),
  );
  assert.match(await eta.innerText(), /72 St[\s\S]*10\s*min/i);
  assert.equal(await walking.inputValue(), "5");
  assert(await advice.isVisible());
  assert.notEqual(await advice.innerText(), initial);
  assert.equal(page.url(), shared);

  // Changing the destination never changes the run or exposes walking time.
  await page.selectOption("#watchMeet", "127");
  assert.equal(page.url(), watchURL(site, { ...trip, meet: "127" }));
  assert.match(await eta.innerText(), /Times Sq/);
  await page.selectOption("#watchMeet", meetup);
  assert.equal(page.url(), shared);
  if (!(await page.locator("#leavePlanner summary").isVisible()))
    await page.tap("#watchMore > summary");
  if (!(await walking.isVisible())) await page.tap("#leavePlanner summary");
  await walking.selectOption("5");
  await advice.waitFor();

  await page.clock.setFixedTime(new Date((now + 240) * 1000));
  await page.waitForSelector('#watchPanel[data-status="stale"]');
  assert(!(await eta.isVisible()));
  assert(!(await advice.isVisible()));
  assert.deepEqual(await page.evaluate(() => window.locationRequests), []);
  assert.deepEqual(launches, []);
  assert.deepEqual(errors, []);
  console.log(
    "390px Safari UA passed shared ETA, stop count, walking advice, delayed updates, meetup change and stale state without location or app launch.",
  );
} finally {
  await browser.close();
}

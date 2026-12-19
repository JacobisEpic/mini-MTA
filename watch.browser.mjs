// Run against a local production build. Only GTFS-RT network requests are mocked.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { feedURL } from "./realtime.js";
import { fixture, start, date, chosen, meetup } from "./watch-fixtures.js";

const site = process.env.TEST_URL || "http://127.0.0.1:3013/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const errors = [];
let phase = "initial",
  now = start;
async function open(url, sender = false) {
  // Separate, non-persistent contexts share no cookies, storage or permissions.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const p = await context.newPage();
  p.setDefaultTimeout(90000);
  p.on("pageerror", (error) => errors.push(error.message));
  await p.clock.setFixedTime(new Date(now * 1000));
  await p.route("https://api-endpoint.mta.info/**", async (route) => {
    const numbered = route.request().url() === feedURL("");
    await route.fulfill({
      contentType: "application/x-protobuf",
      headers: { "access-control-allow-origin": "*" },
      body: fixture({ phase, now, numbered }),
    });
  });
  if (sender)
    await p.addInitScript(() => {
      Object.defineProperties(navigator, {
        share: {
          value: async (data) => {
            window.shared = data;
          },
        },
        canShare: { value: () => true },
      });
    });
  await p.goto(url);
  return p;
}
function status(page, state) {
  return page.waitForSelector('#watchPanel[data-status="' + state + '"]');
}
async function eta(p, minutes) {
  await status(p, "active");
  await p.waitForFunction(
    (n) => document.querySelector("#watchETA")?.innerText.includes(n + " min"),
    minutes,
  );
  assert.match(await p.innerText("#watchETA"), /72 St/);
  assert.equal(await p.inputValue("#watchMeet"), meetup);
  assert.equal(await p.innerText(".watchCar:visible"), "3");
  assert.match(await p.innerText(".watchDot.meet"), /72 St/);
  const mapBottom = (await p.locator("#watchPanel").boundingBox()).y;
  const marks = await p
    .locator(".watchCar:visible,.watchDot:visible")
    .evaluateAll((els) =>
      els.map((el) => {
        const { top, bottom, left, right } = el.getBoundingClientRect();
        return { top, bottom, left, right };
      }),
    );
  assert.equal(marks.length, 4);
  for (const m of marks)
    assert(
      m.left >= 0 && m.right <= 390 && m.top >= 0 && m.bottom <= mapBottom,
      "Focused marker obscured: " + JSON.stringify({ m, mapBottom }),
    );
}
function checkLink(link) {
  const url = new URL(link);
  assert.equal(url.origin, new URL(site).origin);
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    watch: chosen,
    date,
    route: "3",
    meet: meetup,
  });
}
try {
  const rider = await open(site, true);
  await rider.waitForSelector('#replay[data-state="live"]');
  await rider.tap("#watchStart");
  await rider.fill(".search input", "Times Square");
  await rider.tap("#results .stationRow");
  // Locate the actual map dot, then dismiss the search card and tap the dot.
  const dot = await rider.locator(".stationHalo:visible").boundingBox();
  await rider.tap("#close");
  await rider.touchscreen.tap(dot.x + dot.width / 2, dot.y + dot.height / 2);
  const rows = rider.locator(".directionGroup .arrivalTrain");
  await rows.nth(1).waitFor();
  assert.equal(await rows.count(), 2);
  assert.match(await rows.nth(0).innerText(), /2 min/);
  assert.match(await rows.nth(1).innerText(), /5 min/);
  await rider.screenshot({ path: "/tmp/mini-station.png" });
  await rows.nth(1).tap();
  await rider.screenshot({ path: "/tmp/mini-preview.png" });
  await rider.tap("#myTrain");
  await status(rider, "active");
  await rider.selectOption("#watchMeet", meetup);
  await rider.screenshot({ path: "/tmp/mini-watch.png" });
  await eta(rider, 8);
  await rider.tap("#watchShare");
  await rider.waitForFunction(() => window.shared?.url);
  const link = await rider.evaluate(() => window.shared.url);
  checkLink(link);
  console.log("Picked second uptown 3 at Times Square and shared", link);
  await rider.tap("#watchClose");
  await rider.waitForSelector("#watchStart");
  assert.equal(new URL(rider.url()).searchParams.has("watch"), false);
  // The original direct train tap is still a first-class way in.
  await rider.fill(".search input", "Times Square");
  await rider.tap("#results .stationRow");
  await rider.tap("#close");
  const direct = rider.locator(".marker:visible").first();
  await direct.tap();
  await rider.tap("#myTrain");
  await status(rider, "active");
  assert.equal(new URL(rider.url()).searchParams.get("route"), "3");
  await rider.context().close();

  const guest = await open(link);
  await eta(guest, 8);
  console.log("Clean context confirmed meetup ETA for 72 St");
  async function refresh(next, delta) {
    now += delta;
    phase = next;
    await guest.clock.setFixedTime(new Date(now * 1000));
    await guest.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
  }
  async function unavailable(state) {
    await status(guest, state);
    assert.doesNotMatch(await guest.innerText("#watchPanel"), /trip ended/i);
    assert.equal(
      await guest.locator(".watchCar:visible,#watchETA:visible").count(),
      0,
    );
    checkLink(guest.url());
    console.log("Handled", phase, "as", state);
  }

  // The second train alone is delayed across New York midnight. The old service
  // date must still resolve and the first train's unchanged ETA must not appear.
  await refresh("delayed", 30);
  await eta(guest, 10);
  checkLink(guest.url());
  console.log("Same service day across midnight, updated meetup ETA");
  // Freeze the feed timestamp and age out the last good update.
  await guest.clock.setFixedTime(new Date((now + 240) * 1000));
  await unavailable("stale");
  await refresh("missing", 270);
  await unavailable("missing");
  await refresh("initial", 30);
  await eta(guest, 8);
  // Same trip ID appears on a new service date. This must not switch the link.
  await refresh("rollover", 30);
  await unavailable("missing");
  await refresh("ambiguous", 30);
  await unavailable("ambiguous");
  await refresh("terminal", 30);
  await status(guest, "ended");
  assert.match(await guest.innerText("#watchState"), /Trip ended/);
  await guest.tap("#watchClose");
  await guest.waitForSelector("#watchStart");
  assert.equal(new URL(guest.url()).searchParams.has("watch"), false);
  assert.deepEqual(errors, []);
  console.log("390px watch flow passed");
} finally {
  await browser.close();
}

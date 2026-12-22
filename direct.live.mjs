// Optional live smoke test. Requires an assigned uptown 3 serving both stops.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { parseWatch } from "./watch-link.js";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(60000);
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:3013/");
  await p.waitForSelector("#replay[data-state=live]");
  await p.tap("#play");
  await p.fill(".search input", "Times Square");
  await p.tap("#results .stationRow");
  await p.waitForSelector('[data-platform="127"][aria-pressed="true"]');
  await p.tap("#directStart");
  await p.fill("#directSearch", "72 St");
  await p.tap('[data-destination="123"]');
  await p.tap('[data-direct-line="3"]');
  const rides = p.locator(".directRide");
  await rides.first().waitFor();
  console.log("Times Square to 72 St", await rides.allInnerTexts());
  await p.screenshot({ path: "/tmp/direct-live.png" });

  // Prefer a later train to avoid one departing while selecting it.
  const key = await rides.last().getAttribute("data-key");
  assert.ok(key, "Each departure must identify its exact run");
  await p.tap('.directRide[data-key="' + key + '"]');
  const panel = p.locator('#watchPanel[data-status="active"]');
  await panel.waitFor();
  const trip = parseWatch(p.url());
  assert.ok(trip?.id);
  assert.match(trip.date, /^\d{8}$/);
  assert.equal(trip.route, "3");
  assert.equal(trip.meet, "123");
  assert.equal(
    key,
    trip.date + "." + encodeURIComponent(trip.id).replaceAll("'", "%27"),
  );
  assert.equal(await panel.getAttribute("data-key"), key);
  assert.equal(await p.inputValue("#watchMeet"), "123");
  assert.match(await p.innerText("#watchETA"), /72 St/);
  assert.deepEqual(errors, []);
  console.log(
    "390px live direct trip passed",
    key,
    await p.innerText("#watchETA"),
  );
} finally {
  await browser.close();
}

// Test actual station and train controls against repeatable GTFS-RT responses.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { feedURL } from "./realtime.js";
import { fixture, start, date, chosen, meetup } from "./watch-fixtures.js";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  page.setDefaultTimeout(90000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date(start * 1000));
  await page.route("https://api-endpoint.mta.info/**", (route) =>
    route.fulfill({
      contentType: "application/x-protobuf",
      headers: { "access-control-allow-origin": "*" },
      body: fixture({ numbered: route.request().url() === feedURL("") }),
    }),
  );

  await page.goto(process.env.TEST_URL || "http://127.0.0.1:3013/");
  await page.waitForSelector('#replay[data-state="live"]');
  await page.tap("#watchStart");
  await page.fill(".search input", "Times Square");
  await page.tap('#results .stationRow[data-id="127"]');
  await page.screenshot({ path: "/tmp/direct-station.png" });
  await page.tap("#directStart");
  await page.fill("#directSearch", "72 St");
  await page.waitForSelector('[data-destination="123"]');
  await page.screenshot({ path: "/tmp/direct-destination.png" });
  await page.tap('[data-destination="123"]');
  const rides = page.locator(".directRide:visible");
  await rides.nth(1).waitFor();
  assert.equal(await rides.count(), 2);
  assert.equal(
    await rides.nth(1).getAttribute("data-key"),
    date + "." + encodeURIComponent(chosen),
  );
  await page.screenshot({ path: "/tmp/direct-results.png" });
  await rides.nth(1).tap();

  await page.waitForSelector('#watchPanel[data-status="active"]');
  const params = new URL(page.url()).searchParams;
  assert.equal(params.get("watch"), chosen);
  assert.equal(params.get("date"), date);
  assert.equal(params.get("route"), "3");
  assert.equal(params.get("meet"), meetup);
  assert.equal(await page.inputValue("#watchMeet"), meetup);
  assert.match(await page.innerText("#watchETA"), /72 St.*8 min/s);
  assert.equal(await page.innerText(".watchCar:visible"), "3");
  await page.screenshot({ path: "/tmp/direct-watch.png" });
  console.log("Second 3 selected with 72 St automatically set as meetup");

  await page.tap("#watchClose");
  await rides.nth(1).waitFor();
  assert.equal(await rides.count(), 2);
  assert.equal(new URL(page.url()).searchParams.has("watch"), false);
  // Both fixture trains travel uptown only. Reversing cannot reuse either.
  await page.tap("#directSwap");
  await rides.first().waitFor({ state: "hidden" });
  assert.equal(await rides.count(), 0);
  await page.screenshot({ path: "/tmp/direct-empty.png" });
  await page.tap("#directSwap");
  await rides.nth(1).waitFor();
  assert.equal(await rides.count(), 2);
  await page.tap('[data-direct-line="1"]');
  await rides.first().waitFor({ state: "hidden" });
  assert.match(await page.innerText("#directCaption"), /No live departures/);
  await page.tap('[data-direct-line="3"]');
  await rides.nth(1).waitFor();
  await page.tap("#directClose");
  await page.waitForSelector("article .departures");
  assert.match(await page.innerText("article h2"), /Times Sq/);
  assert.deepEqual(errors, []);
  console.log("390px direct trip, return and both directions passed");
} finally {
  await browser.close();
}

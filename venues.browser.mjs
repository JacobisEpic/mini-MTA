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
  page.on(
    "pageerror",
    (error) => console.log(error.message) || errors.push(error.message),
  );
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
  const context = page.context();
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 40.75598, longitude: -73.9866 });
  await page.tap("#directions");
  await page.tap(".locate");
  await page.waitForFunction(
    () => document.querySelector("#directOrigin").value === "My location",
  );
  await page.fill("#directSearch", "cafe");
  await page.waitForSelector(".venueChoice");
  console.log(await page.locator(".venueChoice").first().innerText());
  await page.fill("#directSearch", "levain bakery");
  const choice = page
    .locator(".venueChoice")
    .filter({ hasText: "167 West 74" });
  await choice.waitFor();
  await page.screenshot({ path: "/tmp/venue-search.png" });
  await choice.tap();
  console.log(await page.innerText("#directPanel"));
  await page.tap('[data-direct-line="3"]');
  console.log(await page.innerText("#directPanel"));
  await page.waitForSelector("#showDepartures");
  console.log(await page.innerText("#directPanel"));
  await page.screenshot({ path: "/tmp/venue-route.png" });
  assert.equal(await page.locator(".directRide:visible").count(), 0);
  await page.tap("#showDepartures");
  await page.locator(".directRide").nth(1).tap();
  await page.waitForSelector('#watchPanel[data-status="active"]');
  assert.equal(new URL(page.url()).searchParams.get("watch"), chosen);
  assert.equal(await page.inputValue("#watchMeet"), meetup);
  assert.doesNotMatch(page.url(), /levain|40\.75598/i);
  await page.screenshot({ path: "/tmp/venue-watch.png" });
  await page.tap("#watchClose");
  await page.waitForSelector("#directPanel");
  assert.equal(await page.inputValue("#directOrigin"), "My location");
  assert.deepEqual(errors, []);
  console.log("Location → bakery → route → watch passed");
} finally {
  await browser.close();
}

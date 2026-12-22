import { chromium } from "playwright";
import assert from "node:assert/strict";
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
  p.setDefaultTimeout(30000);
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e);
    console.log(e);
  });
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:3013/");
  await p.tap("#directions");
  await p.fill("#directOrigin", "Empire State");
  await p.tap(".placeChoice");
  await p.fill("#directSearch", "Lincoln Center");
  await p.tap(".placeChoice");
  await p.waitForSelector("#directCaption");
  console.log(await p.innerText("#directPanel"));
  await p.screenshot({ path: "/tmp/places-route.png" });
  assert.equal(await p.locator(".directFields small:not(:empty)").count(), 2);
  await p.tap("#directSwap");
  assert.equal(await p.inputValue("#directOrigin"), "Lincoln Center");
  await p.tap("#directSearch");
  const sent = [];
  p.on("request", (r) => {
    if (r.url().includes("geosearch.planninglabs.nyc"))
      sent.push(new URL(r.url()).searchParams.get("text"));
  });
  await p.fill("#directSearch", "350 5th Ave Apt 9Z Manhattan");
  assert.deepEqual(sent, []);
  assert.doesNotMatch(await p.innerText(".addressLookup"), /9Z/);
  await p.tap(".addressLookup");
  await p.waitForSelector("#directChoices button");
  console.log(await p.innerText("#directChoices"));
  await p.tap("#directChoices button");
  assert.match(await p.inputValue("#directSearch"), /350/);
  assert.deepEqual(sent, ["350 5th Ave Manhattan"]);
  assert.doesNotMatch(
    await p.evaluate(() => JSON.stringify(history.state)),
    /350 5|9Z/i,
  );
  await p.tap("#directOrigin");
  await p.screenshot({ path: "/tmp/places-edit.png" });
  await p.tap("#directChoices button");
  await p.waitForSelector("#directMatches");
  assert.equal(
    await p
      .locator("#directPanel")
      .evaluate((el) => el.clientWidth === el.scrollWidth),
    true,
  );
  assert.deepEqual(errors, []);
  console.log("Places, reverse, address and station override passed");
} finally {
  await browser.close();
}

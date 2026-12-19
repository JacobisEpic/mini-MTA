// Opt-in smoke test requiring current MTA reports and two matching trains.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const site = process.env.TEST_URL || "http://127.0.0.1:3013/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
const errors = [];
async function open(url) {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  p.setDefaultTimeout(60000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(url);
  return p;
}
try {
  const p = await open(site);
  await p.waitForSelector("#replay[data-state=live]");
  await p.tap("#play");
  await p.screenshot({ path: "/tmp/live-watch-start.png" });
  await p.tap("#filters");
  await p.selectOption("#line", "3");
  await p.tap("#close");
  await p.tap("#watchStart");
  await p.fill(".search input", "Times Square");
  await p.tap("#results .stationRow");
  console.log(await p.innerText("article"));
  const group = p
    .locator(".directionGroup")
    .filter({ has: p.locator(".arrivalTrain:nth-child(1)").nth(1) })
    .first();
  const row = group.locator(".arrivalTrain").nth(1);
  const key = await row.getAttribute("data-key");
  await row.tap();
  await p.tap("#myTrain");
  await p.waitForSelector("#watchPanel[data-status=active]");
  const meetup = await p
    .locator("#watchMeet option")
    .nth(2)
    .getAttribute("value");
  await p.selectOption("#watchMeet", meetup);
  const url = p.url(),
    params = new URL(url).searchParams;
  assert.equal(
    key,
    params.get("date") + "." + encodeURIComponent(params.get("watch")),
  );
  assert.equal(params.get("route"), "3");
  assert.equal(params.get("meet"), meetup);
  console.log("Sender", key, await p.innerText("#watchETA"));
  await p.close();
  const guest = await open(url);
  await guest.waitForSelector("#watchPanel[data-status=active]");
  assert.equal(await guest.inputValue("#watchMeet"), meetup);
  await guest.screenshot({ path: "/tmp/live-watch-guest.png" });
  const view = guest.locator("#watchPanel");
  const first = Number(await view.getAttribute("data-feed-time"));
  assert.equal(await view.getAttribute("data-key"), key);
  console.log("Recipient", first, await guest.innerText("#watchETA"));
  await guest.waitForFunction(
    (previous) =>
      Number(document.querySelector("#watchPanel")?.dataset.feedTime) >
      previous,
    first,
  );
  assert.equal(await view.getAttribute("data-key"), key);
  assert.equal(await view.getAttribute("data-status"), "active");
  assert.equal(guest.url(), url);
  console.log(
    "Live refresh",
    await view.getAttribute("data-feed-time"),
    await guest.innerText("#watchPosition"),
    await guest.innerText("#watchETA"),
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

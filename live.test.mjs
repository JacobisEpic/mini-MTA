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
  const errors = [];
  let responses = 0;
  p.on("pageerror", (e) => {
    errors.push(e);
    console.log(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  p.on("response", (r) => {
    if (r.url().includes("api-endpoint.mta.info") && r.ok()) responses++;
  });
  await p.goto(process.env.TEST_URL || "http://localhost:3000");
  await p.waitForSelector("#replay[data-state=live]", { timeout: 60000 });
  await p.waitForSelector(".marker:visible");
  console.log(
    "Feed responses",
    responses,
    "markers",
    await p.locator(".marker:visible").count(),
  );
  await p.screenshot({ path: "/tmp/live-screen.png" });
  await p.fill(".search input", "Times Square");
  await p.tap("#results .stationRow");
  await p.waitForSelector("article:has-text('MTA predictions')");
  console.log(await p.innerText("article"));
  await p.screenshot({ path: "/tmp/live-station.png" });
  await p.tap("#close");
  for (let i = 0; i < 50 && responses < 14; i++) await p.waitForTimeout(1000);
  assert(responses >= 14);
  await p.tap("#play");
  assert.equal(await p.innerText("#replay"), "Paused snapshot");
  await p.tap("#play");
  assert.deepEqual(errors, []);
  console.log("Refresh verified", responses);
} finally {
  await b.close();
}

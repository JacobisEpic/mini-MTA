import { chromium } from "playwright";
let b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
let p = await b.newPage();
p.on("pageerror", console.log);
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text());
});
await p.goto("http://localhost:5173/?day=Weekday");
await p.waitForTimeout(3000);
await p.screenshot({ path: "/tmp/a.png" });
await p.click("#play");
await p.click("#filters");
await p.click("#under");
await p.fill(".search input", "Times Sq");
await p.locator("#results button").first().click({ timeout: 20000 });
console.log(await p.innerText("article"));
await p.setViewportSize({ width: 390, height: 844 });
await p.waitForTimeout(1200);
await p.screenshot({ path: "/tmp/m.png" });
await b.close();

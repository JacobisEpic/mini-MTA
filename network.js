import { chromium } from "playwright";
let b = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
});
let p = await b.newPage();
await p.setViewportSize({ width: 390, height: 844 });
p.on("pageerror", console.log);
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text());
});
await p.goto("http://localhost:3000/?day=Weekday");
await p.waitForSelector(".marker:visible");
await p.click("#play");
await p.screenshot({ path: "/tmp/new.png" });
await p.click("#filters");
await p.click("#network");
await p.waitForTimeout(900);
await p.screenshot({ path: "/tmp/all.png" });
await p.fill(".search input", "Franklin Avenue Shuttle");
await p.locator("#results button").first().click({ timeout: 10000 });
console.log(await p.innerText("article"));
await p.click("#close");
await p.click("#filters");
await p.selectOption("#day", "Sunday");
await p.waitForSelector(".marker:visible");
await p.fill(".search input", "Coney Island");
await p.locator("#results button").first().click();
console.log(await p.innerText("article"));
await b.close();

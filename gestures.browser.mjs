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
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  await p.goto(process.env.TEST_URL || "http://localhost:3000/?day=Weekday");
  await p.waitForSelector(".marker:visible", { timeout: 60000 });
  await p.tap("#play");
  const c = await p.context().newCDPSession(p);
  async function gesture(a, b) {
    const send = (type, pts) =>
      c.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
      });
    await send("touchStart", a);
    for (let i = 1; i <= 5; i++)
      await send(
        "touchMove",
        a.map((v, k) => v.map((n, j) => n + ((b[k][j] - n) * i) / 5)),
      );
    await send("touchEnd", []);
    await p.waitForTimeout(450);
    assert.equal(await p.locator("article").isVisible(), false);
    assert.equal(await p.evaluate(() => visualViewport.scale), 1);
  }
  const snap = async (name) => {
    await p.screenshot({ path: "/tmp/" + name + ".png" });
    console.log(name, await p.locator(".marker:visible").count());
  };
  const pair = [
    [95, 420],
    [295, 420],
  ];
  await snap("original");
  await gesture(pair, [
    [95, 615],
    [295, 615],
  ]);
  await snap("flat");
  await gesture(pair, [
    [95, 194],
    [295, 194],
  ]);
  await snap("tilted");
  await gesture(pair, [
    [125, 350],
    [265, 490],
  ]);
  await snap("twisted");
  await gesture(
    [
      [145, 420],
      [245, 420],
    ],
    [
      [55, 420],
      [335, 420],
    ],
  );
  await snap("pinched");
  await p.tap("#filters");
  assert.equal(await p.locator("#left,#right").count(), 0);
  await p.tap("#reset");
  await snap("reset");
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}

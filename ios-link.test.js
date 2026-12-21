import { test } from "node:test";
import assert from "node:assert/strict";
import { isIPhoneSafari, iOSWatchURL } from "./ios-link.js";

const safari =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1";
test("Safari handoff stays off iPad, desktop, standalone, embedded and third-party browsers", () => {
  assert.equal(isIPhoneSafari({ userAgent: safari }), true);
  assert.equal(isIPhoneSafari({ userAgent: safari, standalone: true }), false);
  for (const userAgent of [
    safari.replaceAll("iPhone", "iPad"),
    safari.replace("Version/", "CriOS/"),
    safari.replace("Version/", "FxiOS/"),
    safari.split(" Version")[0],
    safari + " [FBAN/FBIOS]",
    "Mozilla/5.0 (Macintosh) Version/18.2 Safari/605.1.15",
    "",
  ])
    assert.equal(isIPhoneSafari({ userAgent }), false);
});

test("iPhone handoff keeps exact run, service date and current meetup only", () => {
  const run = {
    id: " 001+3/&= ?#東京",
    date: "20261218",
    route: "3",
    head: "Private",
    meet: "127",
    key: "ignored",
  };
  const base =
    "minimta://watch?watch=%20001%2B3%2F%26%3D%20%3F%23%E6%9D%B1%E4%BA%AC&date=20261218&route=3";
  assert.equal(iOSWatchURL(run), base);
  assert.equal(iOSWatchURL(run, "123"), base + "&meet=123");
  assert.equal(iOSWatchURL(run, "R16"), base + "&meet=R16");
  assert.equal(iOSWatchURL(run, ""), base);
  assert.equal(new URL(iOSWatchURL(run)).searchParams.get("watch"), run.id);
  assert.throws(() => iOSWatchURL({ ...run, date: "20260230" }), TypeError);
  assert.throws(() => iOSWatchURL(run, "123&watch=other"), TypeError);
});

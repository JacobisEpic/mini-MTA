import assert from "node:assert/strict";
import { test } from "node:test";
import { parseWatch, shareWatch, watchURL } from "./watch-link.js";

const base = "https://example.org/mini-MTA/";
const trip = { id: "046500_3..N01R", date: "20261218", route: "3" };
const link = base + "?watch=046500_3..N01R&date=20261218&route=3";

test("share URLs retain only the selected trip, service date, route and optional meetup", () => {
  assert.equal(watchURL(base + "?day=Weekday&meet=127#pins", trip), link);
  assert.deepEqual(parseWatch(link), { ...trip, meet: "" });
  const withStop = { ...trip, meet: "127" };
  assert.equal(watchURL(link, withStop), link + "&meet=127");
  assert.deepEqual(parseWatch(watchURL(base, withStop)), withStop);
  assert.equal(parseWatch(base + "?day=Sunday"), null);
});

test("identities round-trip exactly, including variant routes and reserved characters", () => {
  const run = {
    id: " 007+7X/É&?=#% ",
    route: "7X",
    date: "20280229",
    meet: "725",
  };
  assert.deepEqual(parseWatch(watchURL(base, run)), run);
  const next = watchURL(link, { ...trip, date: "20261219" });
  assert.notEqual(next, link);
  assert.equal(parseWatch(next).date, "20261219");
});

test("missing fields, duplicate keys and malformed values cannot select a run", () => {
  for (const bad of [
    "not a URL",
    base + "?watch=abc",
    link.replace(trip.id, ""),
    link.replace(trip.date, "20260229"),
    link.replace(trip.date, "20261232"),
    link.replace(trip.id, "%ZZ"),
    link.replace(trip.id, "%00"),
    link + "&watch=x",
    link + "&date=20261218",
    link + "&route=3",
    link + "&meet=127&meet=128",
    link + "&meet=%3Cscript%3E",
  ])
    assert.deepEqual(parseWatch(bad), { invalid: true }, bad);
  assert.throws(() => watchURL(base, { ...trip, id: "" }), TypeError);
});

test("native share receives the URL, cancellation never writes to the clipboard", async () => {
  const calls = [];
  const message = (text) => calls.push(text);
  const nav = {
    share: async (data) => calls.push(data.url),
    clipboard: { writeText: async () => calls.push("clipboard") },
  };
  await shareWatch(link, message, nav);
  assert.deepEqual(calls, [link, "Link shared."]);
  calls.length = 0;
  nav.share = async () => {
    throw new DOMException("Cancelled", "AbortError");
  };
  await shareWatch(link, message, nav);
  assert.deepEqual(calls, []);
});

test("unsupported or denied native share falls back to clipboard, then manual copy", async () => {
  for (const api of [
    {},
    {
      share: () => {
        throw new Error("Denied");
      },
    },
    { canShare: () => false, share: () => {} },
  ]) {
    const calls = [];
    await shareWatch(link, (text) => calls.push(text), {
      ...api,
      clipboard: { writeText: async (url) => calls.push(url) },
    });
    assert.deepEqual(calls, [link, "Link copied."]);
  }
  for (const nav of [
    {},
    {
      clipboard: {
        writeText: async () => {
          throw new Error("Denied");
        },
      },
    },
  ]) {
    const calls = [];
    await shareWatch(link, (text, url) => calls.push([text, url]), nav);
    assert.deepEqual(calls, [["Select and copy this link.", link]]);
  }
});

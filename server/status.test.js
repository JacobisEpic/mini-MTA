import { test } from "node:test";
import assert from "node:assert/strict";
import { createTracker } from "./status.js";
import { fixture, date, chosen, start, meetup } from "../watch-fixtures.js";
import { feedURL, feeds } from "../realtime.js";
import { watchURL } from "../watch-link.js";

const origin = "https://jacobisepic.github.io/mini-MTA/";
const plain = watchURL(origin, { id: chosen, date, route: "3" });
const link = plain + "&meet=" + meetup;

function example() {
  const requests = [];
  let now = start,
    phase = "initial";
  const tracker = createTracker({
    clock: () => now,
    async request(url) {
      requests.push(url);
      if (phase === "offline") throw new Error("unavailable");
      return new Response(
        fixture({ now, phase, numbered: url === feedURL("") }),
      );
    },
  });
  return {
    ...tracker,
    requests,
    async advance(next, seconds = 30) {
      now += seconds;
      phase = next;
      await tracker.refresh();
    },
  };
}
test("canonical watch links only, no network on lookup", () => {
  const tracker = example();
  for (const invalid of [
    null,
    {},
    origin,
    link.replace("https:", "http:"),
    link.replace("jacobisepic.", "example."),
    link.replace("mini-MTA/", ""),
    link + "#section",
    link + "&query=test",
    link + "&route=3",
    link + "&watch=dupe",
    link.replace("route=3", "route=unknown"),
    plain + "&meet=constructor",
    plain + "&meet=",
    link.replace(date, "20260230"),
  ]) {
    assert.equal(tracker.lookup(invalid), null);
  }
  assert.equal(tracker.lookup(link).state.status, "stale");
  assert.deepEqual(tracker.requests, []);
});
test("one refresh batch produces exact ActivityKit data for both next stop and meetup", async () => {
  const tracker = example();
  await Promise.all([tracker.refresh(), tracker.refresh()]);
  assert.deepEqual(tracker.requests, feeds.map(feedURL));
  const expected = {
    status: "active",
    head: "Harlem-148 St",
    direction: "Uptown",
    next: "34 St-Penn Station",
    meetup: "72 St",
    eta: start + 460,
    stops: 3,
    updated: start,
  };
  assert.deepEqual(tracker.lookup(link), {
    state: expected,
    staleDate: start + 120,
  });
  assert.deepEqual(tracker.lookup(plain).state, {
    ...expected,
    meetup: null,
    eta: start + 100,
    stops: 1,
  });
  assert.equal(tracker.lookup(plain + "&meet=137").state.eta, null);
  assert.equal(tracker.lookup(plain + "&meet=137").state.stops, null);
  const late = tracker.lookup(plain, start + 101).state;
  assert.equal(late.status, "active");
  assert.equal(late.eta, null);
  assert.equal(tracker.lookup(link, start + 121).state.status, "stale");
});
test("preserves service day across midnight, clears unreliable timing and can recover", async () => {
  const tracker = example();
  await tracker.refresh();
  await tracker.advance("delayed");
  assert.equal(tracker.lookup(link).state.eta, start + 30 + 580);
  for (const [phase, status] of [
    ["missing", "missing"],
    ["ambiguous", "ambiguous"],
    ["rollover", "missing"],
  ]) {
    await tracker.advance(phase);
    const { state } = tracker.lookup(link);
    assert.equal(state.status, status);
    for (const key of ["eta", "next", "stops"]) assert.equal(state[key], null);
  }
  await tracker.advance("initial");
  assert.equal(tracker.lookup(link).state.status, "active");
  await tracker.advance("offline", 121);
  assert.equal(tracker.lookup(link).state.status, "stale");
  assert.equal(tracker.lookup(link).state.eta, null);
});
test("only a fresh stopped report at the meetup counts as arrived", async () => {
  const tracker = example();
  await tracker.refresh();
  const current = plain + "&meet=132";
  assert.equal(tracker.lookup(current).state.status, "arrived");
  assert.equal(tracker.lookup(current).state.stops, 0);
  assert.equal(tracker.lookup(current).state.eta, null);
  assert.equal(tracker.lookup(current, start + 121).state.status, "stale");
  await tracker.advance("terminal", 360);
  assert.equal(tracker.lookup(link).state.status, "ended");
  assert.equal(tracker.lookup(plain + "&meet=301").state.status, "arrived");
});

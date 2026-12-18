import assert from "node:assert/strict";
import { test } from "node:test";
import { liveIndex, position, refresh, feedURL, feeds } from "./realtime.js";
import Pbf from "pbf";

const stations = {
  A: ["First", 0, 0],
  B: ["Second", 1, 1],
  C: ["Third", 2, 1],
};
const build = liveIndex(
  {
    patterns: [
      [
        "L",
        "Third",
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [2, 1],
        ],
        [
          ["A", 0],
          ["B", 2],
          ["C", 3],
        ],
      ],
    ],
    runs: [[0, 0, 0, 100, 100, 200, 200]],
  },
  stations,
);
function fixture() {
  const trip = { route: "L", id: "abc", date: "20261218" };
  return {
    time: 1000,
    vehicles: [{ ...trip, status: 1, assigned: true, stop: "AN", time: 990 }],
    trips: [
      {
        ...trip,
        stops: [
          { stop: "AN", dep: 1010 },
          { stop: "BN", arr: 1110, dep: 1120 },
          { stop: "CN", arr: 1210 },
        ],
      },
    ],
  };
}
test("reported dwell, estimated movement around a bend and terminal exclusion", () => {
  const feed = fixture();
  const { runs, departures } = build(new Map([["-l", feed]]), 1000);
  const run = runs[0];
  assert.equal(position(run, 1000).atStop, "A");
  assert.equal(position(run, 1060).x, 1);
  assert.equal(position(run, 1060).z, 0);
  assert.equal(position(run, 1085).z, 0.5);
  assert.equal(position(run, 1085).eta, 25);
  assert.equal(departures.get(stations.B)[0].time, 1120);
  assert.equal(departures.get(stations.B)[0].direction, "N");
  assert.equal(departures.get(stations.B)[0].stationId, "B");
  assert(!departures.has(stations.C));
});
test("in-transit estimate and selection survive a feed refresh", () => {
  const feed = fixture(),
    cache = new Map([["-l", feed]]);
  const first = build(cache, 1000);
  feed.vehicles[0].stop = "BN";
  feed.vehicles[0].status = 2;
  const second = build(cache, 1015, first.runs);
  assert.equal(first.runs[0], second.runs[0]);
  assert.equal(position(second.runs[0], 1035).x, 0.5);
  assert.equal(position(second.runs[0], 1121), undefined);
  assert.equal(build(cache, 1121).count, 0);
});
test("canceled, unassigned, stale, future and skipped data stay off the map", () => {
  for (const change of [
    (f) => (f.trips[0].relationship = 3),
    (f) => (f.vehicles[0].assigned = false),
    (f) => (f.vehicles[0].time = 600),
    (f) => (f.vehicles[0].time = 1200),
    (f) => (f.trips[0].stops[0].skipped = true),
  ]) {
    const feed = fixture();
    change(feed);
    const state = build(new Map([["-l", feed]]), 1000);
    assert.equal(state.runs.length, 0);
    assert.equal(state.departures.size, 0);
  }
});
test("one working protobuf feed can refresh independently, invalid feeds expire", async () => {
  const cache = new Map();
  const p = new Pbf();
  p.writeMessage(1, (_, w) => w.writeVarintField(3, 1000), null);
  const bytes = p.finish();
  let requests = 0;
  await refresh(
    cache,
    async (url) => {
      requests++;
      if (url === feedURL("-l")) return new Response(bytes);
      throw Error("offline");
    },
    () => 1000,
  );
  assert.equal(requests, feeds.length);
  assert.equal(cache.get("-l").time, 1000);
  assert.equal(build(cache, 1010).count, 1);
  await refresh(
    cache,
    async () => new Response("bad", { status: 503 }),
    () => 1100,
  );
  assert.equal(build(cache, 1121).count, 0);
});

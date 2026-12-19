import assert from "node:assert/strict";
import { test } from "node:test";
import {
  liveIndex,
  position,
  refresh,
  feedURL,
  feeds,
  resolveWatch,
} from "./realtime.js";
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

const target = { id: "abc", date: "20261218", route: "L" };
const snapshot = (feed, time = 1000, old) =>
  build(new Map([["-l", feed]]), time, old?.runs);

test("a picker departure identifies a single train through reordering, disappearance and return", () => {
  const feed = fixture();
  const other = fixture();
  other.trips[0].id = other.vehicles[0].id = "following";
  feed.trips.push(...other.trips);
  feed.vehicles.push(...other.vehicles);
  const initial = snapshot(feed);
  const { run } = resolveWatch(initial, target, 1000);
  assert.equal(initial.departures.get(stations.A)[0].key, run.key);
  assert.notEqual(initial.departures.get(stations.A)[1].key, run.key);
  assert.equal(run.direction, "N");
  assert.deepEqual(run.upcoming, [
    { id: "B", time: 1110 },
    { id: "C", time: 1210 },
  ]);
  feed.time = 1030;
  feed.trips[0].stops[1].arr = 1130;
  feed.trips.reverse();
  feed.vehicles.reverse();
  const changed = snapshot(feed, 1030, initial);
  assert.equal(resolveWatch(changed, target, 1030).run, run);
  assert.equal(position(run, 1030).eta, 100);
  const removed = feed.trips.pop();
  const missing = snapshot(feed, 1031, changed);
  assert.equal(missing.runs.length, 1);
  assert.deepEqual(resolveWatch(missing, target, 1031), { status: "missing" });
  feed.trips.push(removed);
  const restored = snapshot(feed, 1032, missing);
  assert.equal(resolveWatch(restored, target, 1032).run.key, run.key);
});

test("service date distinguishes repeated IDs across midnight", () => {
  const feed = fixture();
  const tomorrow = fixture();
  tomorrow.trips[0].date = tomorrow.vehicles[0].date = "20261219";
  feed.trips.push(...tomorrow.trips);
  feed.vehicles.push(...tomorrow.vehicles);
  const both = snapshot(feed);
  const next = { ...target, date: "20261219" };
  assert.equal(both.runs.length, 2);
  assert.notEqual(
    resolveWatch(both, target, 1000).run.key,
    resolveWatch(both, next, 1000).run.key,
  );
  const rollover = snapshot(tomorrow, 1001, both);
  assert.equal(resolveWatch(rollover, target, 1001).status, "missing");
  assert.equal(resolveWatch(rollover, next, 1001).status, "active");
});

test("invalid identity, duplicate descriptors and route conflicts never create a watchable train", () => {
  for (const [field, value] of [
    ["id", ""],
    ["id", undefined],
    ["date", undefined],
    ["date", "20260230"],
  ]) {
    const feed = fixture();
    feed.trips[0][field] = feed.vehicles[0][field] = value;
    assert.equal(snapshot(feed).runs.length, 0);
  }
  for (const mutate of [
    (f) => f.trips.push({ ...f.trips[0] }),
    (f) => f.vehicles.push({ ...f.vehicles[0] }),
    (f) => (f.vehicles[0].route = "3"),
    (f) => f.trips.push({ ...f.trips[0], route: "3" }),
  ]) {
    const f = fixture();
    mutate(f);
    const state = snapshot(f);
    assert.equal(state.runs.length, 0);
    assert.equal(state.departures.size, 0);
    assert.deepEqual(resolveWatch(state, target, 1000), {
      status: "ambiguous",
    });
  }
  const duplicate = build(
    new Map([
      ["", fixture()],
      ["-l", fixture()],
    ]),
    1000,
  );
  assert.equal(resolveWatch(duplicate, target, 1000).status, "ambiguous");
  assert.equal(
    resolveWatch(snapshot(fixture()), { ...target, route: "3" }, 1000).status,
    "ambiguous",
  );
});

test("expired or regressing evidence is stale and never implies completion", () => {
  const feed = fixture(),
    state = snapshot(feed);
  assert.equal(resolveWatch(state, target, 1121).status, "stale");
  assert.equal(
    resolveWatch(snapshot(feed, 1121), target, 1121).status,
    "stale",
  );
  feed.vehicles[0].time = 988;
  assert.equal(
    resolveWatch(snapshot(feed, 1030, state), target, 1030).status,
    "stale",
  );
  feed.vehicles[0].time = 750;
  assert.equal(resolveWatch(snapshot(feed), target, 1000).status, "stale");
});

test("only a confirmed final stop ends the trip", () => {
  const f = fixture();
  f.trips[0].stops = [{ stop: "BN", arr: 990 }];
  f.vehicles[0].stop = "BN";
  assert.equal(resolveWatch(snapshot(f), target, 1000).status, "active");
  f.trips[0].stops = [{ stop: "CN", arr: 990 }];
  f.vehicles[0].stop = "CN";
  f.vehicles[0].status = 2;
  assert.equal(resolveWatch(snapshot(f), target, 1000).status, "active");
  f.vehicles[0].status = 1;
  const result = resolveWatch(snapshot(f), target, 1000);
  assert.equal(result.status, "ended");
  assert.deepEqual(result.run.upcoming, []);
});

test("trimmed platform lists, skipped stops and missing time bounds do not invent movement or ETAs", () => {
  const f = fixture();
  f.trips[0].stops.shift();
  const state = snapshot(f);
  assert.equal(state.runs[0].reported, "A");
  assert.equal(state.runs[0].upcoming[0].id, "B");
  f.vehicles[0].stop = "BN";
  f.vehicles[0].status = 2;
  const standalone = snapshot(f).runs[0];
  assert.equal(standalone.mapped, false);
  assert.equal(standalone.upcoming[0].id, "B");
  assert.equal(position(standalone, 1000).segmentEnd, null);
  assert.equal(snapshot(f, 1001, state).runs[0].mapped, true);
  f.trips[0].stops[0] = { stop: "BN" };
  const unknown = snapshot(f).runs[0];
  assert.equal(unknown.upcoming[0].time, null);
  assert.equal(position(unknown, 1000).eta, null);
  const skipped = fixture();
  skipped.trips[0].stops[1].skipped = true;
  const detour = snapshot(skipped).runs[0];
  assert.equal(detour.mapped, false);
  assert.deepEqual(detour.upcoming, [{ id: "C", time: 1210 }]);
});

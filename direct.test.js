import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { groupStops } from "./navigation.js";
import { decode, liveIndex } from "./realtime.js";
import { directIndex } from "./direct.js";
import { fixture, start, date, chosen } from "./watch-fixtures.js";

const data = JSON.parse(gunzipSync(readFileSync("public/Weekday.json.gz")));
const { points } = groupStops(data.stations, {});
const build = liveIndex(data, points);
const direct = directIndex(data, points);
const snapshot = (feed) => build(new Map([["", feed]]), start);
const numbered = (phase) => decode(fixture({ phase }));

// Extra services go through the same realtime matcher as the wire fixtures.
function addService(feed, route, ids, direction) {
  const train = { id: route + "-fixture", route, date };
  const stops = ids.map((id, i) => ({
    stop: id + direction,
    arr: start + i * 90,
    dep: start + i * 90 + 15,
  }));
  feed.trips.push({ ...train, stops });
  feed.vehicles.push({
    ...train,
    stop: stops[0].stop,
    status: 1,
    assigned: true,
    time: start,
  });
}

test("two uptown 3s depart in time order and retain separate ETAs and keys", () => {
  const feed = numbered();
  feed.trips.reverse();
  const state = snapshot(feed);
  const { rides } = direct("127", "123", state, start);
  assert.equal(rides.length, 2);
  assert.deepEqual(
    rides.map((r) => r.depart - start),
    [115, 295],
  );
  assert.deepEqual(
    rides.map((r) => r.arrive - start),
    [280, 460],
  );
  assert.notEqual(rides[0].key, rides[1].key);
  assert.equal(state.byKey.get(rides[1].key).id, chosen);
  for (const ride of rides) {
    assert.deepEqual(ride.stops, ["127", "123"]);
    assert.equal(ride.meet, "123");
    assert.equal(ride.route, "3");
    const { stops, path } = state.byKey.get(ride.key).option;
    const vertex = (id) => stops.find(([stop]) => stop === id)[1];
    assert.deepEqual(ride.path, path.slice(vertex("127"), vertex("123") + 1));
  }
});

test("local and express trains share a platform but serve different stops", () => {
  const feed = numbered();
  addService(feed, "1", ["128", "127", "126", "125", "124", "123", "122"], "N");
  const state = snapshot(feed);
  const only = (to, filter) => direct("127", to, state, start, filter).rides;
  assert.deepEqual(
    only("126").map((r) => r.route),
    ["1"],
  );
  assert.deepEqual(
    only("123").map((r) => r.route),
    ["1", "3", "3"],
  );
  assert.deepEqual(only("123", "1")[0].stops, [
    "127",
    "126",
    "125",
    "124",
    "123",
  ]);
  assert.equal(only("123", "3").length, 2);
  assert.equal(only("123", "2").length, 0);
  assert.equal(only("128").length, 0);
  assert.equal(only("127").length, 0);
});

test("stopped trains are boardable until departure and can reach their terminal", () => {
  const state = snapshot(numbered());
  const current = direct("132", "301", state, start).rides;
  assert.equal(current.length, 1);
  assert.equal(current[0].depart, start + 10);
  assert.equal(current[0].meet, "301");
  assert.equal(direct("132", "301", state, start + 11).rides.length, 0);
});

test("stale reports, missing identities and duplicate IDs never become fallback rides", () => {
  const find = (feed, at = start) =>
    direct("127", "123", snapshot(feed), at).rides;
  assert.equal(find(numbered(), start + 121).length, 0);
  const delayed = numbered();
  delayed.vehicles[1].time = start - 175;
  assert.equal(find(delayed, start + 6).length, 1);
  const second = find(numbered())[1];
  for (const phase of ["ambiguous", "missing"]) {
    const rides = find(numbered(phase));
    assert.equal(rides.length, 1);
    assert.notEqual(rides[0].key, second.key);
  }
  const empty = direct("127", "123", snapshot(numbered()), start + 121);
  assert.ok(empty.routes.includes("3"));
});

test("a skipped stop removes only its train and a diversion cannot borrow the usual geometry", () => {
  const feed = numbered();
  feed.trips[1].stops.find((s) => s.stop === "123N").skipped = true;
  const state = snapshot(feed);
  assert.equal(direct("127", "123", state, start).rides.length, 1);
  const through = direct("127", "120", state, start).rides;
  assert.equal(through.length, 2);
  assert.deepEqual(through[1].stops, ["127", "120"]);
  assert.deepEqual(through[1].path, []);
});

test("Times Square accepts the actual destination platform and restricts the boarding group", () => {
  const feed = numbered();
  addService(
    feed,
    "7",
    ["716", "718", "719", "720", "721", "723", "724", "725", "726"],
    "S",
  );
  const state = snapshot(feed);
  assert.equal(direct("725", "123", state, start).rides.length, 0);
  assert.equal(direct("127", "726", state, start).rides.length, 0);
  const toTimes = direct("R09", "127", state, start).rides;
  assert.equal(toTimes.length, 1);
  assert.equal(toTimes[0].meet, "725");
  assert.equal(toTimes[0].route, "7");
  const queensboro = direct("716", "R09", state, start).rides;
  assert.equal(queensboro.length, 1);
  assert.equal(queensboro[0].meet, "718");
});

test("unavailable arrival times stay unknown and impossible chronology is excluded", () => {
  const feed = numbered();
  const stop = feed.trips[1].stops.find((s) => s.stop === "123N");
  delete stop.arr;
  delete stop.dep;
  const unknown = direct("127", "123", snapshot(feed), start).rides;
  assert.equal(unknown.length, 2);
  assert.equal(unknown[1].arrive, null);
  stop.arr = start + 20;
  assert.equal(direct("127", "123", snapshot(feed), start).rides.length, 1);
});

test("scheduled suggestions work offline without inventing a departure", () => {
  const empty = build(new Map(), start);
  const typical = direct("127", "123", empty, start, "1");
  assert.deepEqual(typical.rides, []);
  assert.deepEqual(typical.stops, ["127", "126", "125", "124", "123"]);
  assert.ok(typical.path.length > typical.stops.length);
  assert.ok(typical.routes.includes("3"));
  assert.ok(direct.destinations("718").get(points["127"]).has("7"));
  const noRide = direct("127", "726", empty, start);
  assert.deepEqual(noRide.routes, []);
  assert.deepEqual(noRide.path, []);
  assert.deepEqual(noRide.stops, []);
});

test("a temporary local service uses only an unambiguous shared track", () => {
  const feed = numbered("missing");
  addService(feed, "3", ["128", "127", "126", "125", "124", "123", "122"], "N");
  const state = snapshot(feed);
  const local = (index) =>
    index("127", "123", state, start).rides.find((r) => r.stops.length === 5);
  const ride = local(direct);
  assert.equal(ride.estimated, true);
  assert.ok(ride.path.length > 0);
  assert.equal(ride.route, "3");
  const conflicting = [
    "1",
    "Other",
    [
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      [0, 4],
    ],
    ["127", "126", "125", "124", "123"].map((id, i) => [id, i]),
  ];
  assert.deepEqual(
    local(
      directIndex(
        { ...data, patterns: [...data.patterns, conflicting] },
        points,
      ),
    ).path,
    [],
  );
});

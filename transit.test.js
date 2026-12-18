import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { engine } from "./transit.js";
import { gunzipSync } from "node:zlib";
for (const day of ["Weekday", "Saturday", "Sunday"]) {
  const data = JSON.parse(
    gunzipSync(fs.readFileSync("public/" + day + ".json.gz")),
  );
  const { locate, schedules } = engine(data);
  test(day + " station coverage and pattern alignment", () => {
    assert.equal(Object.keys(data.stations).length, 475);
    assert.equal(
      Object.values(schedules).reduce((n, list) => n + list.length, 0),
      data.runs.reduce((n, run) => n + (run.length - 3) / 2, 0),
    );
    assert.equal(
      new Set(data.patterns.map((p) => p[0])).size,
      day === "Weekday" ? 28 : 22,
    );
    for (let [, , path, stops] of data.patterns) {
      for (let [id, i] of stops) {
        const [, x, z] = data.stations[id];
        assert(Math.hypot(path[i][0] - x, path[i][1] - z) < 0.5, id);
      }
    }
  });
  test(
    day + " replay reaches every scheduled platform and holds through dwell",
    () => {
      for (const run of data.runs) {
        const stops = data.patterns[run[0]][3];
        if (stops.length < 2) continue;
        for (let i = 0; i < stops.length; i++) {
          const id = stops[i][0];
          const [, x, z] = data.stations[id];
          const clock = ((run[2 * i + 1] + run[2 * i + 2]) / 2) % 86400;
          const position = locate(run, clock);
          assert.equal(position.atStop, id);
          assert.equal(position.terminal, i === stops.length - 1);
          assert(
            position.eta >= 0 &&
              Math.hypot(x - position.x, z - position.z) < 1e-6,
            id,
          );
        }
      }
    },
  );
  test(day + " every multi-stop trip has a finite position in service", () => {
    for (let run of data.runs) {
      if (run.length === 3) {
        assert.equal(data.patterns[run[0]][3].length, 1);
        continue;
      }
      let t = locate(run, ((run[1] + run.at(-1)) / 2) % 86400);
      assert(
        t && Number.isFinite(t.x + t.z + t.angle) && t.eta >= 0,
        run[0] + " " + run.length,
      );
    }
  });
}
test("overnight trains follow distance along bends", () => {
  const { locate } = engine({
    patterns: [
      [
        "A",
        "Test",
        [
          [0, 0],
          [1, 0],
          [1, 3],
        ],
        [
          ["a", 0],
          ["b", 2],
        ],
      ],
    ],
    runs: [],
  });
  const train = locate([0, 86390, 86390, 86410, 86410], 0);
  assert.deepEqual([train.x, train.z, train.eta], [1, 1, 10]);
});

function dwellFixture() {
  return {
    patterns: [
      [
        "Q",
        "Harbor",
        [
          [0, 0],
          [3, 0],
          [3, 0],
          [3, 2],
          [3, 6],
        ],
        [
          ["a", 0],
          ["b", 1],
          ["c", 4],
        ],
      ],
    ],
    runs: [[0, 86410, 86420, 86450, 86480, 86540, 86600]],
  };
}

test("a trip starting after 24:00 dwells, turns and finishes at its terminal", () => {
  const data = dwellFixture();
  const { locate, schedules } = engine(data);
  const at = (t) => locate(data.runs[0], t);
  assert.equal(at(9), undefined);
  assert.equal(at(10).atStop, "a");
  assert.equal(at(20).x, 0);
  assert.equal(at(35).x, 1.5);
  assert.equal(at(35).atStop, null);
  for (const t of [50, 65, 80]) {
    const { x, z, atStop, next, eta, angle } = at(t);
    assert.deepEqual(
      [x, z, atStop, next, eta, angle],
      [3, 0, "b", "c", 140 - t, 0],
    );
  }
  assert.equal(at(110).z, 3);
  for (const t of [140, 170, 200]) {
    const { x, z, atStop, eta, terminal } = at(t);
    assert.deepEqual([x, z, atStop, eta, terminal], [3, 6, "c", 0, true]);
  }
  assert.equal(at(201), undefined);
  assert.equal(schedules.b[0].time, 86480);
  assert.equal(schedules.c, undefined);
});

test("shape indexing is repeatable and leaves source data untouched", () => {
  const data = dwellFixture();
  const a = engine(data);
  const b = engine(data);
  assert.deepEqual(a.locate(data.runs[0], 100), b.locate(data.runs[0], 100));
  assert.deepEqual(data, dwellFixture());
});

import { departureGroups, directionLabel } from "./departures.js";
test("each scheduled departure has an official direction for all service days", () => {
  for (const day of ["Weekday", "Saturday", "Sunday"]) {
    const data = JSON.parse(
      gunzipSync(fs.readFileSync("public/" + day + ".json.gz")),
    );
    const { schedules } = engine(data);
    for (const [id, trains] of Object.entries(schedules)) {
      for (const train of trains) {
        assert.equal(id, train.stationId);
        assert.notEqual(
          directionLabel(id, train.direction),
          "Other trains",
          id,
        );
      }
    }
  }
});
test("a busy direction never crowds out the opposite direction", () => {
  const rows = ["S", "S", "S", "S", "S", "N", "N"].map((direction, wait) => ({
    stationId: "127",
    direction,
    wait,
  }));
  const groups = departureGroups(rows);
  assert.deepEqual(
    groups.map((g) => [g.label, g.trains.map((t) => t.wait)]),
    [
      ["Uptown", [5, 6]],
      ["Downtown", [0, 1, 2]],
    ],
  );
  assert.deepEqual(departureGroups([]), []);
});
test("crosstown and terminal platforms use local destination labels", () => {
  assert.equal(directionLabel("L03", "N"), "West Side");
  assert.equal(directionLabel("L03", "S"), "Brooklyn");
  assert.equal(directionLabel("726", "N"), "Queens");
  assert.equal(directionLabel("725", "S"), "Hudson Yards");
});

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

import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { engine } from "./transit.js";
import { groupStops, stationIndex, lineIndex } from "./navigation.js";

for (const day of ["Weekday", "Saturday", "Sunday"]) {
  const data = JSON.parse(
    gunzipSync(readFileSync("public/" + day + ".json.gz")),
  );
  const { schedules } = engine(data);
  const { points, departures } = groupStops(data.stations, schedules);
  const find = stationIndex(points);
  test(day + " station aliases and merged platforms", () => {
    assert.equal(new Set(Object.values(points)).size, 472);
    assert.equal(find("").length, 469);
    const times = find("Times Square");
    assert.equal(times.length, 1);
    assert.deepEqual(
      new Set(times[0].routes),
      new Set(["127", "725", "902", "R16"].flatMap((id) => points[id][3])),
    );
    assert.deepEqual(points["127"][3].slice().sort(), ["1", "2", "3"]);
    assert.ok(find("23 St").filter((e) => e.title === "23 St").length > 1);
    assert.equal(find("Times Square").length, find("Times Sq").length);
    assert.ok(find("42nd Street").some((e) => e.title === "Times Sq-42 St"));
    assert.equal(find("Queensboro Plaza").length, 1);
    assert.ok(["N", "7"].every((r) => points["718"][3].includes(r)));
    assert.equal(
      departures["718"].length,
      schedules["718"].length + schedules.R09.length,
    );
  });
  test(day + " route order and branch coverage", () => {
    for (const [r, item] of lineIndex(data.patterns, data.runs)) {
      assert(
        data.patterns.some(
          (p) =>
            p[0] === r &&
            p[1] === item.head &&
            p[3].length === item.ids.length &&
            p[3].every(([id], i) => id === item.ids[i]),
        ),
      );
      assert.deepEqual(
        new Set([...item.ids, ...item.extra]),
        new Set(
          Object.keys(data.stations).filter((id) =>
            data.stations[id][3].includes(r),
          ),
        ),
      );
    }
  });
}

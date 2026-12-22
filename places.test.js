import test from "node:test";
import assert from "node:assert/strict";
import { bestPair, localPlaces, nearby } from "./places.js";
const stations = {
  a: ["A", 0, 0],
  b: ["B", 1, 0],
  c: ["C", 5, 0],
  d: ["D", 13, 0],
};
const find = {
  destinations: (id) => new Map(id === "b" ? [[stations.c, ["1"]]] : []),
};
const from = nearby({ ...stations, alias: stations.a }, localPlaces("esb")[0]);
const to = { options: [{ id: "c", meters: 0 }] };
test("projection, aliases and distance limit", () => {
  assert.deepEqual(from.options, [
    { id: "a", meters: 0 },
    { id: "b", meters: 100 },
    { id: "c", meters: 500 },
  ]);
  assert.equal(localPlaces("Lincoln Center")[0][0], "Lincoln Center");
});
test("prefer a connected nearby pair and respect a fixed station", () => {
  assert.deepEqual(bestPair(stations, find, [from, to]), ["b", "c"]);
  assert.deepEqual(
    bestPair(stations, find, [{ options: [from.options[0]] }, to]),
    ["a", "c"],
  );
});
test("either end can be filled first and reverse rechecks service", () => {
  assert.deepEqual(bestPair(stations, find, [null, to]), [undefined, "c"]);
  assert.deepEqual(bestPair(stations, find, [to, from]), ["c", "a"]);
});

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

import { indexVenue, searchVenues } from "./venues.js";
import { linePairs } from "./places.js";
test("business aliases, category, addresses, accents and proximity", () => {
  const rows = [
    ["North Café", -73.98, 40.77, "7 High St", "Coffee/Tea"],
    ["Near", -73.9857, 40.7484, "5 Main St", "Coffee/Tea"],
    ["Bread", -73.98, 40.75, "3 First St", "Bakery Products/Desserts"],
  ].map(indexVenue);
  const search = (q) => searchVenues(rows, q, stations.a).map((row) => row[0]);
  assert.deepEqual(search("coffee shops near me"), ["Near", "North Café"]);
  assert.deepEqual(search("cafe high"), ["North Café"]);
  assert.deepEqual(search("bakeries"), ["Bread"]);
  assert.deepEqual(search("unknown"), []);
});
test("route options consider different platforms without replacing a fixed origin", () => {
  const options = {
    destinations: (id) =>
      new Map([[stations.c, id === "a" ? ["1", "2"] : ["2", "3"]]]),
  };
  const pairs = linePairs(stations, options, [{ ...from, place: true }, to]);
  assert.equal(pairs.get("2").from, "a");
  assert.equal(pairs.get("3").from, "b");
  assert.equal(linePairs(stations, options, [null, to]).size, 0);
});

import { buildingAddress } from "./places.js";
test("residential queries keep boroughs, Queens house numbers and ZIPs but omit unit details", () => {
  for (const unit of [
    "Apt. 4B",
    "Apartment 4B",
    "Unit #4B",
    "#4B",
    "4B",
    "4th Floor",
  ]) {
    assert.equal(
      buildingAddress("12-34 31st Ave, " + unit + ", Queens 11106"),
      "12-34 31st Ave, Queens 11106",
    );
  }
  assert.equal(
    buildingAddress("350 5th Ave Apt 9Z Manhattan"),
    "350 5th Ave Manhattan",
  );
});

// Match common spellings against the abbreviated station names in NYCT's feed.
const words = {
  square: "sq",
  street: "st",
  avenue: "av",
  ave: "av",
  boulevard: "blvd",
  parkway: "pkwy",
  heights: "hts",
  road: "rd",
  center: "ctr",
  centre: "ctr",
  north: "n",
  south: "s",
  east: "e",
  west: "w",
  beach: "b",
  place: "pl",
};
export function normalize(value) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f']/g, "")
    .replace(/(\d)(st|nd|rd|th)\b/g, "$1")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((token) => (Object.hasOwn(words, token) ? words[token] : token))
    .join(" ");
}
// Only combine known transfer platforms. Identical names elsewhere can
// refer to different stations, even within the same borough.
export const timesSquare = ["127", "725", "R16", "902"];
export function stationIndex(stations) {
  const seen = new Set();
  const index = Object.entries(stations)
    .filter(([, value]) => !seen.has(value) && seen.add(value))
    .map(([id, [title, , , routes]]) => ({
      id,
      title,
      routes,
      key: normalize(title),
    }));
  const platforms = index.filter((e) => timesSquare.includes(e.id));
  if (platforms.length > 1) {
    const first = platforms[0];
    first.routes = [...new Set(platforms.flatMap((e) => e.routes))];
    for (const other of platforms.slice(1))
      index.splice(index.indexOf(other), 1);
  }
  return (value) => {
    const q = normalize(value);
    const tokens = q.split(" ");
    return index
      .filter((e) => tokens.every((token) => e.key.includes(token)))
      .sort(
        (a, b) =>
          Number(b.key === q) - Number(a.key === q) ||
          Number(b.key.startsWith(q)) - Number(a.key.startsWith(q)) ||
          a.title.localeCompare(b.title, "en", { numeric: true }),
      );
  };
}
// A single line can have several branches and local/express variants. Use the
// most frequent actual trip, then list stops outside that pattern separately.
export function lineIndex(patterns, runs) {
  const counts = new Uint32Array(patterns.length);
  for (const run of runs) counts[run[0]]++;
  const result = new Map();
  for (const [i, [route, head, , stops]] of patterns.entries()) {
    if (!result.has(route)) result.set(route, { count: 0, all: new Set() });
    const item = result.get(route);
    const ids = stops.map(([id]) => id);
    for (const id of ids) item.all.add(id);
    if (counts[i] > item.count)
      Object.assign(item, { head, ids, count: counts[i] });
  }
  for (const item of result.values()) {
    const trunk = new Set(item.ids);
    item.extra = [...item.all].filter((id) => !trunk.has(id));
  }
  return result;
}

// Co-located platform IDs share a single visible dot. Keep each GTFS ID in
// patterns, but expose the same combined departures and routes at the dot.
export function groupStops(stations, schedules) {
  const grouped = new Map(),
    points = {},
    departures = {};
  for (const [id, [title, x, z, routes]] of Object.entries(stations)) {
    const key = JSON.stringify([title, x, z]);
    if (!grouped.has(key))
      grouped.set(key, { station: [title, x, z, []], trips: [] });
    const { station, trips } = grouped.get(key);
    for (const route of routes)
      if (!station[3].includes(route)) station[3].push(route);
    trips.push(...(schedules[id] || []));
    points[id] = station;
    departures[id] = trips;
  }
  return { points, departures };
}

import { timesSquare } from "./navigation.js";
import { resolveWatch } from "./realtime.js";

// Search merges Times Square into one destination, but departures always
// belong to the platform group the rider picked on the origin card.
const destination = (id) => (timesSquare.includes(id) ? timesSquare[0] : id);

export function directIndex({ patterns, runs = [] }, stations) {
  const frequency = new Uint32Array(patterns.length);
  for (const [index] of runs) frequency[index]++;
  const byOrigin = new Map();
  patterns.forEach(([route, , path, sequence], index) => {
    sequence.forEach(([id], start) => {
      const origin = stations[id];
      if (!byOrigin.has(origin)) byOrigin.set(origin, []);
      byOrigin
        .get(origin)
        .push({ route, path, sequence, start, count: frequency[index] });
    });
  });
  for (const options of byOrigin.values())
    options.sort((a, b) => b.count - a.count);
  function clip({ path, sequence, start }, end) {
    return path.slice(sequence[start][1], sequence[end][1] + 1);
  }
  // A temporary local service can follow a shared corridor. Accept a
  // preview only if every candidate with those exact platform IDs, in
  // order and without any extra stops, agrees on the shape.
  function geometry(options, route, stops) {
    const matching = options.filter((opt) =>
      stops.every((id, j) => opt.sequence[opt.start + j]?.[0] === id),
    );
    const own = matching.filter((opt) => opt.route === route);
    const candidates = own.length ? own : matching;
    const segment = (opt) => clip(opt, opt.start + stops.length - 1);
    if (!candidates.length) return { path: [] };
    const path = segment(candidates[0]);
    for (const opt of candidates.slice(1)) {
      const other = segment(opt);
      if (
        path.length !== other.length ||
        path.some(([x, z], i) => x !== other[i][0] || z !== other[i][1])
      )
        return { path: [] };
    }
    return { path, estimated: !own.length };
  }
  function find(from, to, snapshot, now, filter = null) {
    const origin = stations[from],
      target = stations[destination(to)];
    const options = byOrigin.get(origin) || [];
    const routes = new Set(),
      rides = [];
    let fallback;
    const matches = (id) => stations[destination(id)] === target;
    if (!origin || !target || matches(from))
      return { routes: [], rides, stops: [], path: [] };
    for (const option of options) {
      const { route, sequence, start } = option;
      const end = sequence.findIndex(([id], i) => i > start && matches(id));
      if (end < 0) continue;
      routes.add(route);
      if (!fallback && (!filter || route === filter)) {
        fallback = {
          route,
          stops: sequence.slice(start, end + 1).map(([id]) => id),
          path: clip(option, end),
        };
      }
    }
    const seen = new Set();
    for (const dep of snapshot.departures.get(origin) || []) {
      if (seen.has(dep.key) || !Number.isFinite(dep.time) || dep.time < now)
        continue;
      const run = snapshot.byKey?.get(dep.key);
      if (
        !run ||
        run.route !== dep.route ||
        resolveWatch(snapshot, run, now).status !== "active"
      )
        continue;
      // STOPPED_AT platforms are removed from upcoming by realtime.js.
      const calls = run.stopped
        ? [{ id: run.reported }, ...run.upcoming]
        : run.upcoming;
      const start = calls.findIndex((s) => s.id === dep.stationId);
      if (
        start < 0 ||
        calls.some((s, i) => i > start && s.id === dep.stationId)
      )
        continue;
      const end = calls.findIndex((s, i) => i > start && matches(s.id));
      if (end < 0) continue;
      const { id: meet, time: arrive } = calls[end];
      if (arrive != null && (!Number.isFinite(arrive) || arrive < dep.time))
        continue;
      const { route, head, key } = run;
      routes.add(route);
      if (filter && route !== filter) continue;
      const stops = calls.slice(start, end + 1).map((s) => s.id);
      rides.push({
        key,
        route,
        head,
        depart: dep.time,
        arrive: arrive ?? null,
        meet,
        stops,
        ...geometry(options, route, stops),
      });
      seen.add(key);
    }
    rides.sort((a, b) => a.depart - b.depart || a.key.localeCompare(b.key));
    const preview = rides[0] || fallback;
    return {
      rides,
      routes: [...routes].sort(),
      stops: preview?.stops || [],
      path: preview?.path || [],
      route: preview?.route,
    };
  }
  // Suggestions are typical service, never evidence of a live departure.
  find.destinations = (from) => {
    const result = new Map();
    for (const { sequence, start, route } of byOrigin.get(stations[from]) ||
      []) {
      for (const [id] of sequence.slice(start + 1)) {
        const point = stations[destination(id)];
        if (!result.has(point)) result.set(point, new Set());
        result.get(point).add(route);
      }
    }
    return result;
  };
  return find;
}

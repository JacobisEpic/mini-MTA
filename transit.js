import { replayDirection } from "./departures.js";
const DAY = 86400;

// A shape can be shared by many trips. Keep the source coordinates intact so
// rebuilding an engine from the same feed never appends extra point fields.
function indexShape([route, head, path, stops]) {
  const distance = new Float64Array(path.length);
  const heading = new Float64Array(path.length);
  for (let i = 1; i < path.length; i++) {
    const dx = path[i][0] - path[i - 1][0];
    const dz = path[i][1] - path[i - 1][1];
    distance[i] = distance[i - 1] + Math.hypot(dx, dz);
    heading[i] = dx || dz ? Math.atan2(dx, dz) : heading[i - 1];
  }
  return {
    route,
    head,
    path,
    stops,
    distance,
    heading,
    direction: replayDirection(stops),
  };
}

export function engine({ patterns, runs }) {
  const shapes = patterns.map(indexShape);
  const schedules = {};
  for (const run of runs) {
    const { route, head, stops, direction } = shapes[run[0]];
    // Each run is [pattern, arrival0, departure0, arrival1, departure1, ...].
    // The terminal can have a departure timestamp but takes no new riders.
    for (let i = 0; i < stops.length - 1; i++) {
      const id = stops[i][0];
      (schedules[id] ??= []).push({
        route,
        head,
        stationId: id,
        direction,
        time: run[2 * i + 2],
      });
    }
  }

  function locate(run, now) {
    // GTFS retains service-day times beyond 24:00, even for trips that
    // *start* after midnight. Reject inactive runs before touching geometry.
    const t = now < run[1] ? now + DAY : now;
    if (t < run[1] || t > run[run.length - 1] || run.length < 5) return;
    const { route, head, path, stops, distance, heading } = shapes[run[0]];
    if (path.length < 2) return;

    // Find the first future arrival. During a dwell the next stop already
    // refers to the outgoing leg, but the vehicle stays at the platform.
    let i = 1,
      last = stops.length - 1;
    while (i < last) {
      const mid = (i + last) >>> 1;
      if (run[2 * mid + 1] <= t) i = mid + 1;
      else last = mid;
    }
    const departure = run[2 * i],
      arrival = run[2 * i + 1];
    const terminal = t >= arrival;
    const from = stops[i - 1][1],
      to = stops[i][1];
    const fraction = terminal
      ? 1
      : t <= departure
        ? 0
        : (t - departure) / (arrival - departure);
    const d = distance[from] + fraction * (distance[to] - distance[from]);

    // Search only this leg. Advancing past equal distances skips duplicate
    // shape vertices and keeps the outgoing heading while stopped.
    let j = from + 1,
      end = to;
    while (j < end) {
      const mid = (j + end) >>> 1;
      if (distance[mid] <= d) j = mid + 1;
      else end = mid;
    }
    const [x, z] = path[j - 1],
      [u, v] = path[j];
    const f = terminal
      ? 1
      : (d - distance[j - 1]) / (distance[j] - distance[j - 1] || 1);
    return {
      route,
      head,
      x: x + (u - x) * f,
      z: z + (v - z) * f,
      angle: heading[j],
      next: stops[i][0],
      eta: Math.max(0, arrival - t),
      atStop: terminal ? stops[i][0] : t <= departure ? stops[i - 1][0] : null,
      terminal,
    };
  }
  return { locate, schedules };
}

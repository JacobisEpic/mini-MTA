import Pbf from "pbf";
export const feeds = ["", "-ace", "-bdfm", "-g", "-jz", "-l", "-nqrw"];
export const feedURL = (suffix) =>
  "https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs" + suffix;

// Only decode GTFS-Realtime fields consumed by the map. Pbf skips unknown fields.
function descriptor(tag, d, p) {
  if (tag === 1) d.id = p.readString();
  if (tag === 3) d.date = p.readString();
  if (tag === 4) d.relationship = p.readVarint();
  if (tag === 5) d.route = p.readString();
  if (tag === 1001)
    p.readMessage((field, o, b) => {
      if (field === 2) o.assigned = b.readBoolean();
    }, d);
}
function event(tag, d, p) {
  if (tag === 2) d.time = p.readVarint();
}
function stop(tag, d, p) {
  if (tag === 2) d.arr = p.readMessage(event, {}).time;
  if (tag === 3) d.dep = p.readMessage(event, {}).time;
  if (tag === 4) d.stop = p.readString();
  if (tag === 5) d.skipped = p.readVarint() === 1;
}
function tripUpdate(tag, d, p) {
  if (tag === 1) p.readMessage(descriptor, d);
  if (tag === 2) d.stops.push(p.readMessage(stop, {}));
}
function vehicle(tag, d, p) {
  if (tag === 1) p.readMessage(descriptor, d);
  if (tag === 4) d.status = p.readVarint();
  if (tag === 5) d.time = p.readVarint();
  if (tag === 7) d.stop = p.readString();
}
function entity(tag, d, p) {
  if (tag === 3) d.trips.push(p.readMessage(tripUpdate, { stops: [] }));
  if (tag === 4) d.vehicles.push(p.readMessage(vehicle, { status: 2 }));
}
export function decode(bytes) {
  return new Pbf(bytes).readFields(
    (tag, d, p) => {
      if (tag === 1)
        p.readMessage((key, o, b) => {
          if (key === 3) o.time = b.readVarint();
        }, d);
      if (tag === 2) p.readMessage(entity, d);
    },
    { trips: [], vehicles: [] },
  );
}

export const feedAge = 120;
const vehicleAge = 180;
const tripKey = (t) => [t.date, t.route, t.id].join("/");
const parent = (id) => id?.replace(/[NS]$/, "");
export function fresh(time, now, limit = feedAge) {
  return Number.isFinite(time) && time >= now - limit && time <= now + 15;
}

// Keep the last usable update from each independent feed until it expires.
export async function refresh(
  cache,
  request = fetch,
  clock = () => Date.now() / 1000,
) {
  await Promise.allSettled(
    feeds.map(async (suffix) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await request(feedURL(suffix), {
          signal: controller.signal,
          cache: "no-store",
          credentials: "omit",
        });
        if (!response.ok) return;
        const feed = decode(await response.arrayBuffer());
        if (
          fresh(feed.time, clock()) &&
          feed.time >= (cache.get(suffix)?.time || 0)
        )
          cache.set(suffix, feed);
      } finally {
        clearTimeout(timeout);
      }
    }),
  );
}

// Map the reported stop and adjoining predictions onto a scheduled track.
// Never draw a straight line between stations that do not share a matching leg.
export function liveIndex({ patterns, runs }, stations) {
  const candidates = new Map();
  const samples = [];
  for (const run of runs) samples[run[0]] ??= run;
  patterns.forEach(([route, head, path, stops], index) => {
    const dist = new Float64Array(path.length);
    for (let i = 1; i < path.length; i++)
      dist[i] =
        dist[i - 1] +
        Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    stops.forEach(([id], i) => {
      const k = route + "/" + id;
      if (!candidates.has(k)) candidates.set(k, []);
      candidates.get(k).push({ index, i, path, dist, stops, head });
    });
  });
  function match(route, stops, j) {
    const choices = candidates.get(route + "/" + stops[j].id) || [];
    let best,
      score = -1;
    for (const option of choices) {
      const seq = option.stops,
        i = option.i;
      let value = seq.at(-1)[0] === stops.at(-1).id ? 2 : 0;
      for (const delta of [-1, 1, 2, 3]) {
        if (stops[j + delta] && seq[i + delta]?.[0] === stops[j + delta].id)
          value += Math.abs(delta) === 1 ? 6 : 1;
      }
      if (value > score) {
        score = value;
        best = option;
      }
    }
    return best;
  }
  function build(cache, now, previous = []) {
    const active = new Map(),
      departures = new Map(),
      old = new Map(previous.map((r) => [r.key, r]));
    const sources = [...cache.values()].filter((f) => fresh(f.time, now));
    for (const source of sources) {
      const vehicles = new Map(source.vehicles.map((v) => [tripKey(v), v]));
      for (const trip of source.trips) {
        const key = tripKey(trip),
          v = vehicles.get(key);
        if (
          !trip.id ||
          !trip.route ||
          trip.relationship === 3 ||
          trip.relationship === 7 ||
          !v?.assigned ||
          !fresh(v.time, now, vehicleAge)
        )
          continue;
        const stops = trip.stops
          .filter((s) => !s.skipped)
          .map((s) => ({ ...s, id: parent(s.stop) }));
        const j = stops.findIndex((s) => s.stop === v.stop);
        if (j < 0 || active.has(key)) continue;
        const option = match(trip.route, stops, j);
        if (!option) continue;
        const { i, index, stops: sequence } = option;
        const head = stations[stops.at(-1).id]?.[0] || option.head;
        const route = trip.route;
        for (const s of stops.slice(j, -1)) {
          const time = s.dep || s.arr;
          if (!stations[s.id] || !time || time < now - 5) continue;
          const point = stations[s.id];
          if (!departures.has(point)) departures.set(point, []);
          departures
            .get(point)
            .push({
              time,
              head,
              route,
              stationId: s.id,
              direction: s.stop.at(-1),
              observed: v.time,
            });
        }
        const run = old.get(key) || {};
        const reported = stops[j];
        const stopped = v.status === 1;
        const arriving = reported.arr || reported.dep || v.time;
        const departed = reported.dep || reported.arr || v.time;
        // A STOPPED_AT report can be the last platform observation for the
        // whole leg. Use its predicted departure and the next predicted arrival.
        const next = stopped ? stops[j + 1] : reported;
        const from = stopped ? i : i - 1,
          to = from + 1;
        const end = stopped ? next?.arr || next?.dep : arriving;
        const duration = samples[index][2 * to + 1] - samples[index][2 * to];
        const start = stopped
          ? Math.max(v.time, departed)
          : stops[j - 1]?.dep || end - Math.max(30, duration);
        const mapped =
          from >= 0 &&
          sequence[to]?.[0] === next?.id &&
          next &&
          Number.isFinite(end) &&
          end > start &&
          (stopped ||
            (j > 0 && sequence[from]?.[0] === stops[j - 1].id) ||
            (j === 0 &&
              (sequence[i + 1]?.[0] === stops[j + 1]?.id ||
                i === sequence.length - 1)));
        const terminal = stopped && !next;
        Object.assign(run, {
          key,
          route,
          head,
          option,
          reported: reported.id,
          stopped,
          terminal,
          from,
          to,
          next: next?.id && stations[next.id] ? next.id : reported.id,
          start,
          end,
          mapped,
          observed: v.time,
          feedTime: source.time,
        });
        active.set(key, run);
      }
    }
    return {
      runs: [...active.values()],
      departures,
      count: sources.length,
      updated: Math.min(...sources.map((f) => f.time)),
    };
  }
  return build;
}
export function position(run, now) {
  if (!fresh(run.feedTime, now) || !fresh(run.observed, now, vehicleAge))
    return;
  const { path, dist, stops, i } = run.option;
  let idx = stops[i][1],
    x = path[idx][0],
    z = path[idx][1];
  const atStop =
    run.stopped && (run.terminal || now <= run.start) ? run.reported : null;
  let k = Math.min(path.length - 1, idx + 1);
  if (run.mapped) {
    const a = stops[run.from][1],
      b = stops[run.to][1];
    const fraction = Math.min(
      1,
      Math.max(0, (now - run.start) / (run.end - run.start)),
    );
    const target = dist[a] + (dist[b] - dist[a]) * fraction;
    k = a + 1;
    while (k < b && dist[k] < target) k++;
    const f = (target - dist[k - 1]) / (dist[k] - dist[k - 1] || 1);
    x = path[k - 1][0] + (path[k][0] - path[k - 1][0]) * f;
    z = path[k - 1][1] + (path[k][1] - path[k - 1][1]) * f;
  }
  const angle = k
    ? Math.atan2(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1])
    : 0;
  return {
    x,
    z,
    angle,
    route: run.route,
    head: run.head,
    next: run.next,
    atStop,
    terminal: run.terminal,
    eta: Math.max(0, (run.end || now) - now),
  };
}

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
// The GTFS start_date is the service date, even after midnight. Route is a
// consistency check, never a fallback identity. Keep the key HTML-safe for
// departure buttons and retain the raw ID separately for URLSearchParams.
function tripKey({ date, id }) {
  if (
    typeof id !== "string" ||
    !id.trim() ||
    typeof date !== "string" ||
    !/^\d{8}$/.test(date)
  )
    return;
  const day = new Date(
    date.slice(0, 4) + "-" + date.slice(4, 6) + "-" + date.slice(6),
  );
  if (
    !Number.isFinite(day.valueOf()) ||
    day.toISOString().slice(0, 10).replaceAll("-", "") !== date
  )
    return;
  return date + "." + encodeURIComponent(id).replaceAll("'", "%27");
}

// A repeated identity cannot be resolved by picking the first feed entity.
function unique(records, ambiguous) {
  const index = new Map();
  for (const record of records) {
    const key = tripKey(record);
    if (!key) continue;
    if (index.has(key)) ambiguous.add(key);
    index.set(key, record);
  }
  return index;
}

export function resolveWatch(snapshot, target, now) {
  const key = tripKey(target);
  if (!key || !target.route) return { status: "missing" };
  if (snapshot.ambiguous?.has(key)) return { status: "ambiguous" };
  const run = snapshot.byKey?.get(key);
  if (!run)
    return {
      status: snapshot.stale?.has(key) || !snapshot.count ? "stale" : "missing",
    };
  if (run.route !== target.route) return { status: "ambiguous" };
  if (!fresh(run.feedTime, now) || !fresh(run.observed, now, vehicleAge))
    return { status: "stale" };
  return { status: run.terminal ? "ended" : "active", run };
}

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
export function liveIndex({ patterns }, stations) {
  const candidates = new Map();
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
    const ambiguous = new Set(),
      stale = new Set(),
      sources = [];
    for (const source of cache.values()) {
      if (fresh(source.time, now)) sources.push(source);
      else for (const trip of source.trips) stale.add(tripKey(trip));
    }
    // Check uniqueness across all fresh feeds before creating any map
    // markers or departures. Join only within one feed snapshot.
    unique(
      sources.flatMap((f) => f.trips),
      ambiguous,
    );
    const vehicles = unique(
      sources.flatMap((f) => f.vehicles),
      ambiguous,
    );
    for (const source of sources) {
      const localVehicles = new Set(source.vehicles);
      for (const trip of source.trips) {
        const key = tripKey(trip),
          v = vehicles.get(key);
        if (
          !key ||
          ambiguous.has(key) ||
          !trip.route ||
          !v ||
          !localVehicles.has(v)
        )
          continue;
        stale.delete(key);
        const prior = old.get(key);
        if (v.route !== trip.route || (prior && prior.route !== trip.route)) {
          ambiguous.add(key);
          continue;
        }
        if (
          [trip, v].some((t) => t.relationship === 3 || t.relationship === 7) ||
          !v.assigned
        )
          continue;
        if (
          !fresh(v.time, now, vehicleAge) ||
          (prior && v.time < prior.observed)
        ) {
          stale.add(key);
          continue;
        }
        if (!/[NS]$/.test(v.stop)) continue;
        const stops = trip.stops
          .filter((s) => !s.skipped && s.stop)
          .map((s) => ({ ...s, id: parent(s.stop) }));
        let j = stops.findIndex((s) => s.stop === v.stop);
        const stopped = v.status === 1;
        // Some feeds trim a stopped platform from the prediction list.
        // Only restore the actual observation, never an invented stop time.
        if (
          j < 0 &&
          stopped &&
          stops.length &&
          !trip.stops.some((s) => s.stop === v.stop)
        ) {
          stops.unshift({ id: parent(v.stop), stop: v.stop });
          j = 0;
        }
        if (j < 0) continue;
        if (stops.findIndex((s, i) => i > j && s.stop === v.stop) >= 0) {
          ambiguous.add(key);
          continue;
        }
        const option = match(trip.route, stops, j);
        if (!option) continue;
        const { i, stops: sequence } = option;
        const head = stations[stops.at(-1).id]?.[0] || option.head;
        const route = trip.route;
        for (const s of stops.slice(j, -1)) {
          const time = s.dep || s.arr;
          if (!stations[s.id] || !time || time < now - 5) continue;
          const point = stations[s.id];
          if (!departures.has(point)) departures.set(point, []);
          departures.get(point).push({
            time,
            key,
            head,
            route,
            stationId: s.id,
            direction: s.stop.at(-1),
            observed: v.time,
          });
        }
        const run = prior || {};
        const reported = stops[j];
        const upcoming = stops
          .slice(j + Number(stopped))
          .filter((s) => stations[s.id])
          .map((s) => ({ id: s.id, time: s.arr || s.dep || null }));
        const next = stopped ? stops[j + 1] : reported;
        const from = stopped ? i : i - 1,
          to = from + 1;
        const end = next?.arr || next?.dep || null;
        // Interpolate only over a confirmed adjacent leg. The arrival
        // estimate alone does not tell us when this train departed.
        const previous = stops[j - 1];
        const confirmedPrevious =
          prior?.stopped &&
          fresh(prior.observed, now, vehicleAge) &&
          prior.reported === sequence[from]?.[0] &&
          prior.upcoming[0]?.id === reported.id;
        const start = stopped
          ? Math.max(v.time, reported.dep || v.time)
          : previous?.dep || (confirmedPrevious ? prior.start : null);
        const mapped = Boolean(
          from >= 0 &&
          next &&
          next.id === upcoming[0]?.id &&
          sequence[to]?.[0] === next.id &&
          sequence[to][1] > sequence[from][1] &&
          Number.isFinite(start) &&
          Number.isFinite(end) &&
          end > start &&
          (stopped ||
            (previous ? previous.id === sequence[from][0] : confirmedPrevious)),
        );
        // A truncated list, expired report, or elapsed ETA is not an end
        // event. Require a fresh STOPPED_AT at a real route endpoint.
        const terminal =
          stopped &&
          !next &&
          i === sequence.length - 1 &&
          !!reported.arr &&
          reported.arr <= now + 15 &&
          !(reported.dep > now);
        Object.assign(run, {
          key,
          id: trip.id,
          date: trip.date,
          direction: v.stop.at(-1),
          upcoming,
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
      byKey: active,
      ambiguous,
      stale,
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
    segmentEnd: run.mapped ? k : null,
    route: run.route,
    head: run.head,
    next: run.next,
    atStop,
    terminal: run.terminal,
    eta: run.upcoming[0]?.time ? Math.max(0, run.upcoming[0].time - now) : null,
  };
}

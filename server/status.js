import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { directionLabel } from "../departures.js";
import { groupStops } from "../navigation.js";
import {
  feedAge,
  liveIndex,
  refresh as poll,
  resolveWatch,
} from "../realtime.js";
import { parseWatch } from "../watch-link.js";

const canonical = "https://jacobisepic.github.io/mini-MTA/";
const allowed = new Set(["watch", "date", "route", "meet"]);
const network = JSON.parse(
  gunzipSync(
    readFileSync(new URL("../public/Weekday.json.gz", import.meta.url)),
  ),
);
const { points } = groupStops(network.stations, {});
const routes = new Set(network.patterns.map(([route]) => route));
const index = liveIndex(network, points);

function targetOf(link) {
  // The URL is data. Requests are made only to the fixed MTA endpoints.
  if (
    typeof link !== "string" ||
    !link.startsWith(canonical + "?") ||
    /[#\x00-\x20\x7f]/.test(link)
  )
    return null;
  const target = parseWatch(link);
  if (!target || target.invalid || !routes.has(target.route)) return null;
  const query = new URL(link).searchParams;
  if ([...query.keys()].some((k) => !allowed.has(k))) return null;
  if (query.has("meet") && !Object.hasOwn(points, target.meet)) return null;
  return target;
}

// One cache per server, not per activity. Concurrent previews share the
// same seven requests and see either the old or the new completed snapshot.
export function createTracker({
  request = fetch,
  clock = () => Date.now() / 1000,
} = {}) {
  const cache = new Map();
  let snapshot = index(cache, clock());
  let pending;
  function refresh() {
    pending ??= poll(cache, request, clock)
      .then(() => {
        snapshot = index(cache, clock(), snapshot.runs);
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }

  function lookup(link, now = clock()) {
    const target = targetOf(link);
    if (!target) return null;
    const { status, run } = resolveWatch(snapshot, target, now);
    const state = {
      status,
      head: run?.head ?? "",
      direction: "",
      next: null,
      meetup: target.meet ? points[target.meet][0] : null,
      eta: null,
      stops: null,
      updated: run
        ? Math.min(run.observed, run.feedTime)
        : Math.floor(Math.min(now, snapshot.updated)),
    };
    if (!run) {
      const expiry = snapshot.updated + feedAge;
      if (expiry <= now) state.status = "stale";
      return {
        state,
        staleDate: state.status === "stale" ? Math.floor(now) : expiry,
      };
    }
    // Match realtime.js's independent feed and vehicle freshness windows.
    const staleDate = Math.min(run.feedTime + feedAge, run.observed + 180);
    if (target.meet && run.stopped && run.reported === target.meet) {
      state.status = "arrived";
      state.stops = 0;
    } else if (status === "active") {
      const label = directionLabel(run.reported, run.direction);
      state.direction = label === "Other trains" ? "" : label;
      const stops = run.upcoming;
      state.next = points[stops[0]?.id]?.[0] ?? null;
      // Never substitute the next ETA for a skipped or missing meetup.
      const i = target.meet ? stops.findIndex((s) => s.id === target.meet) : 0;
      if (
        stops[i] &&
        (!target.meet || !stops.some((s, j) => j > i && s.id === target.meet))
      ) {
        const { time } = stops[i];
        state.stops = i + 1;
        if (Number.isSafeInteger(time) && time >= now) state.eta = time;
      }
    }
    return { state, staleDate };
  }
  return { refresh, lookup };
}

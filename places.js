import { normalize, timesSquare } from "./navigation.js";

// Representative points, not entrances. Keep the local search usable offline.
const spots = [
  ["Empire State Building", -73.9857, 40.7484, "esb"],
  ["Central Park South", -73.973, 40.7644, "plaza hotel"],
  ["Rockefeller Center", -73.9787, 40.7587, "30 rock radio city"],
  ["Madison Square Garden", -73.9934, 40.7505, "msg penn station"],
  ["Brooklyn Bridge · Manhattan", -74.0046, 40.7125, "city hall"],
  ["Grand Central Terminal", -73.9772, 40.7527, "grand central station"],
  ["Bryant Park", -73.9836, 40.7536],
  ["The Metropolitan Museum of Art", -73.9632, 40.7794, "the met museum"],
  ["American Museum of Natural History", -73.974, 40.7813, "amnh"],
  ["Lincoln Center", -73.9835, 40.7725],
  ["Museum of Modern Art", -73.9776, 40.7614, "moma"],
  ["One World Trade Center", -74.0134, 40.7127, "wtc freedom tower"],
  ["Washington Square Park", -73.9973, 40.7308, "nyu greenwich village"],
  ["SoHo", -74.0007, 40.7244],
  ["Chinatown", -73.997, 40.7158],
  ["Chelsea Market", -74.006, 40.7425, "high line"],
  ["Hudson Yards", -74.0023, 40.7537, "vessel"],
  ["East Village", -73.984, 40.7265],
  ["Lower East Side", -73.989, 40.718],
  ["Upper East Side", -73.956, 40.774],
  ["Upper West Side", -73.977, 40.787],
  ["Harlem", -73.947, 40.809, "apollo theater"],
  ["Financial District", -74.009, 40.707, "fidi wall street"],
  ["Battery Park", -74.016, 40.704],
  ["DUMBO", -73.99, 40.703],
  ["Williamsburg", -73.957, 40.716],
  ["Barclays Center", -73.975, 40.683],
  ["Prospect Park · Grand Army Plaza", -73.97, 40.673],
  ["Brooklyn Museum", -73.9636, 40.671],
  ["Coney Island Boardwalk", -73.979, 40.573],
  ["Yankee Stadium", -73.926, 40.8296],
  ["Citi Field", -73.8458, 40.7571],
  ["Long Island City", -73.94, 40.748, "lic"],
  ["Astoria", -73.919, 40.764],
  ["Flushing", -73.831, 40.759],
];
export function localPlaces(query) {
  const tokens = normalize(query).split(" ");
  return spots
    .filter(([label, , , alias = ""]) =>
      tokens.every((t) => normalize(label + " " + alias).includes(t)),
    )
    .slice(0, 6);
}
export async function addresses(text, signal) {
  const url = new URL("https://geosearch.planninglabs.nyc/v2/search");
  url.searchParams.set("text", text);
  const response = await fetch(url, {
    signal,
    referrerPolicy: "no-referrer",
    credentials: "omit",
  });
  if (!response.ok) throw Error("Address lookup failed");
  return (await response.json()).features.flatMap(
    ({ geometry, properties }) => {
      const [lon, lat] = geometry?.coordinates || [];
      const label = properties?.label;
      return typeof label === "string" &&
        Number.isFinite(lon) &&
        Number.isFinite(lat) &&
        lon > -74.3 &&
        lon < -73.65 &&
        lat > 40.45 &&
        lat < 40.95
        ? [[label, lon, lat]]
        : [];
    },
  );
}
export function nearby(stations, [label, lon, lat]) {
  // Same rotation and scale as prepare.py. One map unit is about 100 m.
  const x = (lon + 73.9857) * 844,
    y = (lat - 40.7484) * 1111;
  const seen = new Set();
  const options = [];
  for (const [id, s] of Object.entries(stations)) {
    if (seen.has(s)) continue;
    seen.add(s);
    const meters = Math.round(
      100 *
        Math.hypot(
          s[1] - (0.875 * x - 0.484 * y),
          s[2] - (-0.484 * x - 0.875 * y),
        ),
    );
    if (meters <= 1200) options.push({ id, meters });
  }
  return {
    label,
    options: options.sort((a, b) => a.meters - b.meters).slice(0, 10),
  };
}
export function bestPair(stations, find, ends) {
  const [origins, targets] = ends.map((e) => e?.options || []);
  let best,
    score = Infinity;
  for (const a of origins) {
    const lines = find.destinations(a.id);
    for (const b of targets) {
      const dest = timesSquare.includes(b.id) ? timesSquare[0] : b.id;
      const distance = a.meters + b.meters;
      if (
        distance < score &&
        lines.has(stations[dest]) &&
        stations[a.id] !== stations[b.id] &&
        !(timesSquare.includes(a.id) && timesSquare.includes(b.id))
      ) {
        score = distance;
        best = [a.id, b.id];
      }
    }
  }
  return best || [origins[0]?.id, targets[0]?.id];
}

// Each line can use a different pair of nearby stations.
export function linePairs(stations, find, ends) {
  const pairs = new Map();
  if (!ends?.every(Boolean) || !ends.some((end) => end.place)) return pairs;
  for (const a of ends[0].options) {
    const connections = find.destinations(a.id);
    for (const b of ends[1].options) {
      if (
        stations[a.id] === stations[b.id] ||
        (timesSquare.includes(a.id) && timesSquare.includes(b.id))
      )
        continue;
      const dest = timesSquare.includes(b.id) ? timesSquare[0] : b.id;
      const distance = a.meters + b.meters;
      for (const route of connections.get(stations[dest]) || []) {
        if (!pairs.has(route) || pairs.get(route).distance > distance)
          pairs.set(route, { from: a.id, to: b.id, distance });
      }
    }
  }
  return new Map([...pairs].sort((a, b) => a[1].distance - b[1].distance));
}

// NYC GeoSearch works at building level. Preview the exact string sent.
export function buildingAddress(input) {
  return input
    .replace(
      /(?:^|[,\s]+)(?:apt|apartment|unit|suite|ste|room|rm|floor|fl)(?=\b|\d)\.?\s*#?\s*[a-z0-9-]+\b/gi,
      " ",
    )
    .replace(/#\s*[a-z0-9-]+\b/gi, " ")
    .replace(
      /(?:^|[,\s]+)\d+(?:st|nd|rd|th)?\s+(?:floor|fl)\.?(?=\s|,|$)/gi,
      " ",
    )
    .replace(/(?:,\s*|\s+)\d{1,3}[a-z](?=\s*,|$)/gi, " ")
    .replace(/\s*,(?:\s*,)*\s*/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/^[,\s]+|[,\s]+$/g, "");
}

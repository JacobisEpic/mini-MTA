let data;
async function load() {
  const response = await fetch("./venues.json.gz");
  if (!response.ok) throw Error("Venue catalog unavailable");
  const bytes = new Uint8Array(await response.arrayBuffer());
  const stream = new Blob([bytes]).stream();
  const rows = await new Response(
    bytes[0] === 31
      ? stream.pipeThrough(new DecompressionStream("gzip"))
      : stream,
  ).json();
  return rows.map(indexVenue);
}
const clean = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function indexVenue(row) {
  const [title, lon, lat, address, type] = row;
  const name = clean(title);
  const tags = clean(type);
  const cafe = /coffee|cafe|espresso/.test(name + " " + tags)
    ? " coffee cafe coffeehouse"
    : "";
  const bakery = /bakery|bakeshop|bake shop|patisserie/.test(name + " " + tags)
    ? " bakery pastries"
    : "";
  const x = (lon + 73.9857) * 844,
    y = (lat - 40.7484) * 1111;
  return {
    row,
    name,
    key: name + " " + clean(address) + " " + tags + cafe + bakery,
    x: 0.875 * x - 0.484 * y,
    z: -0.484 * x - 0.875 * y,
  };
}
export function searchVenues(rows, query, center) {
  const q = clean(query)
    .replace(/\b(near me|nearby)\b/g, "")
    .trim()
    .replace(/\bbakeries\b/g, "bakery")
    .replace(/\bcafes\b|coffee shops?/g, "cafe");
  if (q.length < 2) return [];
  const tokens = q.split(" ");
  const found = [];
  const category = /^(cafe|bakery|coffee|pizza|tea|bar|restaurant)$/.test(q);
  for (const item of rows) {
    if (!tokens.every((word) => item.key.includes(word))) continue;
    const distance = Math.hypot(item.x - center[1], item.z - center[2]);
    const rank =
      category || item.name === q
        ? 0
        : item.name.startsWith(q)
          ? 1
          : item.name.includes(q)
            ? 2
            : 3;
    found.push({ rank, distance, row: item.row });
  }
  return found
    .sort((a, b) => a.rank - b.rank || a.distance - b.distance)
    .slice(0, 8)
    .map((m) => m.row);
}
export async function businesses(query, center) {
  data ??= load().catch((e) => {
    data = null;
    throw e;
  });
  return searchVenues(await data, query, center);
}

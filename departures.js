import directions from "./directions.json" with { type: "json" };

export function replayDirection(stops) {
  return stops.length > 1
    ? directions.legs[stops[0][0] + "/" + stops[1][0]]
    : undefined;
}

export function directionLabel(id, dir) {
  // At Hudson Yards the station table reverses the sole outbound platform.
  if (id === "726" && dir === "N") return "Queens";
  const label = directions.labels[id]?.[dir === "N" ? 0 : dir === "S" ? 1 : -1];
  return !label || label === "Last Stop" ? "Other trains" : label;
}

export function departureGroups(upcoming, limit = 3) {
  const groups = new Map();
  for (const train of upcoming) {
    const label = directionLabel(train.stationId, train.direction);
    if (!groups.has(label))
      groups.set(label, { label, direction: train.direction, trains: [] });
    const { trains } = groups.get(label);
    if (trains.length < limit) trains.push(train);
  }
  return [...groups.values()].sort(
    (a, b) =>
      String(a.direction).localeCompare(String(b.direction)) ||
      a.label.localeCompare(b.label),
  );
}

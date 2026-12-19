// Synthetic GTFS-RT wire data. Stop order matches a scheduled 3 to Harlem-148 St.
// The first refresh crosses midnight in New York without changing service day.
import Pbf from "pbf";
export const start = Date.parse("2026-12-18T23:59:45-05:00") / 1000;
export const date = "20261218";
export const chosen = "141000_3..N01R";
export const meetup = "123";
const service = [
  "132",
  "128",
  "127",
  "123",
  "120",
  "227",
  "226",
  "225",
  "224",
  "302",
  "301",
];

function descriptor({ id, date }, w) {
  w.writeStringField(1, id);
  w.writeStringField(3, date);
  w.writeStringField(5, "3");
  w.writeMessage(
    1001,
    (_, p) => {
      p.writeBooleanField(2, true);
      p.writeVarintField(3, 1);
    },
    null,
  );
}
function stop({ id, time }, w) {
  const event = (at, p) => p.writeVarintField(2, at);
  w.writeMessage(2, event, time);
  if (id !== service.at(-1)) w.writeMessage(3, event, time + 15);
  w.writeStringField(4, id + "N");
}
function update(run, w) {
  w.writeMessage(1, descriptor, run);
  service.slice(run.offset).forEach((id, i) => {
    w.writeMessage(2, stop, {
      id,
      time:
        i === 0
          ? run.now - 5
          : run.now +
            run.wait +
            (run.offset + i - 2) * 180 +
            (id === meetup ? run.delay : 0),
    });
  });
}
function vehicle(run, w) {
  w.writeMessage(1, descriptor, run);
  w.writeVarintField(4, 1);
  w.writeVarintField(5, run.now);
  w.writeStringField(7, service[run.offset] + "N");
}
function entity({ run, field }, w) {
  w.writeStringField(1, field + "-" + run.id);
  w.writeMessage(field, field === 3 ? update : vehicle, run);
}
export function fixture({
  now = start,
  phase = "initial",
  numbered = true,
} = {}) {
  const p = new Pbf();
  p.writeMessage(
    1,
    (_, w) => {
      w.writeStringField(1, "2.0");
      w.writeVarintField(3, now);
    },
    null,
  );
  const runs = [
    { id: "140700_3..N01R", date, now, offset: 1, wait: 100, delay: 0 },
  ];
  if (phase !== "missing")
    runs.push({
      id: chosen,
      date: phase === "rollover" ? "20261219" : date,
      now,
      offset: phase === "terminal" ? service.length - 1 : 0,
      wait: 280,
      delay: phase === "delayed" ? 120 : 0,
    });
  if (phase === "ambiguous") runs.push({ ...runs[1] });
  if (numbered)
    for (const run of runs)
      for (const field of [3, 4]) p.writeMessage(2, entity, { run, field });
  return Buffer.from(p.finish());
}

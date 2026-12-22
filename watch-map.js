import { Vector3 } from "three";
import "./watch-map.css";

// Stop tracing at the first divergence from the matched GTFS pattern.
// A rerouted train can still have valid ETAs beyond the known geometry.
function remainingTrack(run, position, upcoming) {
  if (!run.option || !position || !upcoming.length) return [];
  const { i, path, stops } = run.option;
  const first = run.mapped ? run.to : i + (run.stopped ? 1 : 0);
  let last = first - 1;
  for (const stop of upcoming) {
    if (stops[last + 1]?.[0] !== stop.id) break;
    last++;
  }
  if (last < first) return [];
  const end = stops[last][1] + 1;
  if (run.mapped && Number.isInteger(position.segmentEnd)) {
    return [[position.x, position.z], ...path.slice(position.segmentEnd, end)];
  }
  return path.slice(stops[run.mapped ? first : i][1], end);
}

export function watchMap({ map, stations, project, color, name }) {
  const layer = document.createElement("div");
  layer.className = "watchMap";
  layer.setAttribute("aria-hidden", "true");
  layer.innerHTML = `
    <svg class="watchTrack" fill="none" stroke-linejoin="round" stroke-linecap="round">
      <path stroke="white" stroke-width="11"/>
      <path stroke="var(--rail)" stroke-width="7"/>
    </svg>
    <div class="watchCar" hidden><b></b></div>`;
  map.append(layer);
  const paths = layer.querySelectorAll("path");
  const car = layer.querySelector(".watchCar");
  const dots = Array.from({ length: 3 }, () => {
    const dot = document.createElement("div");
    dot.className = "watchDot";
    dot.hidden = true;
    const label = document.createElement("span");
    dot.append(label);
    layer.append(dot);
    return { dot, label };
  });

  let train,
    track = [],
    points = [];
  function update({ run, position, meet }) {
    train = run && position;
    car.hidden = !train;
    if (run) {
      layer.style.setProperty("--rail", color(run.route));
      const letter = name(run.route);
      car.classList.toggle("express", letter.length > 1);
      car.classList.toggle(
        "lightRail",
        ["N", "Q", "R", "W", "L"].includes(run.route),
      );
      if (car.firstChild.textContent !== letter)
        car.firstChild.textContent = letter;
    }
    const upcoming = run?.upcoming || [];
    const index = upcoming.findIndex((s) => s.id === meet);
    const segment = upcoming.slice(0, index < 0 ? dots.length : index + 1);
    const next = segment.slice(0, dots.length);
    if (segment.length > dots.length) next[dots.length - 1] = segment.at(-1);
    track = run ? remainingTrack(run, train, segment) : [];
    points = [];
    dots.forEach(({ dot, label }, idx) => {
      const id = next[idx]?.id;
      const stop = stations[id];
      dot.hidden = !stop;
      if (!stop) return;
      const isMeet = meet === id;
      const title = (isMeet ? "Meet · " : "") + stop[0];
      if (label.textContent !== title) label.textContent = title;
      dot.classList.toggle("meet", isMeet);
      points.push({ dot, label, point: [stop[1], stop[2]] });
    });
    // Reserve a label for the meetup first, even on crowded crosstown legs.
    points.sort(
      (a, b) =>
        Number(b.dot.classList.contains("meet")) -
        Number(a.dot.classList.contains("meet")),
    );
    const frame = points.map((stop) => stop.point);
    if (train) frame.push([train.x, train.z]);
    return frame.concat(track);
  }

  const scratch = new Vector3();
  const screen = ([x, z]) => project(scratch.set(x, 0, z));
  function layout() {
    const d = track.length ? "M" + track.map(screen).join(" ") : "";
    if (paths[0].getAttribute("d") !== d)
      for (const path of paths) path.setAttribute("d", d);

    // Leave room for the logo and the watch sheet. Prefer a clear side for
    // each label, then try above/below for crosstown and tightly spaced stops.
    const desktop = innerWidth >= 760;
    const left = desktop ? 390 : 10,
      right = innerWidth - 10;
    const bottom = desktop
      ? innerHeight - 12
      : (document.getElementById("watchPanel")?.getBoundingClientRect().top ??
          innerHeight * 0.51) - 8;
    const occupied = [];
    const coords = points.map(({ point }) => screen(point));
    const widths = points.map(({ label }) => label.offsetWidth);
    const center = train && screen([train.x, train.z]);
    if (train) {
      const { x, z, angle } = train;
      const [u, v] = center;
      const [a, b] = screen([x + Math.sin(angle), z + Math.cos(angle)]);
      const rotation = Math.atan2(u - a, b - v);
      car.style.transform = `translate(${u}px,${v}px) rotate(${rotation}rad)`;
      car.firstChild.style.transform = `rotate(${-rotation}rad)`;
      occupied.push([u - 24, v - 26, u + 24, v + 26]);
    }
    for (const [x, y] of coords)
      occupied.push([x - 10, y - 10, x + 10, y + 10]);
    points.forEach(({ dot, label }, i) => {
      const [x, y] = coords[i];
      dot.style.transform = `translate(${x}px,${y}px)`;
      const width = widths[i];
      const pad =
        center && Math.hypot(x - center[0], y - center[1]) < 38 ? 31 : 14;
      const centered =
        Math.max(left, Math.min(x - width / 2, right - width)) - x;
      const candidates = [
        [pad, -13],
        [-pad - width, -13],
        [centered, -pad - 26],
        [centered, pad],
        [centered, -pad - 54],
        [centered, pad + 28],
      ];
      const place = candidates.find(([dx, dy]) => {
        const u = x + dx,
          v = y + dy;
        return (
          u >= left &&
          u + width <= right &&
          v >= 70 &&
          v + 26 <= bottom &&
          occupied.every(
            ([a, b, c, d]) => u + width <= a || u >= c || v + 26 <= b || v >= d,
          )
        );
      });
      label.style.visibility = place ? "visible" : "hidden";
      if (!place) return;
      const [dx, dy] = place;
      label.style.transform = `translate(${dx}px,${dy}px)`;
      occupied.push([x + dx - 3, y + dy - 3, x + dx + width + 3, y + dy + 29]);
    });
  }
  return { update, layout, destroy: () => layer.remove() };
}

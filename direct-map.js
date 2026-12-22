import { Vector3 } from "three";
import "./direct-map.css";

// Project only the verified portion of the trip. Without a shape, the two
// stations are still useful, but a straight line would suggest a false route.
export function directMap({ map, stations, project, color }) {
  const layer = document.createElement("div");
  layer.className = "directMap";
  layer.setAttribute("aria-hidden", "true");
  layer.innerHTML = `
    <svg class="directTrack" fill="none" stroke-linejoin="round" stroke-linecap="round">
      <path stroke="white" stroke-width="12"/>
      <path stroke="var(--rail)" stroke-width="8"/>
      <g fill="white" stroke="#122942" stroke-width="2.5"></g>
    </svg>
    <div class="directEndpoint" data-point="A"><span></span></div>
    <div class="directEndpoint" data-point="B"><span></span></div>`;
  map.append(layer);
  const labels = [];
  const pins = [...layer.querySelectorAll(".directEndpoint")];
  const rails = layer.querySelectorAll("path");
  const dots = layer.querySelector("g");
  const scratch = new Vector3();
  const screen = ([x, z]) => project(scratch.set(x, 0, z));
  const stationPoint = (id) => stations[id]?.slice(1, 3);
  let endpoints = [],
    track = [],
    stops = [];

  function update({ from, to, ride }) {
    endpoints = [from, to].map(stationPoint);
    pins.forEach((pin, i) => {
      pin.hidden = !endpoints[i];
      const title = stations[i ? to : from]?.[0] || "";
      if (pin.firstChild.textContent !== title)
        pin.firstChild.textContent = title;
    });
    track = ride?.path || [];
    const rail = ride?.route ? color(ride.route) : "#1769ed";
    layer.style.setProperty("--rail", rail);
    stops = (ride?.stops || []).slice(1, -1).map(stationPoint).filter(Boolean);
    while (labels.length > stops.length) labels.pop().remove();
    stops.forEach((_, i) => {
      if (!labels[i]) {
        const label = document.createElement("span");
        label.className = "directStopLabel";
        layer.append(label);
        labels.push(label);
      }
      labels[i].textContent = stations[ride.stops[i + 1]][0];
    });
    while (dots.childElementCount > stops.length) dots.lastChild.remove();
    while (dots.childElementCount < stops.length)
      dots.append(
        document.createElementNS("http://www.w3.org/2000/svg", "circle"),
      );
    return [...endpoints.filter(Boolean), ...stops, ...track];
  }

  function layout() {
    const projected = track.map(screen);
    const d = projected.length ? "M" + projected.join(" ") : "";
    if (rails[0].getAttribute("d") !== d)
      for (const rail of rails) rail.setAttribute("d", d);
    const anchors = endpoints.map((point) => point && screen(point));
    const occupied = anchors
      .filter(Boolean)
      .map(([x, y]) => [x - 18, y - 18, x + 18, y + 18]);
    const intermediate = stops.map(screen);
    const accepted = anchors.filter(Boolean);
    intermediate.forEach(([x, y], i) => {
      // Simplify densely packed stops without shifting the train line.
      const show = accepted.every(
        ([u, v], j) => Math.hypot(x - u, y - v) > (j < 2 ? 21 : 12),
      );
      const dot = dots.children[i];
      dot.setAttribute("r", show ? "5" : "0");
      if (!show) return;
      dot.setAttribute("cx", x);
      dot.setAttribute("cy", y);
      accepted.push([x, y]);
    });

    // Reserve both station markers first, then favor label placements that
    // leave the route and nearby stops visible.
    const desktop = innerWidth >= 760;
    const left = desktop ? 388 : 8;
    const bottom = desktop
      ? innerHeight - 8
      : (document.getElementById("directPanel")?.getBoundingClientRect().top ??
          innerHeight * 0.47) - 6;
    const stopWidths = labels.map((label) => label.offsetWidth);
    const widths = pins.map((pin) => pin.firstChild.offsetWidth);
    anchors.forEach((point, i) => {
      if (!point) return;
      const [x, y] = point,
        w = widths[i],
        pin = pins[i];
      pin.style.transform = `translate(${x}px,${y}px)`;
      const center = Math.max(left, Math.min(innerWidth - 8 - w, x - w / 2));
      let best = Infinity,
        place;
      for (const [u, v] of [
        [x + 20, y - 14],
        [x - w - 20, y - 14],
        [center, y - 48],
        [center, y + 20],
        [center, y - 80],
        [center, y + 52],
      ]) {
        if (u < left || u + w > innerWidth - 8 || v < 64 || v + 28 > bottom)
          continue;
        if (
          occupied.some(
            ([a, b, c, d]) => u < c && u + w > a && v < d && v + 28 > b,
          )
        )
          continue;
        const overlaps = ([a, b]) =>
          a > u - 6 && a < u + w + 6 && b > v - 6 && b < v + 34;
        const cost =
          Number(projected.some(overlaps)) +
          Number(intermediate.some(overlaps));
        if (cost < best) {
          place = [u, v];
          best = cost;
          if (!cost) break;
        }
      }
      const label = pin.firstChild;
      label.style.visibility = place ? "visible" : "hidden";
      if (place) {
        const [u, v] = place;
        label.style.transform = `translate(${u - x}px,${v - y}px)`;
        occupied.push([u - 3, v - 3, u + w + 3, v + 31]);
      }
    });
    labels.forEach((label, i) => {
      const [x, y] = intermediate[i],
        w = stopWidths[i];
      label.style.visibility = "hidden";
      if (
        dots.children[i].getAttribute("r") === "0" ||
        y < 80 ||
        y > bottom - 14
      )
        return;
      const avoid = ([a, b]) => Math.abs(b - y) < 16;
      for (const leftEdge of [x + 12, x - w - 12]) {
        const rightEdge = leftEdge + w;
        if (leftEdge < left || rightEdge > innerWidth - 8) continue;
        if (
          occupied.some(
            ([a, b, c, d]) =>
              leftEdge < c && rightEdge > a && y - 12 < d && y + 12 > b,
          )
        )
          continue;
        if (
          accepted.some(
            (p) => avoid(p) && p[0] > leftEdge - 6 && p[0] < rightEdge + 6,
          )
        )
          continue;
        label.style.transform = `translate(${leftEdge}px,${y - 11}px)`;
        label.style.visibility = "visible";
        occupied.push([leftEdge - 3, y - 14, rightEdge + 3, y + 14]);
        break;
      }
    });
  }
  return { update, layout, destroy: () => layer.remove() };
}

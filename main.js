import { directView } from "./direct-view.js";
import { directIndex } from "./direct.js";
import { watchView } from "./watching.js";
import { watchURL, parseWatch } from "./watch-link.js";
import { directionLabel } from "./departures.js";
import { departureGroups } from "./departures.js";
import { startGesture, limitTilt, limitSpan, offset } from "./gestures.js";
import { feeds, liveIndex, refresh, position, feedAge } from "./realtime.js";
import {
  normalize,
  stationIndex,
  timesSquare,
  lineIndex,
  groupStops,
} from "./navigation.js";
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  createIcons,
  TrainFront,
  Search,
  Info,
  SlidersHorizontal,
  Pause,
  Play,
  Map as MapIcon,
  Scan,
} from "lucide";
import "@fontsource-variable/manrope";
import "./style.css";
import "./picker.css";
import { city } from "./city";
import { engine } from "./transit";
const icons = () =>
  createIcons({
    icons: {
      TrainFront,
      Search,
      Info,
      SlidersHorizontal,

      Pause,
      Play,
      Map: MapIcon,

      Scan,
    },
  });
icons();
const $ = (s) => document.querySelector(s),
  map = $("#map");
const options = $("#options"),
  panel = $("article");
let suspendedCard = false;
function filters(open) {
  if (open !== options.hidden) return;
  if (open) {
    suspendedCard = !panel.hidden;
    panel.hidden = true;
  } else if (suspendedCard) {
    panel.hidden = false;
    suspendedCard = false;
    if (selected && document.activeElement !== input) update();
  }
  options.hidden = !open;
  $("#filters").setAttribute("aria-expanded", String(open));
  if (open) {
    $("#results").hidden = true;
    $(".search input").blur();
  }
}
$("#filters").onclick = () => filters(options.hidden);
$("#done").onclick = () => filters(false);
document.addEventListener(
  "pointerdown",
  (e) => {
    if (!options.hidden && !e.target.closest("#options,#filters")) {
      filters(false);
      if (map.contains(e.target)) e.stopPropagation();
    }
  },
  true,
);
const daySelect = $("#day");
const url = new URL(location.href);
const initialWatch = parseWatch(url.href);
let expanded = false,
  watching = null,
  boarding = null,
  picking = false;
daySelect.value = initialWatch ? "Live" : url.searchParams.get("day") || "Live";
if (!daySelect.value) daySelect.value = "Live";
const day = daySelect.value;
const live = day === "Live";
const statusLabel = $("#replay");
const newYork = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
});
$("#speed").hidden = live;
statusLabel.textContent = live ? "Connecting…" : day + " replay";
daySelect.onchange = () => {
  const url = new URL(location.href);
  url.searchParams.set("day", daySelect.value);
  location.assign(url);
};
async function loadNetwork() {
  const response = await fetch("./" + (live ? "Weekday" : day) + ".json.gz");
  if (!response.ok) throw Error(response.status);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const source = new Blob([bytes]);
  return bytes[0] === 31
    ? new Response(
        source.stream().pipeThrough(new DecompressionStream("gzip")),
      ).json()
    : JSON.parse(await source.text());
}
const data = await loadNetwork().catch((err) => {
  map.textContent =
    "Could not load the subway schedule. Please refresh in a current browser.";
  throw err;
});

const { patterns, runs } = data,
  { locate, schedules: platformTrips } = engine(data);
const { points: stations, departures: schedules } = groupStops(
  data.stations,
  platformTrips,
);
const findStations = stationIndex(stations),
  lineDetails = lineIndex(patterns, runs);
let findDirect;
const liveFeeds = new Map();
const buildSnapshot = live ? liveIndex(data, stations) : null;
let snapshot = { runs: [], departures: new Map(), count: 0, updated: Infinity };
let fetching = false,
  attempted = false,
  refreshTimer;
function setLiveStatus() {
  const label = !playing
    ? "Paused snapshot"
    : !attempted
      ? "Connecting…"
      : snapshot.count === 0
        ? "Offline · Retrying"
        : snapshot.count < feeds.length
          ? "Partial · " + snapshot.count + "/7"
          : "Live · MTA";
  if (statusLabel.textContent !== label) statusLabel.textContent = label;
  statusLabel.dataset.state = !playing
    ? "paused"
    : snapshot.count === feeds.length
      ? "live"
      : attempted
        ? "partial"
        : "pending";
}
function syncSnapshot() {
  snapshot = buildSnapshot(liveFeeds, now, snapshot.runs);
  if (selected?.key && !snapshot.runs.includes(selected)) selected.lost = true;
  dirty = true;
  tick = -1;
  setLiveStatus();
}
async function poll() {
  if (!live || fetching || !playing || document.hidden) return;
  fetching = true;
  clearTimeout(refreshTimer);
  try {
    await refresh(liveFeeds);
    if (playing) {
      attempted = true;
      now = Date.now() / 1000;
      syncSnapshot();
    }
  } finally {
    fetching = false;
    if (playing && !document.hidden) refreshTimer = setTimeout(poll, 30000);
  }
}
const palette = {
  123: "#ed253a",
  456: "#009653",
  7: "#ac38bc",
  ACE: "#075ad9",
  BDFM: "#ff6510",
  NQRW: "#ffbd00",
  JZ: "#915334",
  L: "#8994a2",
  G: "#619e2a",
  S: "#525b70",
};
const shuttles = {
  GS: "42 St Shuttle",
  FS: "Franklin Avenue Shuttle",
  H: "Rockaway Park Shuttle",
};
const name = (r) => (shuttles[r] ? "S" : r);
const routeName = (r) => shuttles[r] || r + " Line";
const color = (r) =>
  Object.entries(palette).find(([k]) => k.includes(name(r)[0]))[1];
const badge = (r) =>
  '<span class="badge" style="background:' +
  color(r) +
  '">' +
  name(r) +
  "</span>";
const scene = new T.Scene(),
  cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
const renderer = new T.WebGLRenderer({
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
const canvas = renderer.domElement;
map.append(canvas);
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
const sun = new T.DirectionalLight(0xfff5de, 2.15);
sun.position.set(35, 65, 18);
sun.castShadow = true;
Object.assign(sun.shadow.camera, {
  left: -85,
  right: 85,
  top: 85,
  bottom: -85,
  far: 250,
});
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.035;
scene.add(sun, new T.HemisphereLight(0xfffaff, 0xbad3fa, 1.77));
const { town, ground, landmarks } = city(scene, data.land, stations);
let dirty = true,
  span,
  angle,
  tilt,
  x,
  z,
  underground = false,
  filter = null,
  selected = null,
  now = live ? Date.now() / 1000 : 8 * 3600 + 12 * 60,
  playing = true,
  speed = 1;
const defaultTilt = () => Math.atan2(620, underground ? 1296 : 535);
const reset = () => {
  span = innerWidth < 700 ? 43 : Math.max(65, (innerWidth / innerHeight) * 54);
  angle = 0;
  tilt = defaultTilt();
  x = 0;
  z = -3;
  view();
};
function view() {
  let h = (span * innerHeight) / innerWidth;
  Object.assign(cam, {
    left: -span / 2,
    right: span / 2,
    top: h / 2,
    bottom: -h / 2,
  });
  // Explicit rotation keeps the bearing stable at a perfectly vertical view.
  cam.rotation.set(tilt - Math.PI / 2, angle, 0, "YXZ");
  cam.position.set(0, 0, 1200).applyQuaternion(cam.quaternion);
  cam.position.x += x;
  cam.position.z += z;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}
function resize() {
  dirty = true;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setSize(innerWidth, innerHeight);
  view();
}
reset();
resize();
window.onresize = resize;
const basic = (c) => new T.MeshBasicMaterial({ color: c });
const tracks = new T.Group();
scene.add(tracks);
const trackWidth = { value: 1 };
let lines = new Map();
for (let [r, , path] of patterns) {
  if (!lines.has(r)) lines.set(r, new Map());
  let segs = lines.get(r);
  for (let i = 1; i < path.length; i++) {
    let [a, b] = path[i - 1],
      [c, d] = path[i];
    if (a === c && b === d) continue;
    segs.set(
      [
        [a, b],
        [c, d],
      ]
        .sort()
        .join(),
      [a, b, c, d],
    );
  }
}
for (let [r, segs] of lines) {
  const pipe = new T.InstancedMesh(
    new T.CylinderGeometry(1, 1, 1, 8),
    basic(color(r)),
    segs.size,
  );
  let i = 0;
  for (let [a, b, c, d] of segs.values()) {
    let axis = new T.Vector3(c - a, 0, d - b),
      l = axis.length();
    pipe.setMatrixAt(
      i++,
      new T.Matrix4().compose(
        new T.Vector3((a + c) / 2, 0, (b + d) / 2),
        new T.Quaternion().setFromUnitVectors(
          new T.Vector3(0, 1, 0),
          axis.normalize(),
        ),
        new T.Vector3(0.163, l + 0.13, 0.163),
      ),
    );
  }
  // Thicken the track cross-section at city scale, preserving segment endpoints.
  pipe.material.onBeforeCompile = (shader) => {
    shader.uniforms.trackWidth = trackWidth;
    shader.vertexShader =
      "uniform float trackWidth;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n transformed.xz *= trackWidth;",
      );
  };
  pipe.userData.route = r;
  pipe.renderOrder = 2;
  pipe.material.depthTest = false;
  pipe.material.depthWrite = false;
  tracks.add(pipe);
}
// Lightweight hit targets stay independent from the GPU draw batches.
const pins = Object.entries(stations).map(([id, [, x, z, rs]]) => ({
  position: new T.Vector3(x, 0, z),
  visible: true,
  userData: { id, rs },
}));
const cars = [];
const matrix = new T.Matrix4(),
  scaleVector = new T.Vector3();
function batch(geometry, color, count, order) {
  const mesh = new T.InstancedMesh(geometry, basic(color), count);
  mesh.renderOrder = order;
  mesh.material.depthTest = false;
  mesh.material.depthWrite = false;
  // Filtering and motion change instance bounds. Trains are culled during projection.
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  return mesh;
}
const pinLayers = [
  batch(new T.SphereGeometry(0.33, 10, 8), "#223043", pins.length, 3),
  batch(new T.SphereGeometry(0.215, 10, 8), "white", pins.length, 4),
];
let lastPinScale = 0;
function updatePins(scale) {
  if (lastPinScale === scale) return;
  lastPinScale = scale;
  matrix.makeScale(scale, scale, scale);
  let count = 0;
  for (const pin of pins) {
    pin.visible = !filter || pin.userData.rs.includes(filter);
    if (!pin.visible) continue;
    matrix.setPosition(pin.position);
    for (const layer of pinLayers) layer.setMatrixAt(count, matrix);
    count++;
  }
  for (const layer of pinLayers) {
    layer.count = count;
    layer.instanceMatrix.needsUpdate = true;
  }
}

// Index once by service minute, retaining overnight runs in the next day's buckets.
// locate() still checks precise start and end seconds within the current bucket.
const byMinute = Array.from({ length: 1440 }, () => []);
for (const run of runs) {
  const from = Math.floor(run[1] / 60),
    to = Math.floor(run.at(-1) / 60);
  for (let i = from; i <= to; i++) byMinute[i % 1440].push(run);
}
const capacity = Math.max(
  live ? 1024 : 0,
  ...byMinute.map((list) => list.length),
);
// A dark chassis separates the white shell from any track color. The roof
// carries the route color and both ends have recessed cab windows.
const carLayers = [
  [0.93, 0.5, 1.59, 0.25, 0, "#102439"],
  [0.78, 0.38, 1.43, 0.32, 0, "#ffffff"],
  [0.74, 0.15, 0.86, 0.51, 0, "#ffffff"],
  [0.46, 0.08, 0.13, 0.52, 0.55, "#233d53"],
  [0.46, 0.08, 0.13, 0.52, -0.55, "#233d53"],
].map(([w, h, l, y, z, c], i) =>
  batch(
    new RoundedBoxGeometry(w, h, l, 2, i < 2 ? 0.18 : 0.08).translate(0, y, z),
    c,
    capacity,
    i === 2 ? 11 : 6 + i,
  ),
);
const routeColors = new Map(
  [...lines.keys()].map((r) => [r, new T.Color(color(r))]),
);
const projectionScratch = new T.Vector3();
const project = (p) => {
  const v = projectionScratch.copy(p).project(cam);
  return [((1 + v.x) * innerWidth) / 2, ((1 - v.y) * innerHeight) / 2];
};

// Keep a badge attached to its trip even as nearby trains enter and leave the view.
const badges = new Map(),
  spareBadges = [];
function newBadge() {
  const tag = document.createElement("button");
  tag.className = "marker";
  tag.append(document.createElement("span"));
  tag.onclick = (e) => {
    if (e.detail && dragging) return;
    boarding = null;
    selected = tag.run;
    dirty = true;
    update();
  };
  map.append(tag);
  return tag;
}
function showBadge(run, a, b, size) {
  let tag = badges.get(run);
  if (!tag) {
    tag = spareBadges.pop() || newBadge();
    badges.set(run, tag);
    const [route, head] = live ? [run.route, run.head] : patterns[run[0]];
    tag.run = run;
    tag.firstChild.textContent = name(route);
    tag.classList.toggle("express", name(route).length > 1);
    tag.style.color = ["N", "Q", "R", "W", "L"].includes(route)
      ? "#142338"
      : "white";
    tag.title = (shuttles[route] || name(route) + " train") + " to " + head;
    tag.setAttribute("aria-label", tag.title);
    tag.hidden = false;
  }
  tag.inView = true;
  tag.classList.toggle("picked", run === selected);
  const u = Math.round(a * 4) / 4,
    v = Math.round(b * 4) / 4;
  if (u !== tag.u || v !== tag.v) {
    tag.style.transform = "translate(" + u + "px," + v + "px)";
    tag.u = u;
    tag.v = v;
  }
  if (tag.size !== size) {
    tag.style.setProperty("--glyph", size + "px");
    tag.size = size;
  }
}
let showRoutes = true;
$("#routes").onchange = (e) => {
  showRoutes = e.target.checked;
  dirty = true;
};
const visit = $("#visit"),
  places = $("#places");
for (const [i, place] of landmarks.entries()) {
  const el = document.createElement("div");
  el.className = "landmark";
  el.hidden = true;
  el.textContent = place.name;
  map.append(el);
  place.el = el;
  visit.add(new Option(place.name, i));
}
places.onchange = () => {
  visit.hidden = !places.checked;
  if (places.checked && underground) mode(false);
  dirty = true;
};
visit.onchange = () => {
  if (!visit.value) return;
  const point = landmarks[Number(visit.value)];
  clearLine();
  mode(false);
  angle = point.y > 5 ? 0.45 : 0;
  const shift = point.y * 0.56;
  x = point.x - Math.sin(angle) * shift;
  z = point.z - Math.cos(angle) * shift;
  span = Math.max(point.span, (point.span * innerWidth) / innerHeight);
  view();
  filters(false);
  visit.value = "";
};
const lineSelect = $("#line");
for (const r of [...lines.keys()].sort())
  lineSelect.add(new Option(routeName(r), r));
lineSelect.onchange = () => {
  filters(false);
  if (lineSelect.value) line(lineSelect.value);
  else clearLine();
};
const stationHalo = document.createElement("div");
stationHalo.className = "stationHalo";
map.append(stationHalo);
function layout() {
  const occupied = [];
  stationHalo.hidden = typeof selected !== "string";
  if (!stationHalo.hidden) {
    const [, a, b] = stations[selected],
      [u, v] = project(new T.Vector3(a, 0, b));
    stationHalo.style.transform = "translate(" + u + "px," + v + "px)";
    occupied.push([u, v, 25, 25]);
  }
  for (const { el, x, y, z, name } of landmarks) {
    if (!places.checked || underground) {
      if (!el.hidden) el.hidden = true;
      continue;
    }
    const [a, b] = project(new T.Vector3(x, y, z));
    const half = name.length * 3.7 + 12;
    if (
      a < half ||
      a > innerWidth - half ||
      b < 102 ||
      b > innerHeight - 64 ||
      occupied.some(
        ([u, v, w]) => Math.abs(u - a) < half + w && Math.abs(v - b + 28) < 36,
      )
    ) {
      if (!el.hidden) el.hidden = true;
      continue;
    }
    el.style.left = a + "px";
    el.style.top = b - 13 + "px";
    if (el.hidden) el.hidden = false;
    occupied.push([a, b - 28, half + 12, 30]);
  }
  // Route glyphs stay upright on the roof at every bearing. In a stack
  // keep just the top train's glyph, never move it onto a different track.
  if (showRoutes) {
    for (let i = cars.length - 1; i >= 0; i--) {
      const car = cars[i];
      if (!car.visible) continue;
      const { u, v, size } = car,
        { run } = car.userData;
      if (size < 9 || u < 0 || v < 0 || u > innerWidth || v > innerHeight)
        continue;
      if (
        occupied.some(
          ([a, b, w, h]) => Math.abs(u - a) < w && Math.abs(v - b) < h,
        )
      )
        continue;
      occupied.push([u, v, size + 2, size + 2]);
      showBadge(run, u, v, size);
    }
  }
  for (const [run, tag] of badges) {
    if (tag.inView) {
      tag.inView = false;
      continue;
    }
    tag.hidden = true;
    badges.delete(run);
    spareBadges.push(tag);
  }
}
const detail = $("#detail"),
  input = $(".search input"),
  results = $("#results");
let lastDetails = "",
  lastSelection,
  lastRows;
function show(html) {
  if (
    !panel.hidden &&
    lastDetails === html &&
    selected === lastSelection &&
    results.hidden
  )
    return;
  const changed =
    panel.hidden || selected !== lastSelection || selected === null;
  lastSelection = selected;
  lastDetails = html;

  panel.hidden = false;
  results.hidden = true;
  input.blur();
  lastRows = null;
  const focus = document.activeElement;
  const key = focus?.dataset.platform ? "platform" : "route";
  const value = detail.contains(focus) && focus.dataset[key];
  detail.innerHTML = html;
  if (changed) panel.scrollTop = 0;
  else if (value)
    detail
      .querySelector("[data-" + key + '="' + value + '"]')
      ?.focus({ preventScroll: true });
}
function apply(r = null) {
  dirty = true;
  filter = r;
  lineSelect.value = r || "";
  $("#filters").dataset.line = r ? name(r) : "";
  $("#filters").style.setProperty(
    "--route-color",
    r ? color(r) : "transparent",
  );
  selected = null;
  lastPinScale = 0;
  for (const m of tracks.children) m.visible = !r || m.userData.route === r;
}
function fitNetwork(route) {
  const points = Object.values(stations).filter(
    (v) => !route || v[3].includes(route),
  );
  const bounds = (i) => {
    const a = points.map((v) => v[i]);
    return [Math.min(...a), Math.max(...a)];
  };
  const [west, east] = bounds(1),
    [north, south] = bounds(2);
  angle = 0;
  tilt = defaultTilt();
  x = (west + east) / 2;
  z = (north + south) / 2;
  const scale = Math.cos(tilt);
  const mobile = innerWidth < 700;
  const top = route && mobile ? innerHeight * 0.41 : 85,
    bottom = 90;
  const left = route && !mobile ? 338 : 18,
    right = 18;
  span = Math.max(
    32,
    1.1 *
      innerWidth *
      Math.max(
        (east - west) / Math.max(160, innerWidth - left - right),
        (scale * (south - north)) / Math.max(185, innerHeight - top - bottom),
      ),
  );
  x -= ((left - right) * span) / innerWidth / 2;
  z -= ((top - bottom) * span) / innerWidth / 2 / scale;
  view();
}
$("#network").onclick = () => {
  filters(false);
  clearLine();
  fitNetwork();
};
function stationRow(id, routes = stations[id][3]) {
  const [title] = stations[id];
  return `<button class="row stationRow" data-id="${id}"><span>${title}</span><span class="connections">${routes.map(badge).join("")}</span></button>`;
}
function line(r) {
  fitNetwork(r);
  apply(r);
  const { head, ids, extra } = lineDetails.get(r);
  show(`<small>${live ? "TYPICAL" : day.toUpperCase()} SERVICE</small><h2>${badge(r)} ${shuttles[r] || "Line"}</h2>
 <p>Typical trip to ${head}</p>
 ${ids.map((id) => stationRow(id)).join("")}
 ${extra.length ? "<p>Other stops on this line</p>" + extra.map((id) => stationRow(id)).join("") : ""}`);
}
function station(id, focus) {
  const [, a, b, rs] = stations[id];
  apply(rs.includes(filter) ? filter : null);
  if (focus) {
    x = a;
    z = b;
    span = 35;
    view();
  }
  selected = id;
  expanded = false;
  boarding = null;
  picking = false;
  if (live && focus && innerWidth < 700) {
    const [dx, dz] = offset(
      0,
      -innerHeight * 0.21,
      { angle, tilt, span },
      innerWidth,
    );
    x += dx;
    z += dz;
    view();
  }
  update();
}
function update() {
  if (typeof selected === "string") {
    let [n, , , rs] = stations[selected];
    let upcoming = (
      (live
        ? snapshot.departures.get(stations[selected])
        : schedules[selected]) || []
    )
      .filter((v) => !filter || v.route === filter)
      .filter((v) => !live || (v.time >= now && now - v.observed <= 180))
      .map((v) => ({
        ...v,
        wait: live ? v.time - now : (v.time - now + 86400) % 86400,
      }))
      .sort((a, b) => a.wait - b.wait);
    const heading = live
      ? playing
        ? "Upcoming trains"
        : "Paused snapshot"
      : "Scheduled departures";
    const services = timesSquare.includes(selected)
      ? timesSquare
          .filter((id) => stations[id])
          .map((id) => {
            const routes = [...stations[id][3]].sort();
            return `<button class="platform" data-platform="${id}" aria-pressed="${selected === id}" aria-label="${routes.map(name).join("/")} arrivals">${routes.map(badge).join("")}</button>`;
          })
          .join("")
      : rs
          .map(
            (r) =>
              `<button class="stationRoute" aria-label="${routeName(r)}" data-route="${r}">${badge(r)}</button>`,
          )
          .join("");
    const directions = departureGroups(upcoming, live ? Infinity : 3);
    const hasMore = directions.some((d) => d.trains.length > 3);
    const groups = directions
      .map(({ label, trains }) => {
        const arrow = label.startsWith("Uptown")
          ? "↑ "
          : label === "Downtown"
            ? "↓ "
            : "";
        const rows = (expanded ? trains : trains.slice(0, 3))
          .map((v) => {
            const content = `${badge(v.route)}<span>${v.head}</span><b>${v.wait < 60 ? "Due" : Math.ceil(v.wait / 60) + " min"}</b>`;
            return live
              ? `<li><button class="arrivalTrain" data-key="${v.key}" data-stop="${v.stationId}" data-time="${v.time}">${content}</button></li>`
              : `<li>${content}</li>`;
          })
          .join("");
        return `<div class="directionGroup"><h3>${arrow}${label}</h3><ul>${rows}</ul></div>`;
      })
      .join("");
    show(`<div class="departures"><small>${heading}${filter ? " · " + routeName(filter) : ""}</small><h2>${n}</h2>
      <div class="stationServices" role="group" aria-label="Station lines">${services}</div>
      ${live ? '<button id="directStart">Find trains to a stop <span aria-hidden="true">→</span></button>' : ""}
      <div class="arrivalRows"></div>
      ${hasMore ? `<button id="moreTrains" aria-expanded="${expanded}">${expanded ? "Show fewer trains" : "Show all departures"}</button>` : ""}</div>`);
    // A countdown tick must not detach a platform button during a tap.
    if (lastRows !== groups) {
      detail.querySelector(".arrivalRows").innerHTML =
        groups || "<p>No upcoming trains to show.</p>";
      lastRows = groups;
    }
  } else if (selected && live) {
    const t = !selected.lost && position(selected, now);
    const back = boarding
      ? `<button class="returnStation" data-id="${boarding.id}">← ${stations[boarding.id][0]} departures</button>`
      : "";
    if (!t) {
      show(
        "<h2>Train update unavailable</h2>We can’t confirm this run right now." +
          back,
      );
      return;
    }
    const direction = directionLabel(selected.reported, selected.direction);
    const next = selected.upcoming[0];
    const board =
      boarding && selected.upcoming.find((s) => s.id === boarding.id);
    const time =
      board?.time ||
      (boarding && selected.reported === boarding.id ? boarding.time : null);
    const wait =
      t.eta === null
        ? "No ETA"
        : t.eta > 60
          ? Math.ceil(t.eta / 60) + " min"
          : "Due";
    const where = t.atStop
      ? "At " + stations[t.atStop][0]
      : selected.mapped
        ? "Estimated position"
        : "Position unavailable";
    show(`<div class="trainPreview">
      <small>${playing ? "MTA update" : "Paused"} · ${newYork.format(selected.observed * 1000)} ET</small>
      <h2>${badge(t.route)} To ${t.head}</h2>
      ${boarding ? `<p class="boarding">${stations[boarding.id][0]} · <b>${time ? newYork.format(time * 1000) + " ET" : "No ETA"}</b></p>` : ""}
      <p>${direction === "Other trains" ? "" : direction + " · "}${where}</p>
      ${next ? `<p>Next · <b>${stations[next.id][0]}</b> · ${wait}</p>` : ""}
      ${t.terminal ? "At terminal" : '<button id="myTrain">This is my train</button>'}
      ${back || `<button class="returnStation" data-route="${t.route}">View line →</button>`}
    </div>`);
  } else if (selected) {
    const t = locate(selected, now);
    show(
      t
        ? "<small>ESTIMATED POSITION</small><h2>" +
            badge(t.route) +
            " To " +
            t.head +
            "</h2>" +
            (t.terminal
              ? "At terminal"
              : t.atStop
                ? "At " + stations[t.atStop][0] + " · Next stop"
                : "Next stop") +
            '<button class="row" data-id="' +
            t.next +
            '">' +
            stations[t.next][0] +
            (t.terminal
              ? ""
              : t.eta > 0
                ? " · " + Math.ceil(t.eta / 60) + " min"
                : " · Due") +
            '</button><button class="row" data-route="' +
            t.route +
            '">View line →</button>'
        : "Trip complete",
    );
  }
}
function search() {
  filters(false);
  const q = normalize(input.value);
  results.hidden = false;
  results.scrollTop = 0;
  const matches = [...lines.keys()]
    .sort()
    .filter(
      (r) =>
        !q ||
        normalize(name(r)) === q ||
        normalize(routeName(r)).startsWith(q) ||
        (q.length > 1 && shuttles[r] && normalize(shuttles[r]).includes(q)),
    );
  const services = matches
    .map(
      (r) =>
        `<button class="service" aria-label="${routeName(r)}" data-route="${r}">${badge(r)}${shuttles[r] || ""}</button>`,
    )
    .join("");
  const placesFound = landmarks
    .map((p, i) =>
      q.length > 1 && normalize(p.name).includes(q)
        ? `<button class="row" data-place="${i}">${p.name} <small>Landmark</small></button>`
        : "",
    )
    .join("");
  const stops = findStations(q)
    .map(({ id, routes }) =>
      stationRow(
        timesSquare.includes(id) && filter
          ? timesSquare.find((key) => stations[key]?.[3].includes(filter)) || id
          : id,
        routes,
      ),
    )
    .join("");
  results.innerHTML = picking
    ? '<p class="pickerHint">Choose your station, then tap a departure.</p>' +
      (stops || "No stations found")
    : services + stops + placesFound || "No matches";
}
$("#tripActions").hidden = !live;
$("#directions").onclick = () => {
  const direct = { from: null, to: null, line: null };
  history.pushState({ direct }, "", location.href);
  openWatch(null, direct);
};
$("#watchStart").onclick = () => {
  picking = true;
  input.value = "";
  input.focus();
};
input.onfocus = input.oninput = search;
input.onclick = () => {
  if (results.hidden) search();
};
document.onclick = (e) => {
  let b = e.target.closest("button");
  if (!e.target.closest(".search,#watchStart")) {
    results.hidden = true;
    picking = false;
  }
  if (b?.id === "directStart" && typeof selected === "string") {
    const direct = { from: selected, to: null, line: filter };
    history.replaceState(
      { station: selected, line: filter },
      "",
      location.href,
    );
    history.pushState({ direct }, "", location.href);
    openWatch(null, direct);
    return;
  }
  if (b?.id === "moreTrains") {
    expanded = !expanded;
    update();
    panel.scrollTop = 0;
    return;
  }
  if (b?.dataset.key) {
    const run = snapshot.byKey.get(b.dataset.key);
    if (!run || !position(run, now)) {
      update();
      return;
    }
    boarding = { id: b.dataset.stop, time: Number(b.dataset.time) };
    selected = run;
    dirty = true;
    update();
    return;
  }
  if (b?.id === "myTrain" && selected?.key) {
    startWatch(selected);
    return;
  }
  if (b?.dataset.place !== undefined) {
    input.blur();
    results.hidden = true;
    places.checked = true;
    places.onchange();
    visit.value = b.dataset.place;
    visit.onchange();
  }
  if (b?.dataset.platform) {
    if (filter) apply();
    station(b.dataset.platform);
  }
  if (b?.dataset.id) station(b.dataset.id, true);
  if (b?.dataset.route) line(b.dataset.route);
};
function clearLine() {
  suspendedCard = false;
  panel.hidden = true;
  apply();
}
$("#close").onclick = () => {
  panel.hidden = true;
  selected = null;
  dirty = true;
};

window.onkeydown = (e) => {
  if (watching) {
    if (e.key === "Escape" && !e.target.matches("textarea,select,input"))
      closeWatch();
    return;
  }
  if (e.key === "Escape") {
    if (!options.hidden) {
      filters(false);
      $("#filters").focus();
      return;
    }
    if (!results.hidden) {
      input.blur();
      picking = false;
      results.hidden = true;
      return;
    }
    if (!panel.hidden) $("#close").click();
    else clearLine();
  }
  if (e.key === "/" && e.target !== input) {
    e.preventDefault();
    input.focus();
  }
  if (
    e.key === "Enter" &&
    e.target === input &&
    !e.isComposing &&
    !results.hidden
  )
    results.querySelector("button")?.click();
};
$("#info").onclick = () => {
  filters(false);
  selected = null;
  dirty = true;
  show(
    "<h2>MiniMTA</h2>Explore the NYC Subway. Open Filters and tap the map icon to see the whole network.<p>Drag to pan, scroll or pinch to zoom. Twist two fingers to rotate. Slide both up for a skyline view or down for a flat map. On desktop, right-drag or focus the map and use the arrow keys. Tap a train or choose a live station departure. Tap Directions to search places, NYC addresses or subway stops and compare direct rides. Address lookup sends the entered query to NYC Planning. Tap a match to watch it with your destination set as the meetup, or select This is my train from a train card. Use my location is optional in Directions. Coordinates are used on this device only. Food and drink listings come from NYC Open Data and may be outdated. Zoom in to separate overlapping trains. Use Filters to hide train labels or visit landmarks.</p><p>Live mode checks seven MTA feeds every 30 seconds while the map is open. Trains are positioned using recent stop reports and arrival predictions, not GPS. Partial means some feeds are unavailable. Stale reports disappear. Choose a schedule replay in Filters if live data is unavailable. All times are New York time.</p><small>NYCT GTFS · Nov 2026 – May 2027<br>NYC borough boundaries · Model scenery</small>",
  );
};
function mode(u) {
  underground = u;
  tilt = defaultTilt();
  town.visible = !u;
  renderer.shadowMap.needsUpdate = true;
  ground.children.forEach((m) =>
    m.material.color.set(u ? "#243954" : "#ffefd0"),
  );
  renderer.setClearColor(u ? "#10233a" : "#77cede");
  $("#under").checked = u;
  if (u) {
    places.checked = false;
    visit.hidden = true;
  }
  view();
}
mode(false);
$("#under").onchange = (e) => mode(e.target.checked);
$("#play").onclick = () => {
  dirty = true;
  playing = !playing;
  if (live) {
    clearTimeout(refreshTimer);
    if (playing) {
      now = Date.now() / 1000;
      syncSnapshot();
      poll();
    }
    setLiveStatus();
    tick = -1;
  }
  $("#play").innerHTML =
    '<i data-lucide="' + (playing ? "pause" : "play") + '"></i>';
  icons();
};
$("#speed").onclick = () => {
  speed = { 1: 5, 5: 15, 15: 60, 60: 1 }[speed];
  $("#speed").textContent = speed + "×";
  $("#replay").textContent =
    day + " replay" + (speed > 1 ? " · " + speed + "×" : "");
};
function zoom(f) {
  span = limitSpan(span * f);
  view();
}
$("#plus").onclick = () => zoom(0.72);
$("#minus").onclick = () => zoom(1.39);
$("#reset").onclick = () => {
  filters(false);
  reset();
  clearLine();
};
map.onwheel = (e) => {
  e.preventDefault();
  zoom(Math.exp(e.deltaY * 0.001));
};
map.oncontextmenu = (e) => e.preventDefault();
map.onkeydown = (e) => {
  if (
    e.target !== map ||
    !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)
  )
    return;
  e.preventDefault();
  if (e.key === "ArrowLeft") angle -= Math.PI / 12;
  if (e.key === "ArrowRight") angle += Math.PI / 12;
  if (e.key === "ArrowUp") tilt = limitTilt(tilt + Math.PI / 24);
  if (e.key === "ArrowDown") tilt = limitTilt(tilt - Math.PI / 24);
  view();
};
const pointers = new Map();
let dragging = false,
  gesture = null,
  gesturePending = false,
  waitForRelease = false;
function sampleGesture() {
  if (!gesturePending || !gesture || pointers.size !== 2) return;
  gesturePending = false;
  const result = gesture([...pointers.values()]);
  if (!result) return;
  if (
    (angle !== 0 && result.angle === 0) ||
    (tilt !== 0 && result.tilt === 0)
  ) {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      navigator.vibrate?.(8);
  }
  ({ x, z, angle, tilt, span } = result);
  view();
}
function clearPointers() {
  pointers.clear();
  gesture = null;
  gesturePending = false;
  waitForRelease = false;
}
window.addEventListener("blur", clearPointers);
window.addEventListener("resize", clearPointers);
map.onpointerdown = (e) => {
  e.target.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
  dragging = pointers.size > 1;
  if (pointers.size === 2) {
    waitForRelease = false;
    gesture = startGesture(
      [...pointers.values()],
      { x, z, angle, tilt, span },
      innerWidth,
      innerHeight,
    );
  } else if (pointers.size > 2) waitForRelease = true;
  input.blur();
  results.hidden = true;
};
map.onpointermove = (e) => {
  const p = pointers.get(e.pointerId);
  if (!p || waitForRelease) return;
  if (pointers.size === 2) {
    pointers.set(e.pointerId, e);
    // Sample both fingers in the same frame, even when events arrive separately.
    gesturePending = true;
    return;
  }
  const dx = e.clientX - p.clientX,
    dy = e.clientY - p.clientY;
  if (!dragging && Math.hypot(dx, dy) < (e.pointerType === "touch" ? 9 : 4))
    return;
  dragging = true;
  pointers.set(e.pointerId, e);
  if (e.buttons === 2) {
    angle -= dx * 0.008;
    tilt = limitTilt(tilt - dy * 0.005);
  } else {
    const [mx, mz] = offset(dx, dy, { angle, tilt, span }, innerWidth);
    x -= mx;
    z -= mz;
  }
  view();
};
function release(e) {
  if (!pointers.has(e.pointerId)) return false;
  sampleGesture();
  pointers.delete(e.pointerId);
  gesture = null;
  gesturePending = false;
  waitForRelease = pointers.size > 0;
  return true;
}
map.onpointercancel = map.onlostpointercapture = release;
map.onpointerup = (e) => {
  if (!release(e)) return;
  if (dragging || e.target.closest(".marker")) return;
  let best = 18,
    hit;
  for (let m of [...cars, ...pins])
    if (m.visible) {
      let [a, b] = m.userData.run ? [m.u, m.v] : project(m.position),
        d = Math.hypot(e.clientX - a, e.clientY - b);
      if (d < best) {
        best = d;
        hit = m;
      }
    }
  if (hit?.userData.id) station(hit.userData.id);
  else if (hit) {
    dirty = true;
    boarding = null;
    selected = hit.userData.run;
    update();
  } else $("#close").click();
};
let lastHighlight, previousWatchCamera;
function highlightStation() {
  const stationId = typeof selected === "string" ? selected : null;
  if (lastHighlight === stationId) return;
  lastHighlight = stationId;
  const routes = stations[stationId]?.[3];
  for (const pipe of tracks.children) {
    const route = pipe.userData.route;
    const muted = routes && !routes.includes(route);
    pipe.material.color.copy(routeColors.get(route));
    if (muted) pipe.material.color.lerp(new T.Color("#bbcad3"), 0.85);
    pipe.renderOrder = muted ? 1 : 2;
  }
}
function framePoints(points, sheet = 0.51) {
  const xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]);
  const west = Math.min(...xs),
    east = Math.max(...xs),
    north = Math.min(...zs),
    south = Math.max(...zs);
  angle = 0;
  tilt = defaultTilt();
  const desktop = innerWidth >= 760,
    left = desktop ? 390 : 0,
    top = 78,
    bottom = desktop ? 0 : innerHeight * sheet;
  const scale = Math.cos(tilt);
  span = Math.max(
    14,
    innerWidth *
      Math.max(
        (east - west) / Math.max(100, innerWidth - left - 120),
        (scale * (south - north)) /
          Math.max(70, innerHeight - top - bottom - 90),
      ),
  );
  x = (west + east) / 2 - (left * span) / innerWidth / 2;
  z = (north + south) / 2 + ((bottom - top) * span) / innerWidth / scale / 2;
  view();
}
function startWatch({ id, date, route }, meet = "") {
  const target = { id, date, route, meet };
  history.pushState({ fromMap: true }, "", watchURL(location.href, target));
  openWatch(target);
}
function closeWatch() {
  if (history.state?.fromMap || history.state?.direct) history.back();
  else {
    history.replaceState(null, "", location.pathname);
    openWatch(null);
  }
}
function openWatch(target, direct = null) {
  const focused = !!(target || direct);
  watching?.destroy();
  watching = null;
  filters(false);
  clearPointers();
  clearLine();
  results.hidden = true;
  document.body.classList.toggle("watching", focused);
  map.inert = focused;
  for (const layer of [...carLayers, ...pinLayers]) layer.visible = !focused;
  if (!focused) {
    reset();
    return;
  }
  if (!playing) $("#play").click();
  trackWidth.value = 1;
  const shared = {
    map,
    stations,
    project,
    color,
    name,
    badge,
    framePoints,
    onClose: closeWatch,
  };
  if (direct) {
    findDirect ??= directIndex(data, stations);
    watching = directView(direct, {
      ...shared,
      find: findDirect,
      newYork,
      findStations,
      onWatch: startWatch,
    });
  } else {
    if (
      !target.invalid &&
      (!lines.has(target.route) ||
        (target.meet && !Object.hasOwn(stations, target.meet)))
    )
      target = { invalid: true };
    watching = watchView(target, shared);
  }
  tick = -1;
}
window.onpopstate = (e) => {
  openWatch(parseWatch(location.href), e.state?.direct);
  if (e.state?.station) {
    apply(e.state.line);
    station(e.state.station, true);
    history.replaceState(null, "", location.href);
  }
};
let last = performance.now(),
  tick = -1,
  previousView = "";
function frame(ms) {
  sampleGesture();
  const cameraState = [
    x,
    z,
    angle,
    tilt,
    span,
    innerWidth,
    innerHeight,
    filter,
    underground,
  ].join();
  if (
    cameraState === previousView &&
    (!playing || ms - last < 32 || (live && now === Date.now() / 1000)) &&
    !dirty
  ) {
    if (!playing) last = ms;
    requestAnimationFrame(frame);
    return;
  }
  dirty = false;
  previousView = cameraState;
  if (playing)
    now = live
      ? Date.now() / 1000
      : (now + ((ms - last) * speed) / 1000) % 86400;
  if (live && playing && now - snapshot.updated > feedAge) syncSnapshot();
  last = ms;
  const nextTick = tick !== Math.floor(now);
  if (nextTick) {
    tick = Math.floor(now);
    let hr = Math.floor(now / 3600);
    $("#time").textContent = live
      ? newYork.format(now * 1000)
      : (hr % 12 || 12) +
        ":" +
        String(Math.floor(now / 60) % 60).padStart(2, "0") +
        (hr < 12 ? " AM" : " PM");
    if (
      options.hidden &&
      selected &&
      results.hidden &&
      document.activeElement !== input
    )
      update();
  }
  highlightStation();
  if (watching) {
    if (nextTick || cameraState !== previousWatchCamera) {
      watching.update(snapshot, now, attempted);
      previousWatchCamera = cameraState;
      renderer.render(scene, cam);
    }
    requestAnimationFrame(frame);
    return;
  }
  const scale = Math.min(6, Math.max(1, (span / innerWidth) * 4));
  trackWidth.value = scale;
  updatePins(scale);
  const pixels = innerWidth / span;
  // Use screen space so the same density works across phone widths.
  const compact = pixels < 11;
  map.classList.toggle("compact", compact);
  const unit = compact
    ? Math.min(14, pixels * 1.95)
    : Math.max(16, Math.min(38, pixels));
  // Reserve station dots first. Suppressed cars are excluded from both
  // instancing and picking, so an invisible train cannot steal a tap.
  const reserved = [];
  if (compact)
    for (const pin of pins) {
      if (!pin.visible) continue;
      const [u, v] = project(pin.position);
      if (u >= -20 && u <= innerWidth + 20 && v >= -20 && v <= innerHeight + 20)
        reserved.push([u, v, Math.min(15, unit + 3)]);
    }
  const glyph = Math.round(Math.min(24, unit * 0.72));
  const depth = Math.cos(tilt),
    rise = Math.sin(tilt);
  const height = Math.min(unit, Math.max(6, unit * 0.55));
  const roofOffset = rise * height * 0.51;

  let n = 0;
  for (const run of live ? snapshot.runs : byMinute[Math.floor(now / 60)]) {
    if (n >= capacity) break;
    if (filter && (live ? run.route : patterns[run[0]][0]) !== filter) continue;
    const t = live ? position(run, now) : locate(run, now);
    if (!t) continue;
    const [px, py] = project(projectionScratch.set(t.x, 0, t.z));
    if (
      px < -100 ||
      py < -100 ||
      px > innerWidth + 100 ||
      py > innerHeight + 100
    )
      continue;
    if (compact) {
      const v = py - roofOffset;
      if (
        run !== selected &&
        reserved.some(
          ([a, b, gap]) => Math.abs(px - a) < gap && Math.abs(v - b) < gap,
        )
      )
        continue;
      reserved.push([px, v, Math.max(10, unit * 2)]);
    }
    const car = (cars[n] ??= { position: new T.Vector3(), userData: {} });
    car.visible = true;
    car.u = px;
    car.v = py - roofOffset;
    car.size = glyph;
    car.position.set(t.x, 0, t.z);
    car.userData.run = run;
    const heading = t.angle - angle;
    const along = Math.hypot(Math.sin(heading), depth * Math.cos(heading));
    const across = Math.hypot(Math.cos(heading), depth * Math.sin(heading));
    scaleVector.set(
      unit / (pixels * Math.max(0.64, across)),
      height / pixels,
      unit / (pixels * Math.max(0.64, along)),
    );
    matrix.makeRotationY(t.angle).scale(scaleVector).setPosition(car.position);
    for (const layer of carLayers) layer.setMatrixAt(n, matrix);
    carLayers[2].setColorAt(n, routeColors.get(t.route));
    n++;
  }
  for (const layer of carLayers) {
    layer.count = n;
    layer.instanceMatrix.needsUpdate = true;
  }
  if (n) carLayers[2].instanceColor.needsUpdate = true;
  for (; n < cars.length; n++) cars[n].visible = false;
  layout();
  renderer.render(scene, cam);
  requestAnimationFrame(frame);
}
if (initialWatch || history.state?.direct)
  openWatch(initialWatch, history.state?.direct);
requestAnimationFrame(frame);

if (live) {
  document.addEventListener("visibilitychange", () => {
    clearTimeout(refreshTimer);
    if (!document.hidden && playing) poll();
  });
  poll();
}

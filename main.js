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
  RotateCcw,
  RotateCw,
  Map as MapIcon,
  Scan,
} from "lucide";
import "@fontsource-variable/manrope";
import "./style.css";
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
      RotateCcw,
      RotateCw,
      Map: MapIcon,

      Scan,
    },
  });
icons();
const $ = (s) => document.querySelector(s),
  map = $("#map");
const options = $("#options");
function filters(open) {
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
daySelect.value = url.searchParams.get("day") || "Weekday";
if (!daySelect.value) daySelect.value = "Weekday";
const day = daySelect.value;
$("#replay").textContent = day + " replay";
daySelect.onchange = () => {
  url.searchParams.set("day", daySelect.value);
  location.assign(url);
};
async function loadNetwork() {
  const response = await fetch("./" + day + ".json.gz");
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

const { stations, patterns, runs } = data,
  { locate, schedules } = engine(data);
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
  x,
  z,
  underground = false,
  filter = null,
  selected = null,
  now = 8 * 3600 + 12 * 60,
  playing = true,
  speed = 1;
const reset = () => {
  span = innerWidth < 700 ? 43 : Math.max(65, (innerWidth / innerHeight) * 54);
  angle = 0;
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
  cam.position.set(
    x + 620 * Math.sin(angle),
    underground ? 1296 : 535,
    z + 620 * Math.cos(angle),
  );
  cam.lookAt(x, 0, z);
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
const pins = [];
for (let [id, [n, a, b, rs]] of Object.entries(stations)) {
  for (let k = 0; k < 2; k++) {
    let pin = new T.Mesh(
      new T.SphereGeometry(k ? 0.215 : 0.33, 10, 8),
      basic(k ? "white" : "#223043"),
    );
    pin.material.depthTest = false;
    pin.renderOrder = 3 + k;
    pin.position.set(a, 0, b);
    pin.userData = { rs, id };
    tracks.add(pin);
    if (k) pins.push(pin);
  }
}
const cars = [];
function train() {
  let group = new T.Group();
  for (let [i, [w, h, l, y, c]] of [
    [0.59, 0.45, 1.88, 0.23, "#132740"],
    [0.51, 0.33, 1.79, 0.34, "white"],
    [0.43, 0.12, 1.26, 0.53, "white"],
  ].entries()) {
    let m = new T.Mesh(new RoundedBoxGeometry(w, h, l, 2, 0.11), basic(c));
    m.position.y = y;
    m.renderOrder = 6 + i;
    m.material.depthTest = false;
    group.add(m);
  }
  tracks.add(group);
  const tag = document.createElement("button");
  tag.className = "marker";
  tag.append(document.createElement("span"));
  group.userData.tag = tag;
  tag.onclick = (e) => {
    if (e.detail && dragging) return;
    selected = group.userData.run;
    dirty = true;
    update();
  };
  map.append(tag);
  cars.push(group);
  return group;
}
const project = (p) => {
  let v = p.clone().project(cam);
  return [((1 + v.x) * innerWidth) / 2, ((1 - v.y) * innerHeight) / 2];
};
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
  $("#close").click();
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
  else $("#close").click();
};
const offsets = [
  [0, -24],
  [0, 24],
  [-22, -14],
  [22, -14],
  [-22, 14],
  [22, 14],
];
const preferred = new WeakMap();
function layout() {
  const occupied = [];
  for (const { el, x, y, z, name } of landmarks) {
    el.hidden = true;
    if (!places.checked || underground) continue;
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
    )
      continue;
    el.style.left = a + "px";
    el.style.top = b - 13 + "px";
    el.hidden = false;
    occupied.push([a, b - 28, half + 12, 30]);
  }
  // Leave the spires clear of route badges, even with captions off.
  if (!underground)
    for (const { x, y, z } of landmarks) {
      if (y < 5) continue;
      const [a, top] = project(new T.Vector3(x, y, z));
      const [, base] = project(new T.Vector3(x, 0, z));
      occupied.push([
        a,
        (top + base) / 2,
        11 + (innerWidth / span) * 0.92,
        (base - top) / 2 + 10,
      ]);
    }
  const spacing = filter
    ? 26
    : Math.min(45, Math.max(29, (span / innerWidth) * 385));
  const visible = [];
  for (const m of cars) {
    const { run, tag } = m.userData;
    tag.hidden = true;
    if (!showRoutes || !m.visible) continue;
    const [u, v] = project(m.position);
    if (span / innerWidth > 0.34 && !filter && run !== selected) continue;
    if (u < 0 || v < 0 || u > innerWidth || v > innerHeight) continue;
    visible.push({ u, v, run, tag });
  }
  // Keep badges near their own train, giving the selected trip priority.
  visible.sort(
    (a, b) => Number(b.run === selected) - Number(a.run === selected),
  );
  for (const { u, v, run, tag } of visible) {
    const fits = ([dx, dy]) => {
      const a = u + dx,
        b = v + dy;
      return (
        a > 12 &&
        b > 12 &&
        a < innerWidth - 12 &&
        b < innerHeight - 12 &&
        !occupied.some(
          ([x, y, w, h]) => Math.abs(x - a) < w && Math.abs(y - b) < h,
        ) &&
        !visible.some((t) => (t.u - a) ** 2 + (t.v - b) ** 2 < 15 ** 2)
      );
    };
    const previous = preferred.get(run);
    const offset = previous && fits(previous) ? previous : offsets.find(fits);
    if (!offset && run !== selected) continue;
    const [dx, dy] = offset || offsets[0];
    if (offset) preferred.set(run, offset);
    const a = u + dx,
      b = v + dy;
    occupied.push([a, b, spacing, spacing]);
    tag.hidden = false;
    tag.classList.toggle("picked", run === selected);
    tag.style.transform = "translate(" + a + "px," + b + "px)";
    tag.style.setProperty("--angle", Math.atan2(-dy, -dx) + "rad");
  }
}
const panel = $("article"),
  detail = $("#detail"),
  input = $(".search input"),
  results = $("#results");
function show(html) {
  panel.hidden = false;
  results.hidden = true;
  input.blur();
  detail.innerHTML = html;
}
function apply(r = null) {
  dirty = true;
  filter = r;
  lineSelect.value = r || "";
  selected = null;
  for (let m of tracks.children) {
    let { route, rs } = m.userData;
    m.visible = !r || route === r || rs?.includes(r);
  }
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
  x = (west + east) / 2;
  z = (north + south) / 2;
  const scale = underground ? 0.902 : 0.654;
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
  $("#close").click();
  fitNetwork();
};
function line(r) {
  fitNetwork(r);
  apply(r);
  show(
    "<small>" +
      day.toUpperCase() +
      " SERVICE</small><h2>" +
      badge(r) +
      " " +
      (shuttles[r] || "Line") +
      "</h2>" +
      Object.entries(stations)
        .filter(([, v]) => v[3].includes(r))
        .sort((a, b) => a[1][2] - b[1][2])
        .map(
          ([id, [n]]) =>
            '<button class="row" data-id="' + id + '">' + n + "</button>",
        )
        .join(""),
  );
}
function station(id, focus) {
  apply();
  let [n, a, b, rs] = stations[id];
  if (focus) {
    x = a;
    z = b;
    span = 35;
    view();
  }
  selected = id;
  update();
}
function update() {
  if (typeof selected === "string") {
    let [n, , , rs] = stations[selected];
    let upcoming = (schedules[selected] || [])
      .map((v) => ({ ...v, wait: (v.time - now + 86400) % 86400 }))
      .sort((a, b) => a.wait - b.wait);
    show(
      "<small>STATION</small><h2>" +
        n +
        "</h2>" +
        rs
          .map(
            (r) =>
              '<button style="display:inline;padding:0;min-width:0" data-route="' +
              r +
              '">' +
              badge(r) +
              "</button>",
          )
          .join("") +
        "<p>Scheduled departures</p>" +
        upcoming
          .slice(0, 5)
          .map(
            (v) =>
              "<p>" +
              badge(v.route) +
              " " +
              v.head +
              " · " +
              Math.ceil(v.wait / 60) +
              " min</p>",
          )
          .join(""),
    );
  } else if (selected) {
    let t = locate(selected, now);
    show(
      t
        ? "<small>ESTIMATED POSITION</small><h2>" +
            badge(t.route) +
            " To " +
            t.head +
            '</h2>Next stop<button class="row" data-id="' +
            t.next +
            '">' +
            stations[t.next][0] +
            " · " +
            Math.ceil(t.eta / 60) +
            ' min</button><button class="row" data-route="' +
            t.route +
            '">View line →</button>'
        : "Trip complete",
    );
  }
}
function search() {
  let q = input.value.trim().toLowerCase();
  results.hidden = false;
  results.innerHTML =
    [...lines.keys()]
      .sort()
      .filter(
        (r) =>
          !q ||
          name(r).toLowerCase().startsWith(q) ||
          routeName(r).toLowerCase().includes(q),
      )
      .map(
        (r) =>
          '<button style="display:inline;padding:0;min-width:0" data-route="' +
          r +
          '">' +
          badge(r) +
          (shuttles[r] || "") +
          "</button>",
      )
      .join("") +
      Object.entries(stations)
        .filter(([, v]) => v[0].toLowerCase().includes(q))
        .map(
          ([id, [n, , , rs]]) =>
            '<button class="row" data-id="' +
            id +
            '">' +
            badge(rs[0]) +
            n +
            "</button>",
        )
        .join("") || "No matches";
}
input.onfocus = input.oninput = search;
input.onclick = () => {
  if (results.hidden) search();
};
document.onclick = (e) => {
  let b = e.target.closest("button");
  if (!e.target.closest(".search")) results.hidden = true;
  if (b?.dataset.id) station(b.dataset.id, true);
  if (b?.dataset.route) line(b.dataset.route);
};
$("#close").onclick = () => {
  panel.hidden = true;
  apply();
};
window.onkeydown = (e) => {
  if (e.key === "Escape") {
    filters(false);
    input.blur();
    results.hidden = true;
    $("#close").click();
  }
  if (e.key === "/") {
    e.preventDefault();
    input.focus();
  }
  if (e.key === "Enter" && !results.hidden)
    results.querySelector("button")?.click();
};
$("#info").onclick = () => {
  filters(false);
  apply();
  show(
    "<h2>MiniMTA</h2>Explore the NYC Subway. Open Filters and tap the map icon to see the whole network.<p>Drag to pan, scroll or pinch to zoom. Use the arrows or right-drag to rotate. Tap a moving route badge for its destination and next stop. Zoom in to separate crowded badges. Use Filters to hide train labels or visit landmarks.</p><p>MTA schedule replay in New York time. Positions are estimated between stops. No live updates.</p><small>NYCT GTFS · Nov 2026 – May 2027<br>NYC borough boundaries · Model scenery</small>",
  );
};
function mode(u) {
  underground = u;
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
  span = Math.max(10, Math.min(1600, span * f));
  view();
}
$("#plus").onclick = () => zoom(0.72);
$("#minus").onclick = () => zoom(1.39);
$("#left").onclick = () => {
  angle -= 0.32;
  view();
};
$("#right").onclick = () => {
  angle += 0.32;
  view();
};
$("#reset").onclick = () => {
  filters(false);
  reset();
  $("#close").click();
};
map.onwheel = (e) => {
  e.preventDefault();
  zoom(Math.exp(e.deltaY * 0.001));
};
canvas.oncontextmenu = (e) => e.preventDefault();
let pointers = new Map(),
  dragging = false,
  pinchDistance = null;
map.onpointerdown = (e) => {
  e.target.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
  dragging = pointers.size > 1;
  pinchDistance = null;
  input.blur();
  results.hidden = true;
};
map.onpointermove = (e) => {
  let p = pointers.get(e.pointerId);
  if (!p) return;
  let dx = e.clientX - p.clientX,
    dy = e.clientY - p.clientY;
  // Ignore small movements while the finger settles on the screen.
  if (!dragging && Math.hypot(dx, dy) < (e.pointerType === "touch" ? 9 : 4))
    return;
  dragging = true;
  pointers.set(e.pointerId, e);
  if (pointers.size > 1) {
    let other = [...pointers.values()].find((v) => v !== e);
    const dist = (v) =>
      Math.hypot(other.clientX - v.clientX, other.clientY - v.clientY);
    if (pointers.size !== 2) return;
    const distance = Math.max(20, dist(e));
    pinchDistance ??= Math.max(20, dist(p));
    if (Math.abs(distance - pinchDistance) < 3) return;
    zoom((pinchDistance / distance) ** 0.8);
    pinchDistance = distance;
    return;
  }
  if (e.buttons === 2) angle -= dx * 0.008;
  else {
    dy *= underground ? 1.11 : 1.53;
    x -= ((dx * Math.cos(angle) + dy * Math.sin(angle)) * span) / innerWidth;
    z -= ((dy * Math.cos(angle) - dx * Math.sin(angle)) * span) / innerWidth;
  }
  view();
};
map.onpointercancel = map.onlostpointercapture = (e) =>
  pointers.delete(e.pointerId);
window.addEventListener("blur", () => pointers.clear());
map.onpointerup = (e) => {
  if (!pointers.delete(e.pointerId)) return;
  if (dragging || e.target.closest(".marker")) return;
  let best = 18,
    hit;
  for (let m of [...cars, ...pins])
    if (m.visible) {
      let [a, b] = project(m.position),
        d = Math.hypot(e.clientX - a, e.clientY - b);
      if (d < best) {
        best = d;
        hit = m;
      }
    }
  if (hit?.userData.id) station(hit.userData.id);
  else if (hit) {
    dirty = true;
    selected = hit.userData.run;
    update();
  } else $("#close").click();
};
let last = performance.now(),
  tick = -1,
  previousView = "";
function frame(ms) {
  const cameraState = [
    x,
    z,
    angle,
    span,
    innerWidth,
    innerHeight,
    filter,
    underground,
  ].join();
  if (cameraState === previousView && (!playing || ms - last < 32) && !dirty) {
    if (!playing) last = ms;
    requestAnimationFrame(frame);
    return;
  }
  dirty = false;
  previousView = cameraState;
  if (playing) now = (now + ((ms - last) * speed) / 1000) % 86400;
  last = ms;
  if (tick !== Math.floor(now)) {
    tick = Math.floor(now);
    let hr = Math.floor(now / 3600);
    $("#time").textContent =
      (hr % 12 || 12) +
      ":" +
      String(Math.floor(now / 60) % 60).padStart(2, "0") +
      (hr < 12 ? " AM" : " PM");
    if (selected && results.hidden && document.activeElement !== input)
      update();
  }
  const scale = Math.min(6, Math.max(1, (span / innerWidth) * 4));
  trackWidth.value = scale;
  for (const m of tracks.children) {
    if (m.userData.rs) m.scale.setScalar(scale);
  }
  let n = 0;
  for (let run of runs) {
    let t = locate(run, now);
    if (!t || (filter && filter !== t.route)) continue;
    const [px, py] = project(new T.Vector3(t.x, 0, t.z));
    if (
      px < -100 ||
      py < -100 ||
      px > innerWidth + 100 ||
      py > innerHeight + 100
    )
      continue;
    let m = cars[n++] || train();
    m.visible = true;
    m.scale.setScalar(scale);
    m.position.set(t.x, 0, t.z);
    m.rotation.y = t.angle;
    m.children[2].material.color.set(color(t.route));
    if (m.userData.run !== run) {
      const tag = m.userData.tag;
      tag.firstChild.textContent = name(t.route);
      tag.style.background = color(t.route);
      tag.style.color = ["N", "Q", "R", "W", "L"].includes(t.route)
        ? "#142338"
        : "white";
      tag.title =
        (shuttles[t.route] || name(t.route) + " train") + " to " + t.head;
      tag.setAttribute("aria-label", tag.title);
      m.userData.run = run;
    }
  }
  for (; n < cars.length; n++) cars[n].visible = false;
  layout();
  renderer.render(scene, cam);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

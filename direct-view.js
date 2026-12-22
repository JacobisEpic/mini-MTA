import { linePairs } from "./places.js";
import { directMap } from "./direct-map.js";
import { endpointPicker } from "./endpoints.js";
import "./direct.css";

// Preserve Back within the page without persisting private endpoints.
let draft;
export function directView(
  state,
  {
    map,
    stations,
    project,
    color,
    badge,
    name,
    findStations,
    find,
    framePoints,
    newYork,
    onWatch,
    onClose,
  },
) {
  if (state.revision && state.revision === draft?.revision)
    state = { ...state, ends: draft.ends };
  let { from, to, line } = state;
  const overlay = directMap({ map, stations, project, color });
  const panel = document.createElement("div");
  panel.id = "directPanel";
  panel.className = "card";
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-label", "Direct trains");
  panel.innerHTML = `
    <div class="directHeading"><strong>Direct trains</strong><button id="directClose" aria-label="Close direct trains">×</button></div>
    <div class="directPair">
      <div class="directFields">
        <div><b>From</b><label><input id="directOrigin" type="search" aria-label="From" placeholder="Café, address or station" autocomplete="off" enterkeyhint="search"><small></small></label></div>
        <div><b>To</b><label><input id="directSearch" type="search" aria-label="To" placeholder="Café, address or station" autocomplete="off" enterkeyhint="search"><small></small></label></div>
      </div>
      <button id="directSwap" aria-label="Reverse trip" title="Reverse trip">⇅</button>
    </div>
    <div id="directChoices"></div>
    <div id="directMatches">
      <div id="directLines" role="group" aria-label="Filter by line"></div>
      <div id="directCaption"></div>
      <button id="showDepartures" hidden></button><div id="directRides"></div>
    </div>`;
  document.body.append(panel);
  const get = (id) => panel.querySelector("#direct" + id);
  const rides = get("Rides"),
    chips = get("Lines");
  const stamp = (t) => newYork.format(t * 1000);
  let latest,
    preview,
    lastLayout,
    ends = state.ends;
  let pairs = linePairs(stations, find, ends);
  let expanded = false;
  function chooseRoute(route) {
    if (!pairs.size) return;
    // Prefer a nearby line with an actual departure on initial selection.
    // Never switch the user's line during subsequent feed updates.
    line = pairs.has(route)
      ? route
      : [...pairs].find(
          ([id, pair]) =>
            latest?.snapshot.count &&
            find(pair.from, pair.to, latest.snapshot, latest.now, id).rides
              .length,
        )?.[0] || pairs.keys().next().value;
    ({ from, to } = pairs.get(line));
    picker.showPair([from, to]);
    expanded = false;
  }
  function remember() {
    const revision = crypto.randomUUID();
    draft = { revision, ends };
    history.replaceState(
      { direct: { from, to, line, revision } },
      "",
      location.href,
    );
    rides.scrollTop = 0;
    lastLayout = null;
    if (latest) paint();
  }
  const picker = endpointPicker({
    panel,
    stations,
    find,
    findStations,
    badge,
    state,
    onChange(pair, next) {
      [from, to] = pair;
      ends = next;
      line = null;
      pairs = linePairs(stations, find, ends);
      chooseRoute(null);
      remember();
    },
  });
  chooseRoute(line);
  function draw(ride) {
    const end = ride?.meet || ride?.stops.at(-1) || to;
    const signature = [
      innerWidth,
      innerHeight,
      from,
      end,
      ride?.route,
      ride?.path.length,
      ride?.stops.join("/"),
    ].join(":");
    if (signature !== lastLayout) {
      const points = overlay.update({ from, to: end, ride });
      if (points.length) framePoints(points, 0.54);
      lastLayout = signature;
    }
    overlay.layout();
  }
  function paint() {
    if (!from || !to) {
      draw(null);
      return;
    }
    const { snapshot, now, attempted } = latest;
    const result = find(from, to, snapshot, now, line);
    const { routes, rides: matches } = result;
    const lines = [...new Set([...routes, ...(line ? [line] : [])])];
    const filters = (pairs.size ? [...pairs.keys()] : ["", ...lines])
      .map(
        (r) =>
          `<button data-direct-line="${r}" aria-pressed="${(line || "") === r}" aria-label="${r ? name(r) + " line" : "All lines"}">${r ? badge(r) : "All"}</button>`,
      )
      .join("");
    if (chips.dataset.signature !== filters) {
      chips.innerHTML = filters;
      chips.dataset.signature = filters;
      chips.hidden = !pairs.size && lines.length === 0;
    }
    preview = matches[0] || (result.route ? result : null);
    const caption = get("Caption");
    const message = !attempted
      ? "Checking live departures…"
      : !snapshot.count
        ? "Live updates unavailable. Retrying…"
        : matches.length
          ? "Tap a train to watch it"
          : !routes.length
            ? "No direct service found between these stops."
            : line
              ? "No live departures on this line."
              : "No live direct trains listed right now.";
    const toggle = panel.querySelector("#showDepartures");
    toggle.hidden = !pairs.size || !matches.length;
    rides.hidden = !!pairs.size && !expanded;
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.textContent = expanded ? "Hide departures" : "See departures";
    caption.textContent =
      pairs.size && matches.length
        ? preview.stops.length -
          1 +
          (preview.stops.length === 2 ? " stop · " : " stops · ") +
          (preview.depart - now < 60
            ? "Due"
            : "Next in " + Math.ceil((preview.depart - now) / 60) + " min")
        : message;
    if (snapshot.count > 0 && snapshot.count < 7)
      caption.textContent += " · Partial feed";
    const earliest = Math.min(...matches.map((r) => r.arrive ?? Infinity));
    const html = matches
      .map((r, i) => {
        const count = r.stops.length - 1;
        const first =
          i > 0 && r.arrive === earliest && matches[0].arrive > earliest;
        const minutes =
          r.depart - now < 60 ? 0 : Math.ceil((r.depart - now) / 60);
        const duration = r.arrive
          ? Math.max(1, Math.round((r.arrive - r.depart) / 60))
          : null;
        return `<button class="directRide" data-key="${r.key}">
        ${badge(r.route)}
        <span class="directHead"><strong>${r.head}</strong><small>${count} stop${count === 1 ? "" : "s"}${first ? " · Arrives first" : duration ? " · " + duration + " min ride" : ""}</small></span>
        <span class="directTime"><strong>${minutes < 1 ? "Due" : "In " + minutes + " min"}</strong><small>${r.arrive ? "Arrive " + stamp(r.arrive) : "ETA unavailable"}</small></span>
        <span aria-hidden="true">›</span>
      </button>`;
      })
      .join("");
    if (html !== lastRows) {
      const key =
        panel.contains(document.activeElement) &&
        document.activeElement.dataset.key;
      rides.innerHTML = html;
      lastRows = html;
      if (key)
        Array.from(rides.children)
          .find((el) => el.dataset.key === key)
          ?.focus({ preventScroll: true });
    }
    if (preview) {
      const note = document.createElement("small");
      note.className = "directLegend";
      note.textContent = !matches.length
        ? "Typical route · " + name(preview.route)
        : !preview.path.length
          ? "Stops only"
          : preview.estimated
            ? "Estimated track · " + name(preview.route)
            : "On map · " + name(preview.route);
      caption.append(note);
    }
    draw(preview);
  }
  let lastRows;
  panel.onclick = (e) => {
    e.stopPropagation();
    const b = e.target.closest("button");
    if (!b) return;
    if (b.id === "directClose") {
      draft = null;
      return onClose();
    }
    if (b.id === "showDepartures") {
      expanded = !expanded;
      paint();
      return;
    }
    if (b.dataset.key) {
      // Revalidate the exact row at tap time, including its downstream stop.
      const { snapshot } = latest;
      const ride = find(from, to, snapshot, Date.now() / 1000, line).rides.find(
        (r) => r.key === b.dataset.key,
      );
      if (ride) onWatch(snapshot.byKey.get(ride.key), ride.meet);
      else
        get("Caption").textContent = "This departure is no longer available.";
      return;
    }
    if (b.dataset.directLine !== undefined) {
      line = b.dataset.directLine || null;
      chooseRoute(line);
      remember();
    }
  };
  return {
    update(snapshot, now, attempted) {
      latest = { snapshot, now, attempted };
      paint();
    },
    destroy() {
      picker.cancel();
      overlay.destroy();
      panel.remove();
    },
  };
}

import { directMap } from "./direct-map.js";
import { timesSquare } from "./navigation.js";
import "./direct.css";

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
        <div><b>A</b><span id="directOrigin"></span></div>
        <div><b>B</b><input type="search" id="directSearch" placeholder="Where are you going?" aria-label="Destination station" autocomplete="off" enterkeyhint="search"><button id="directChange" aria-label="Change destination"></button></div>
      </div>
      <button id="directSwap" aria-label="Reverse trip" title="Reverse trip">⇅</button>
    </div>
    <div id="directChoices"></div>
    <div id="directMatches">
      <div id="directLines" role="group" aria-label="Filter by line"></div>
      <div id="directCaption"></div>
      <div id="directRides"></div>
    </div>`;
  document.body.append(panel);
  const get = (id) => panel.querySelector("#direct" + id);
  const search = get("Search"),
    choices = get("Choices"),
    rides = get("Rides"),
    chips = get("Lines");
  const title = (id) => stations[id][0];
  const stamp = (t) => newYork.format(t * 1000);
  const remember = () =>
    history.replaceState({ direct: { from, to, line } }, "", location.href);
  let suggestions, latest, preview, lastLayout;
  function suggest() {
    const results = findStations(search.value).filter(
      (item) =>
        stations[item.id] !== stations[from] &&
        !(timesSquare.includes(item.id) && timesSquare.includes(from)),
    );
    const direct = results.filter((r) => suggestions.has(stations[r.id]));
    const others = results.filter((r) => !suggestions.has(stations[r.id]));
    const row = ({ id, title, routes }) => {
      const lines = suggestions.get(stations[id]);
      return `<button data-destination="${id}"><span>${title}</span><span class="connections">${[...(lines || routes)].sort().map(badge).join("")}</span></button>`;
    };
    choices.innerHTML =
      (direct.length
        ? "<h3>Direct lines from here</h3>" +
          direct.slice(0, 60).map(row).join("")
        : "") +
        (others.length && search.value.trim()
          ? "<h3>Other stations</h3>" + others.slice(0, 20).map(row).join("")
          : "") || "<p>No matching stations</p>";
    choices.scrollTop = 0;
  }
  search.oninput = suggest;
  search.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing)
      choices.querySelector("button")?.click();
    if (e.key === "Escape" && !search.value) {
      e.stopPropagation();
      onClose();
    }
  };
  function fields() {
    panel.classList.toggle("choosing", !to);
    get("Origin").textContent = title(from);
    search.hidden = choices.hidden = !!to;
    get("Swap").hidden = !to;
    get("Change").hidden = get("Matches").hidden = !to;
    get("Change").textContent = to ? title(to) : "";
    if (!to) {
      suggestions = find.destinations(from);
      search.value = "";
      suggest();
      search.focus({ preventScroll: true });
    }
    panel.scrollTop = 0;
    rides.scrollTop = 0;
    preview = null;
    lastLayout = null;
    if (latest) paint();
  }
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
      framePoints(points, 0.54);
      lastLayout = signature;
    }
    overlay.layout();
  }
  function paint() {
    if (!to) {
      draw(null);
      return;
    }
    const { snapshot, now, attempted } = latest;
    const result = find(from, to, snapshot, now, line);
    const { routes, rides: matches } = result;
    const lines = [...new Set([...routes, ...(line ? [line] : [])])];
    const filters = ["", ...lines]
      .map(
        (r) =>
          `<button data-direct-line="${r}" aria-pressed="${(line || "") === r}" aria-label="${r ? name(r) + " line" : "All lines"}">${r ? badge(r) : "All"}</button>`,
      )
      .join("");
    if (chips.dataset.signature !== filters) {
      chips.innerHTML = filters;
      chips.dataset.signature = filters;
      chips.hidden = lines.length === 0;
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
              ? "No live departures on this line. Try All."
              : "No live direct trains listed right now.";
    caption.textContent = message;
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
    if (b.id === "directClose") return onClose();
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
    if (b.dataset.destination) {
      to = b.dataset.destination;
      search.blur();
    } else if (b.id === "directSwap") {
      [from, to] = [preview?.meet || preview?.stops.at(-1) || to, from];
    } else if (b.id === "directChange") {
      to = null;
      line = null;
    } else if (b.dataset.directLine !== undefined) {
      line = b.dataset.directLine || null;
    } else return;
    remember();
    fields();
  };
  fields();
  return {
    update(snapshot, now, attempted) {
      latest = { snapshot, now, attempted };
      paint();
    },
    destroy() {
      overlay.destroy();
      panel.remove();
    },
  };
}

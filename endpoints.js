import { addresses, bestPair, localPlaces, nearby } from "./places.js";
import { timesSquare } from "./navigation.js";

export function endpointPicker({
  panel,
  stations,
  find,
  findStations,
  badge,
  state,
  onChange,
}) {
  const choices = panel.querySelector("#directChoices");
  const inputs = [...panel.querySelectorAll(".directFields input")];
  const hints = [...panel.querySelectorAll(".directFields small")];
  const station = (id) =>
    id ? { label: stations[id][0], options: [{ id, meters: 0 }] } : null;
  const ends = state.ends || [station(state.from), station(state.to)];
  let active = null,
    request,
    pair;
  // iOS Safari resizes the visual viewport when its keyboard appears.
  const viewport = window.visualViewport;
  function fit() {
    if (viewport)
      panel.style.setProperty("--visible-height", viewport.height + "px");
  }
  viewport?.addEventListener("resize", fit);
  fit();
  function cancel() {
    request?.abort();
    request = null;
  }
  const distance = (m) => "≈" + Math.max(10, Math.round(m / 10) * 10) + " m";
  function button(label, note, choose) {
    const row = document.createElement("button");
    const name = document.createElement("span");
    name.textContent = label;
    row.append(name);
    if (note) {
      const sub = document.createElement("small");
      sub.textContent = note;
      name.append(sub);
    }
    row.onclick = choose;
    choices.append(row);
    return row;
  }
  function heading(text) {
    const h = document.createElement("h3");
    h.textContent = text;
    choices.append(h);
  }
  function select(end) {
    ends[active] = end;
    commit();
  }
  function commit() {
    cancel();
    active = null;
    display();
    onChange(pair, ends);
    if (!ends[0] || !ends[1]) inputs[ends[0] ? 1 : 0].focus();
    else document.activeElement?.blur();
  }
  function display() {
    pair = bestPair(stations, find, ends);
    inputs.forEach((input, i) => {
      const end = ends[i];
      hints[i].hidden = false;
      input.value = end?.label || "";
      const opt = end?.options.find((o) => o.id === pair[i]);
      hints[i].textContent = end?.place
        ? stations[opt.id][0] + " · " + distance(opt.meters)
        : "";
    });
    choices.hidden = true;
    panel.classList.remove("choosing");
    panel.querySelector("#directMatches").hidden = !ends.every(Boolean);
  }
  function pickPlace(place) {
    const end = nearby(stations, place);
    if (!end.options.length) {
      heading("No subway stop within 1.2 km. Try a different place.");
      choices.scrollTop = choices.scrollHeight;
      return;
    }
    select({ ...end, place: true });
  }
  async function lookup(q) {
    cancel();
    const controller = (request = new AbortController());
    choices.replaceChildren();
    heading("Searching NYC addresses…");
    try {
      const rows = await addresses(q, controller.signal);
      if (controller.signal.aborted) return;
      choices.replaceChildren();
      heading(
        rows.length
          ? "NYC Planning · Choose an address"
          : "No address found. Include a street number and borough.",
      );
      for (const place of rows) button(place[0], null, () => pickPlace(place));
    } catch {
      if (!controller.signal.aborted)
        choices.replaceChildren(
          "Address lookup unavailable. Try a landmark or station.",
        );
    }
  }
  function suggest() {
    cancel();
    const q = inputs[active].value.trim();
    choices.replaceChildren();
    choices.scrollTop = 0;
    const selected = ends[active];
    if (selected?.place && (!q || q === selected.label)) {
      heading("Nearby stations · Straight-line distance");
      for (const { id, meters } of selected.options) {
        const b = button(stations[id][0], distance(meters), () =>
          select(station(id)),
        );
        b.insertAdjacentHTML(
          "beforeend",
          '<span class="connections">' +
            stations[id][3].map(badge).join("") +
            "</span>",
        );
      }
      return;
    }
    const other = pair[1 - active];
    const connections = other ? find.destinations(other) : new Map();
    const results = findStations(q).filter(
      ({ id }) =>
        !other ||
        (stations[id] !== stations[other] &&
          !(timesSquare.includes(id) && timesSquare.includes(other))),
    );
    const direct = results.filter((r) => connections.has(stations[r.id]));
    const places = localPlaces(q);
    if (
      q.length >= 3 &&
      /\d/.test(q) &&
      !/^\d+ (st|av|street|ave|avenue)$/i.test(q)
    )
      button("Search NYC addresses", "Send this search to NYC Planning", () =>
        lookup(q),
      ).className = "addressLookup";
    if (places.length) {
      heading(q ? "Places" : "Popular places");
      for (const place of places.slice(0, q ? 5 : 3))
        button(place[0], "Find nearby subway stops", () =>
          pickPlace(place),
        ).className = "placeChoice";
    }
    for (const [label, rows] of [
      ["Typical direct service", direct],
      ["Stations", results.filter((r) => !connections.has(stations[r.id]))],
    ]) {
      if (!rows.length) continue;
      heading(label);
      for (const { title, id, routes } of rows.slice(0, 40)) {
        const b = button(title, null, () => select(station(id)));
        b.dataset.destination = id;
        b.insertAdjacentHTML(
          "beforeend",
          '<span class="connections">' +
            [...(connections.get(stations[id]) || routes)]
              .sort()
              .map(badge)
              .join("") +
            "</span>",
        );
      }
    }
    if (!choices.childElementCount)
      heading("Try a station, landmark or numbered NYC address.");
  }
  inputs.forEach((input, i) => {
    input.onfocus = () => {
      if (active !== null && active !== i)
        inputs[active].value = ends[active]?.label || "";
      active = i;
      input.select();
      panel.classList.add("choosing");
      panel.querySelector("#directMatches").hidden = true;
      choices.hidden = false;
      suggest();
    };
    input.oninput = () => {
      hints[i].hidden = input.value !== ends[i]?.label;
      suggest();
    };
    input.onkeydown = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        cancel();
        active = null;
        input.blur();
        display();
        if (!ends.every(Boolean)) inputs[ends[0] ? 1 : 0].focus();
      }
      if (e.key === "Enter" && !e.isComposing) {
        const choice =
          choices.querySelector(".placeChoice,[data-destination]") ||
          choices.querySelector("button:not(.addressLookup)");
        choice?.click();
      }
    };
  });
  panel.querySelector("#directSwap").onclick = () => {
    ends.reverse();
    commit();
  };
  display();
  if (!ends.every(Boolean)) inputs[ends[0] ? 1 : 0].focus();
  return {
    cancel() {
      cancel();
      viewport?.removeEventListener("resize", fit);
    },
  };
}

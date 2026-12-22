import { businesses } from "./venues.js";
import {
  buildingAddress,
  addresses,
  bestPair,
  localPlaces,
  nearby,
} from "./places.js";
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
    showPair(bestPair(stations, find, ends));
    choices.hidden = true;
    panel.classList.remove("choosing");
    panel.querySelector("#directMatches").hidden = !ends.every(Boolean);
  }
  function showPair(next) {
    pair = next;
    inputs.forEach((input, i) => {
      const end = ends[i];
      hints[i].hidden = false;
      input.value = end?.label || "";
      const opt = end?.options.find((o) => o.id === pair[i]);
      hints[i].textContent = end?.place
        ? stations[opt.id][0] + " · " + distance(opt.meters)
        : "";
    });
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
    inputs[active].value = q;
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
  function locate() {
    cancel();
    const controller = (request = new AbortController());
    choices.replaceChildren();
    heading("Finding nearby subway stations…");
    const fail = () => {
      if (!controller.signal.aborted)
        choices.replaceChildren(
          "Location unavailable. Enter a place or address instead.",
        );
    };
    if (!navigator.geolocation) return fail();
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (controller.signal.aborted) return;
        choices.replaceChildren();
        pickPlace(["My location", coords.longitude, coords.latitude]);
      },
      fail,
      { timeout: 10000, maximumAge: 60000 },
    );
  }
  function venueResults(q, other) {
    const group = document.createElement("div");
    choices.append(group);
    group.textContent = "Looking for businesses…";
    const reference = stations[other] || ["Midtown", 0, 0];
    const timer = setTimeout(async () => {
      try {
        const matches = await businesses(q, reference);
        if (!group.isConnected) return;
        group.replaceChildren();
        if (!matches.length) {
          if (choices.childElementCount === 1)
            group.textContent =
              "No match. Try the street address or a nearby subway stop.";
          return;
        }
        const h = document.createElement("h3");
        h.textContent = "Food & drink · NYC Open Data";
        group.append(h);
        for (const place of matches) {
          const row = button(place[0], place[3], () => pickPlace(place));
          row.className = "venueChoice";
          group.append(row);
        }
      } catch {
        group.textContent =
          "Business search unavailable. Try a station or address.";
      }
    }, 150);
    request = { abort: () => clearTimeout(timer) };
  }
  function suggest() {
    cancel();
    const q = inputs[active].value.trim();
    choices.replaceChildren();
    choices.scrollTop = 0;
    if (!q || /^(my location|current location|here)$/i.test(q)) {
      button(
        "Use my location",
        "Find nearby stations on this device",
        locate,
      ).className = "locate";
    }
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
    ) {
      const street = buildingAddress(q);
      if (street)
        button("Look up address", "Send to NYC Planning · " + street, () =>
          lookup(street),
        ).className = "addressLookup";
    }
    if (places.length) {
      heading(q ? "Places" : "Popular places");
      for (const place of places.slice(0, q ? 5 : 3))
        button(place[0], "Find nearby subway stops", () =>
          pickPlace(place),
        ).className = "placeChoice";
    }
    if (
      q.length >= 2 &&
      /[a-z]/i.test(q) &&
      !results.some((r) => r.title.toLowerCase() === q.toLowerCase()) &&
      !/^\d+ (st|av|street|ave|avenue)$/i.test(q)
    )
      venueResults(q, other);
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
        const saved = pair;
        display();
        showPair(saved);
        if (!ends.every(Boolean)) inputs[ends[0] ? 1 : 0].focus();
      }
      if (e.key === "Enter" && !e.isComposing) {
        const choice =
          choices.querySelector(
            ".placeChoice,.venueChoice,[data-destination]",
          ) || choices.querySelector("button:not(.addressLookup,.locate)");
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
    showPair,
    cancel() {
      cancel();
      viewport?.removeEventListener("resize", fit);
    },
  };
}

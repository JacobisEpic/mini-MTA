import { directionLabel } from "./departures.js";
import "./watch-panel.css";

const states = {
  loading: ["Looking for this train…", "Checking the latest MTA reports."],
  stale: [
    "Updates are stale",
    "Waiting for a fresh report before showing this train’s location or arrival times.",
  ],
  missing: [
    "Train missing from the feed",
    "We’ll keep checking for this exact trip. It may still be running.",
  ],
  ambiguous: [
    "Can’t confirm this train",
    "The MTA reports don’t uniquely identify this trip. We’ll check again.",
  ],
  invalid: ["Incomplete train link", "Ask the sender for a new link."],
  ended: ["Trip ended", "This train reached its last stop."],
};
const nyTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
});

function eta(time, now) {
  if (!Number.isFinite(time) || time < now - 30) return "No ETA";
  return time - now < 60 ? "Due" : Math.ceil((time - now) / 60) + " min";
}

export function watchPanel({ stations, badge, onMeet, onShare, onClose }) {
  const panel = document.createElement("div");
  panel.id = "watchPanel";
  panel.className = "card";
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-labelledby", "watchTitle");
  panel.innerHTML = `
    <div class="watchHeading">
      <b id="watchTitle">Watch my train</b>
      <button id="watchClose" aria-label="Close train view">×</button>
    </div>
    <div id="watchState" role="status"><h2></h2><p></p></div>
    <div id="watchActive" hidden>
      <div class="watchTrain">
        <div id="watchBadge"></div>
        <div><h2 id="watchDestination"></h2><div id="watchPosition"></div></div>
      </div>
      <div id="watchETA" hidden>
        <div><strong id="meetName"></strong><div id="watchStopCount"></div></div>
        <b id="watchMinutes"></b>
      </div>
      <div class="watchActions">
        <label id="meetControl"><span>Add meetup</span><select id="watchMeet" aria-label="Meetup station"></select></label>
        <button id="watchShare">Share link</button>
      </div>
      <div id="watchMessage" role="status" hidden></div>
      <input id="watchLink" readonly aria-label="Train link" hidden>
      <details id="watchMore">
      <summary>Trip details</summary>
      <ol id="watchStops" aria-label="Upcoming stops"></ol>
      <details id="leavePlanner" hidden>
        <summary>When should I leave?</summary>
        <label>Walk to the platform
          <select id="walkMinutes" aria-label="Walk to the platform">
            <option value="">Choose</option>
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 45, 60].map((n) => `<option value="${n}">${n} min</option>`).join("")}
          </select>
        </label>
        <div id="leaveResult" role="status" hidden></div>
      </details>
      <div id="watchFeedback"></div>
      </details>
    </div>`;
  const get = (selector) => panel.querySelector(selector);
  const picker = get("#watchMeet");
  const field = get("#watchLink");
  const notice = get("#watchMessage");
  const walk = get("#walkMinutes");
  const planner = get("#leavePlanner");
  let latest;
  walk.onchange = () => update(latest);
  planner.ontoggle = () => {
    if (planner.open) planner.scrollIntoView({ block: "nearest" });
  };
  const stationName = (id) => stations[id]?.[0] || "Unknown station";
  const set = (selector, text) => {
    const target = get(selector);
    if (target.textContent !== text) target.textContent = text;
  };
  function message(text, url) {
    notice.textContent = text;
    notice.hidden = !text;
    field.hidden = !url;
    field.value = url || "";
    if (url) {
      field.focus();
      field.select();
    }
  }
  get("#watchClose").onclick = () => onClose();
  get("#watchShare").onclick = () => onShare();
  field.onclick = () => field.select();
  picker.onchange = () => {
    message("");
    onMeet(picker.value);
  };

  let lastRoute, lastChoices, lastStops;
  function update({ status, run, now, meet = "", position }) {
    if (latest?.meet !== meet) {
      walk.value = "";
      planner.open = false;
    }
    latest = { status, run, now, meet, position };
    const active = status === "active";
    panel.dataset.key = active ? run.key : "";
    panel.dataset.feedTime = active ? run.feedTime : "";
    if (panel.dataset.status !== status) {
      panel.dataset.status = status;
      get("#watchActive").hidden = !active;
      get("#watchState").hidden = active;
      if (!active) {
        message("");
        const [title, note] = states[status] || states.missing;
        set("#watchState h2", title);
        set(
          "#watchState p",
          status === "ended" && run?.reported
            ? "Final stop · " + stationName(run.reported)
            : note,
        );
      }
    }
    if (!active) return;

    if (run.route !== lastRoute) {
      lastRoute = run.route;
      const icon = get("#watchBadge");
      icon.innerHTML = badge(run.route);
      icon.classList.toggle(
        "watchDark",
        ["N", "Q", "R", "W", "L"].includes(run.route),
      );
      panel.style.setProperty(
        "--watch-line",
        icon.firstElementChild.style.backgroundColor,
      );
    }
    const label = directionLabel(run.reported, run.direction);
    const direction =
      label === "Other trains"
        ? { N: "Northbound", S: "Southbound" }[run.direction]
        : label;
    set("#watchDestination", "To " + run.head);
    const age = Math.max(
      0,
      Math.floor(now - Math.min(run.observed, run.feedTime)),
    );
    const location = position?.atStop
      ? "At " + stationName(position.atStop)
      : position && run.mapped
        ? "Estimated position"
        : "Last report near " + stationName(run.reported);
    set(
      "#watchPosition",
      [direction, location, "Updated " + age + "s ago"]
        .filter(Boolean)
        .join(" · "),
    );

    // Preserve the native picker and any open feedback form across polls.
    const stops = run.upcoming;
    const rows = stops
      .slice(0, 3)
      .map(({ id, time }) => [stationName(id), eta(time, now)]);
    const signature = JSON.stringify(rows);
    if (signature !== lastStops) {
      lastStops = signature;
      const list = get("#watchStops");
      list.replaceChildren();
      if (!rows.length) list.textContent = "Waiting for upcoming stops";
      for (const [name, wait] of rows) {
        const row = document.createElement("li");
        const stop = document.createElement("span");
        stop.textContent = name;
        const minutes = document.createElement("b");
        minutes.textContent = wait;
        row.append(stop, minutes);
        list.append(row);
      }
    }
    const choices = [
      ...new Set(stops.map((stop) => stop.id).filter((id) => stations[id])),
    ];
    const selected = stops.find((s) => s.id === meet);
    const key = JSON.stringify([choices, meet]);
    if (key !== lastChoices) {
      lastChoices = key;
      picker.replaceChildren(new Option("Add meetup", ""));
      if (meet && !selected) {
        const previous = new Option(stationName(meet), meet);
        previous.disabled = true;
        picker.add(previous);
      }
      for (const id of choices) picker.add(new Option(stationName(id), id));
      picker.value = meet || "";
      picker.disabled = !choices.length && !meet;
    }
    const meetup = get("#watchETA");
    meetup.hidden = !meet;
    set("#meetControl span", meet ? "Change stop" : "Add meetup");
    const arrived = position?.atStop === meet;
    const wait = eta(selected?.time, now);
    const timed = !!meet && !arrived && wait !== "No ETA";
    planner.hidden = !timed;
    if (!meet) {
      const next = stops[0];
      if (next) {
        meetup.hidden = false;
        set("#meetName", stationName(next.id));
        set("#watchStopCount", "Next stop");
        set("#watchMinutes", eta(next.time, now));
      }
      return;
    }
    set("#meetName", stationName(meet));
    set("#watchMinutes", arrived ? "Here" : wait);
    const count = stops.indexOf(selected) + 1;
    const distance = count === 1 ? "Next stop" : count + " stops away";
    const clock = timed
      ? " · " + nyTime.format(selected.time * 1000) + " ET"
      : "";
    set(
      "#watchStopCount",
      arrived
        ? "At the station"
        : selected
          ? distance + clock
          : "No longer listed ahead",
    );
    const walking = Number(walk.value);
    get("#leaveResult").hidden = !timed || !walking;
    if (timed && walking) {
      const spare = Math.floor((selected.time - now) / 60) - walking;
      set(
        "#leaveResult",
        spare < 0
          ? "The train may arrive before you."
          : spare === 0
            ? "Leave now"
            : "Leave in " + spare + " min",
      );
    }
  }

  document.body.append(panel);
  return {
    update,
    message,
    feedbackSlot: get("#watchFeedback"),
    destroy: () => panel.remove(),
  };
}

import { directionLabel } from "./departures.js";
import { isIPhoneSafari, iOSWatchURL } from "./ios-link.js";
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
      <ol id="watchStops" aria-label="Upcoming stops"></ol>
      <div class="watchActions">
        <select id="watchMeet" aria-label="Meetup station"></select>
        <button id="watchShare">Share link</button>
      </div>
      <div id="watchETA" hidden></div>
      <div id="watchMessage" role="status" hidden></div>
      <input id="watchLink" readonly aria-label="Train link" hidden>
      <details id="watchHandoff" hidden>
        <summary>Follow on Lock Screen</summary>
        <p>Requires the MiniMTA app installed on your iPhone. Open it to start a Live Activity for this train.</p>
        <a id="watchOpenApp">Open MiniMTA app</a>
        <p>Without the app, tap <b>Share → Add to Home Screen</b> in Safari. This shortcut reopens the train page. It won’t show live updates on the Lock Screen.</p>
      </details>
    </div>
    <div id="watchFeedback"></div>`;
  const get = (selector) => panel.querySelector(selector);
  const picker = get("#watchMeet");
  const field = get("#watchLink");
  const notice = get("#watchMessage");
  const handoff = get("#watchHandoff");
  const app = get("#watchOpenApp");
  const safari = isIPhoneSafari(navigator);
  handoff.ontoggle = () => {
    if (handoff.open) handoff.scrollIntoView({ block: "nearest" });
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
    const active = status === "active";
    panel.dataset.key = active ? run.key : "";
    panel.dataset.feedTime = active ? run.feedTime : "";
    if (panel.dataset.status !== status) {
      panel.dataset.status = status;
      get("#watchActive").hidden = !active;
      get("#watchState").hidden = active;
      if (!active) {
        handoff.open = false;
        app.removeAttribute("href");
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

    if (safari) {
      const link = iOSWatchURL(run, meet);
      if (app.getAttribute("href") !== link) app.setAttribute("href", link);
      handoff.hidden = false;
    }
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
    if (meet) {
      const wait = eta(selected?.time, now);
      const arrival =
        wait === "No ETA"
          ? wait
          : wait + " · " + nyTime.format(selected.time * 1000) + " ET";
      const info = selected
        ? arrival
        : position?.atStop === meet
          ? "At the station"
          : "No longer listed ahead";
      set("#watchETA", stationName(meet) + " · " + info);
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

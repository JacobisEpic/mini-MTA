// A watch holds immutable identity, never a result index or the next train.
import { position, resolveWatch } from "./realtime.js";
import { watchMap } from "./watch-map.js";
import { watchPanel } from "./watch-panel.js";
import { shareWatch, watchURL } from "./watch-link.js";
import { mountFeedback } from "./feedback.js";

export function watchView(
  target,
  { map, stations, project, color, name, badge, framePoints, onClose },
) {
  const overlay = watchMap({ map, stations, project, color, name });
  let lastFrame,
    ended = false;
  const panel = watchPanel({
    stations,
    badge,
    onClose,
    onMeet(meet) {
      target = { ...target, meet };
      history.replaceState(history.state, "", watchURL(location.href, target));
      lastFrame = null;
      refresh();
    },
    onShare() {
      if (!target.invalid)
        shareWatch(watchURL(location.href, target), (text, url) =>
          panel.message(text, url),
        );
    },
  });
  if (!history.state?.fromMap) mountFeedback(panel.feedbackSlot);

  let latest;
  function refresh() {
    if (!latest) return;
    const { snapshot, now, attempted } = latest;
    const result = target.invalid
      ? { status: "invalid" }
      : !attempted
        ? { status: "loading" }
        : resolveWatch(snapshot, target, now);
    // Remember an observed terminal even if the next feed removes the run.
    if (result.status === "ended") ended = true;
    const status = ended ? "ended" : result.status;
    const run = ended && result.status !== "ended" ? null : result.run;
    const point = run ? position(run, now) : null;
    const state = {
      status,
      run,
      position: point,
      now,
      meet: target.meet || "",
    };
    panel.update(state);
    const points = overlay.update(state);
    const frame = [
      innerWidth,
      innerHeight,
      run?.reported,
      run?.upcoming.slice(0, 3).map((s) => s.id),
      status,
    ].join("|");
    if (points?.length && frame !== lastFrame) framePoints(points);
    lastFrame = frame;
    overlay.layout();
  }
  return {
    update(snapshot, now, attempted) {
      latest = { snapshot, now, attempted };
      refresh();
    },
    destroy() {
      overlay.destroy();
      panel.destroy();
    },
  };
}

import { watchURL } from "./watch-link.js";

// A Safari shortcut alone cannot start a Live Activity. Show the instructions
// only in the browser that has the described Share menu.
export function isIPhoneSafari({ userAgent = "", standalone } = {}) {
  return (
    !standalone &&
    /\biPhone\b/.test(userAgent) &&
    /\bVersion\/\S+ Mobile\/\S+ Safari\/\S+$/.test(userAgent)
  );
}

// Reuse the web validator and parameter allowlist. Encode spaces explicitly
// since URLComponents doesn't treat raw plus signs as form-encoded spaces.
export function iOSWatchURL({ id, date, route }, meet = "") {
  const link = watchURL("https://jacobisepic.github.io/mini-MTA/", {
    id,
    date,
    route,
    meet,
  });
  return "minimta://watch" + new URL(link).search.replaceAll("+", "%20");
}

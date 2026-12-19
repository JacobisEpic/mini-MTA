// Keep realtime IDs opaque. In particular, punctuation, case and spaces in an
// MTA trip ID are significant. The service date is independent of the clock.
function validWatch({ id, date, route, meet = "" }) {
  if (
    typeof id !== "string" ||
    !id.trim() ||
    id.length > 512 ||
    /[\u0000-\u001f\u007f\ufffd]/.test(id) ||
    typeof route !== "string" ||
    !/^[A-Za-z0-9._-]{1,32}$/.test(route) ||
    typeof meet !== "string" ||
    !/^[A-Za-z0-9._-]{0,64}$/.test(meet) ||
    typeof date !== "string" ||
    !/^[1-9]\d{7}$/.test(date)
  )
    return false;
  const iso = date.slice(0, 4) + "-" + date.slice(4, 6) + "-" + date.slice(6);
  const day = new Date(iso);
  return Number.isFinite(day.getTime()) && day.toISOString().startsWith(iso);
}

export function parseWatch(url) {
  try {
    const { search, searchParams, protocol } = new URL(url);
    if (!searchParams.has("watch")) return null;
    if (protocol !== "https:" && protocol !== "http:") return { invalid: true };
    // URLSearchParams silently repairs malformed percent-encoded input.
    decodeURIComponent(search);
    for (const key of ["watch", "date", "route", "meet"]) {
      if (searchParams.getAll(key).length > 1) return { invalid: true };
    }
    const watch = {
      id: searchParams.get("watch"),
      date: searchParams.get("date"),
      route: searchParams.get("route"),
      meet: searchParams.get("meet") ?? "",
    };
    return validWatch(watch) ? watch : { invalid: true };
  } catch {
    return { invalid: true };
  }
}

export function watchURL(url, watch) {
  const link = new URL(url);
  if (!["https:", "http:"].includes(link.protocol) || !validWatch(watch))
    throw new TypeError("Invalid train link");
  // Never forward replay settings, credentials, analytics tags or fragments.
  link.username = link.password = link.hash = "";
  const { id, date, route, meet } = watch;
  link.search = new URLSearchParams({ watch: id, date, route });
  if (meet) link.searchParams.set("meet", meet);
  return link.href;
}

export async function shareWatch(url, message, nav = globalThis.navigator) {
  const data = { title: "Watch my train · MiniMTA", url };
  try {
    if (nav?.share && (!nav.canShare || nav.canShare(data))) {
      await nav.share(data);
      return message("Link shared.");
    }
  } catch (error) {
    // Dismissing the sheet must not overwrite the user's clipboard.
    if (error?.name === "AbortError") return;
  }
  try {
    await nav.clipboard.writeText(url);
  } catch {
    return message("Select and copy this link.", url);
  }
  message("Link copied.");
}

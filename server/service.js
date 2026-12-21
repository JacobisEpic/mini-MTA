import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { createTracker } from "./status.js";

const lifetime = 4 * 3600;
const validToken = (value) =>
  typeof value === "string" && /^(?:[0-9a-f]{2}){32,512}$/i.test(value);
const endpoints = new Set(["/v1/preview", "/v1/subscribe", "/v1/unsubscribe"]);
const failure = (code) => {
  throw Object.assign(new Error("Request rejected"), { httpCode: code });
};

export function createService({
  send,
  tracker = createTracker(),
  database = ":memory:",
  clock = () => Math.floor(Date.now() / 1000),
  capacity = 500,
}) {
  const db = new DatabaseSync(database);
  db.exec(`PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS watches(
      token TEXT PRIMARY KEY, link TEXT NOT NULL, expires INTEGER NOT NULL,
      sent INTEGER DEFAULT 0, fingerprint TEXT, final TEXT
    )`);
  const select = db.prepare("SELECT * FROM watches WHERE token=?");
  const remove = db.prepare("DELETE FROM watches WHERE token=?");
  const size = () => db.prepare("SELECT count(*) n FROM watches").get().n;
  let pending,
    lastPoll = -Infinity,
    busy = false;
  async function sync() {
    if (pending) return pending;
    if (clock() - lastPoll < 25) return;
    pending = tracker
      .refresh()
      .then(() => {
        lastPoll = clock();
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  }

  async function handle(path, body) {
    if (!endpoints.has(path)) failure(404);
    if (!body || typeof body !== "object" || Array.isArray(body)) failure(400);
    const { link, token, previousToken } = body;
    if (path !== "/v1/preview" && !validToken(token)) failure(400);
    if (path === "/v1/unsubscribe") {
      remove.run(token.toLowerCase());
      return { ok: true };
    }
    if (previousToken !== undefined && !validToken(previousToken)) failure(400);
    if (!tracker.lookup(link, clock())) failure(400);
    await sync();
    const now = clock();
    const result = tracker.lookup(link, now);
    if (path === "/v1/preview") return result;
    const id = token.toLowerCase(),
      oldId = previousToken?.toLowerCase();
    const current = select.get(id);
    const old = oldId && select.get(oldId);
    // A token never migrates between trains. A rotation retains the
    // original deadline, even if the app registers on every launch.
    if ((current && current.link !== link) || (old && old.link !== link))
      failure(409);
    if (!current) {
      if (!old && result.state.status !== "active") failure(409);
      if (!old && size() >= capacity) failure(503);
      db.prepare(
        "INSERT INTO watches(token,link,expires,final) VALUES(?,?,?,?)",
      ).run(id, link, old?.expires ?? now + lifetime, old?.final ?? null);
    }
    if (old && oldId !== id) remove.run(oldId);
    return { ok: true };
  }

  async function deliver(token) {
    const job = select.get(token);
    if (!job) return;
    const now = clock();
    const current = tracker.lookup(job.link, now);
    if (!current) {
      remove.run(token);
      return;
    }
    let { state, staleDate } = current;
    if (job.final) state = JSON.parse(job.final);
    else if (now >= job.expires)
      state = {
        ...state,
        status: "expired",
        next: null,
        eta: null,
        stops: null,
      };
    const end = ["ended", "arrived", "expired"].includes(state.status);
    if (end && !job.final)
      db.prepare("UPDATE watches SET final=? WHERE token=?").run(
        JSON.stringify(state),
        token,
      );
    // Keep terminal evidence through transient APNs failures. Retry for
    // at most five minutes past the absolute watch expiry.
    if (now >= job.expires + 300) {
      remove.run(token);
      return;
    }
    const { updated, ...visible } = state;
    const fingerprint = JSON.stringify(visible);
    if (
      !end &&
      job.fingerprint === fingerprint &&
      (now - job.sent < 60 || state.status !== "active")
    )
      return;
    const result = await send(token, {
      state,
      staleDate,
      now,
      event: end ? "end" : "update",
    });
    if (
      result.status === 410 ||
      ["BadDeviceToken", "DeviceTokenNotForTopic", "Unregistered"].includes(
        result.reason,
      ) ||
      (end && result.status === 200)
    ) {
      remove.run(token);
    } else if (result.status === 200) {
      db.prepare("UPDATE watches SET sent=?,fingerprint=? WHERE token=?").run(
        now,
        fingerprint,
        token,
      );
    } else console.warn("Live Activity delivery failed", result.status);
  }
  async function tick() {
    if (busy || !size()) return;
    busy = true;
    try {
      await sync();
      const queue = db.prepare("SELECT token FROM watches").all();
      async function worker() {
        while (queue.length) await deliver(queue.pop().token);
      }
      await Promise.all(
        Array.from({ length: Math.min(12, queue.length) }, worker),
      );
    } finally {
      busy = false;
    }
  }
  return { handle, tick, size, close: () => db.close() };
}

export function httpServer(service) {
  // A single private origin behind a rate-limiting HTTPS reverse proxy.
  // Reject web cross-origin calls and never log request URLs or bodies.
  let window = 0,
    requests = 0;
  return createServer(
    { requestTimeout: 15000, headersTimeout: 10000 },
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Type", "application/json");
      try {
        if (!endpoints.has(req.url)) failure(404);
        if (req.method !== "POST") failure(405);
        if (req.headers.origin) failure(403);
        if (req.headers["content-type"]?.split(";")[0] !== "application/json")
          failure(415);
        const minute = Math.floor(Date.now() / 60000);
        if (window !== minute) {
          requests = 0;
          window = minute;
        }
        if (++requests > 600) failure(429);
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > 12288) failure(413);
          chunks.push(chunk);
        }
        let body;
        try {
          body = JSON.parse(Buffer.concat(chunks));
        } catch {
          failure(400);
        }
        const result = await service.handle(req.url, body);
        res.end(JSON.stringify(result));
      } catch (err) {
        res.statusCode = err.httpCode || 503;
        res.end('{"ok":false}');
      }
    },
  );
}

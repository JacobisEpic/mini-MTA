import { test } from "node:test";
import assert from "node:assert/strict";
import { createService, httpServer } from "./service.js";
import { createTracker } from "./status.js";
import { fixture, chosen, date, meetup, start } from "../watch-fixtures.js";
import { feedURL } from "../realtime.js";
import { iOSWatchURL } from "../ios-link.js";
const link = iOSWatchURL({ id: chosen, date, route: "3" }, meetup).replace(
  "minimta://watch",
  "https://jacobisepic.github.io/mini-MTA/",
);
const token = "ad".repeat(32),
  second = "ce".repeat(48);
const register = "/v1/subscribe",
  stop = "/v1/unsubscribe";
function setup(t) {
  let now = start,
    phase = "initial",
    response = { status: 200 };
  const pushed = [];
  const clock = () => now;
  const tracker = createTracker({
    clock,
    request: async (url) =>
      new Response(fixture({ numbered: url === feedURL(""), now, phase })),
  });
  const service = createService({
    clock,
    tracker,
    capacity: 1,
    send: async (token, message) => {
      pushed.push({ token, ...message });
      return response;
    },
  });
  t.after(() => service.close());
  return {
    ...service,
    pushed,
    advance: async (
      step = "initial",
      seconds = 30,
      reply = { status: 200 },
    ) => {
      phase = step;
      now += seconds;
      response = reply;
      await service.tick();
    },
  };
}
test("handoff URL to HTTP preview, token registration, new ETA, loss and recovery", async (t) => {
  const svc = setup(t);
  const http = httpServer(svc);
  await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
  t.after(() => http.close());
  const post = async (path, body) =>
    fetch("http://127.0.0.1:" + http.address().port + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const preview = await post("/v1/preview", { link });
  assert.equal(preview.headers.get("cache-control"), "no-store");
  const data = await preview.json();
  assert.equal(data.state.meetup, "72 St");
  assert.equal(data.state.eta, start + 460);
  assert.equal((await post(register, { link, token })).status, 200);
  await svc.advance("delayed");
  assert.equal(svc.pushed[0].state.eta, start + 30 + 580);
  await svc.advance("rollover");
  assert.equal(svc.pushed.at(-1).state.status, "missing");
  assert.equal(svc.pushed.at(-1).state.eta, null);
  await svc.advance();
  assert.equal(svc.pushed.at(-1).state.status, "active");
  assert.equal((await post(stop, { token })).status, 200);
  assert.equal(svc.size(), 0);
  assert.equal((await post(register, { link, token: "bad" })).status, 400);
  assert.equal(
    (await post(register, { link: "https://example.org", token })).status,
    400,
  );
});
test("rotation replaces tokens, honors capacity and retains original expiry", async (t) => {
  const svc = setup(t);
  await svc.handle(register, { link, token });
  await assert.rejects(svc.handle(register, { link, token: second }), {
    httpCode: 503,
  });
  await assert.rejects(
    svc.handle(register, { link: link.replace("meet=123", "meet=127"), token }),
    { httpCode: 409 },
  );
  await svc.advance("initial", 1800);
  await svc.handle(register, { link, token: second, previousToken: token });
  assert.equal(svc.size(), 1);
  await svc.advance("initial", 10800 + 1800);
  assert.equal(svc.pushed.at(-1).token, second);
  assert.equal(svc.pushed.at(-1).state.status, "expired");
  assert.equal(svc.pushed.at(-1).event, "end");
  assert.equal(svc.size(), 0);
});
test("terminal evidence survives a transient APNs failure", async (t) => {
  const svc = setup(t);
  await svc.handle(register, { token, link });
  await svc.advance("terminal", 30, { status: 503 });
  assert.equal(svc.size(), 1);
  await svc.advance("missing");
  assert.equal(svc.pushed.at(-1).state.status, "ended");
  assert.equal(svc.pushed.at(-1).event, "end");
  assert.equal(svc.size(), 0);
});
test("APNs unregistration deletes the subscription", async (t) => {
  const svc = setup(t);
  await svc.handle(register, { token, link });
  await svc.advance("initial", 30, { status: 410 });
  assert.equal(svc.size(), 0);
});

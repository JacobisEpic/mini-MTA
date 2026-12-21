import assert from "node:assert/strict";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import { generateKeyPairSync, verify } from "node:crypto";
import { createAPNs } from "./apns.js";

const env = {
  APNS_ENV: "sandbox",
  APNS_TEAM_ID: "TESTTEAM01",
  APNS_KEY_ID: "MOCKKEY123",
  APNS_KEY_PATH: "fixture-key.p8",
  APNS_BUNDLE_ID: "test.example.MiniMTA",
};
const { publicKey, privateKey } = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
});
const read = () => privateKey.export({ format: "pem", type: "pkcs8" });
const token = "12AB".repeat(32);
const now = 1_800_000_000;
const state = {
  status: "active",
  head: "Harlem-148 St",
  direction: "Uptown",
  next: "Times Sq",
  meetup: "72 St",
  eta: now + 450,
  stops: 2,
  updated: now - 10,
};
const update = { state, staleDate: now + 110, event: "update", now };

function harness(replies, options = {}) {
  const sessions = [],
    requests = [];
  function open(origin) {
    const client = Object.assign(new EventEmitter(), {
      origin,
      setTimeout() {},
      close() {
        client.closed = true;
      },
      destroy() {
        client.destroyed = true;
      },
      request(headers) {
        const stream = Object.assign(new EventEmitter(), {
          end(body) {
            requests.push({ headers, body: JSON.parse(body) });
            const response = replies.shift();
            if (!response) return;
            if (response instanceof Error)
              return stream.emit("error", response);
            stream.emit("response", { ":status": response.status });
            if (response.body) stream.emit("data", Buffer.from(response.body));
            stream.emit("end");
            stream.emit("close");
          },
          destroy() {
            stream.emit("close");
          },
        });
        return stream;
      },
    });
    sessions.push(client);
    return client;
  }
  return {
    send: createAPNs({ ...env, ...options }, { open, read, timeoutMs: 20 }),
    sessions,
    requests,
  };
}
test("signs an ActivityKit update and reuses provider token and HTTP/2 session", async (t) => {
  const { send, requests, sessions } = harness([
    { status: 200 },
    { status: 200 },
    { status: 200 },
  ]);
  t.mock.method(Date, "now", () => now * 1000);
  assert.deepEqual(await send(token, update), { status: 200 });
  assert.equal(sessions[0].origin, "https://api.sandbox.push.apple.com");
  const { headers, body } = requests[0];
  assert.equal(headers[":method"], "POST");
  assert.equal(headers[":path"], "/3/device/" + token);
  assert.equal(
    headers["apns-topic"],
    "test.example.MiniMTA.push-type.liveactivity",
  );
  assert.equal(headers["apns-push-type"], "liveactivity");
  assert.equal(headers["apns-priority"], "5");
  assert.equal(headers["apns-expiration"], "0");
  assert.deepEqual(body, {
    aps: {
      event: "update",
      timestamp: now,
      "content-state": state,
      "stale-date": now + 110,
    },
  });
  const [bearer, jwt] = headers.authorization.split(" ");
  assert.equal(bearer, "bearer");
  const [head, payload, signature] = jwt.split(".");
  const decode = (part) => JSON.parse(Buffer.from(part, "base64url"));
  assert.deepEqual(decode(head), { alg: "ES256", kid: env.APNS_KEY_ID });
  assert.deepEqual(decode(payload), { iss: env.APNS_TEAM_ID, iat: now });
  assert.ok(
    verify(
      "sha256",
      Buffer.from(head + "." + payload),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature, "base64url"),
    ),
  );
  await send(token, update);
  assert.equal(sessions.length, 1);
  assert.equal(requests[1].headers.authorization, headers.authorization);
  sessions[0].emit("goaway");
  Date.now.mock.mockImplementation(() => (now + 2700) * 1000);
  await send(token, update);
  assert.equal(sessions.length, 2);
  assert.notEqual(requests[2].headers.authorization, headers.authorization);
});

test("production end payload dismisses after five minutes", async () => {
  const { send, sessions, requests } = harness([{ status: 200 }], {
    APNS_ENV: "production",
  });
  const done = { ...state, status: "arrived" };
  assert.deepEqual(await send(token, { event: "end", now, state: done }), {
    status: 200,
  });
  assert.equal(sessions[0].origin, "https://api.push.apple.com");
  assert.equal(requests[0].headers["apns-priority"], "10");
  assert.deepEqual(requests[0].body, {
    aps: {
      event: "end",
      timestamp: now,
      "content-state": done,
      "dismissal-date": now + 300,
    },
  });
});

test("rejects invalid configuration and bad payloads before sending", async () => {
  assert.throws(
    () => createAPNs({ ...env, APNS_ENV: "typo" }, { read }),
    /configuration/,
  );
  assert.throws(
    () =>
      createAPNs(env, {
        read: () => {
          throw new Error(token);
        },
      }),
    /^Error: Could not load APNs P-256 signing key$/,
  );
  const { send, sessions } = harness([]);
  for (const bad of [
    "",
    token + "a",
    token + "/x",
    "00".repeat(513),
    "ef".repeat(31),
  ]) {
    assert.equal((await send(bad, update)).reason, "BadDeviceToken");
  }
  assert.equal(
    (await send(token, { ...update, state: { head: "🚆".repeat(1024) } }))
      .status,
    413,
  );
  assert.equal((await send(token, { ...update, event: "start" })).status, 400);
  assert.equal(
    (await send(token, { ...update, staleDate: undefined })).status,
    400,
  );
  assert.equal(sessions.length, 0);
});

test("APNs errors retain actionable reasons and redact all other diagnostics", async () => {
  const { send } = harness([
    {
      status: 410,
      body: JSON.stringify({ reason: "Unregistered", timestamp: now }),
    },
    { status: 500, body: JSON.stringify({ reason: token }) },
    { status: 403, body: "unexpected " + token },
    new Error(token),
    null,
  ]);
  assert.deepEqual(await send(token, update), {
    status: 410,
    reason: "Unregistered",
  });
  assert.deepEqual(await send(token, update), { status: 500 });
  assert.deepEqual(await send(token, update), { status: 403 });
  assert.deepEqual(await send(token, update), {
    status: 0,
    reason: "TransportError",
  });
  assert.deepEqual(await send(token, update), { status: 0, reason: "Timeout" });
});

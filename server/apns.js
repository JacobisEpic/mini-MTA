import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { connect } from "node:http2";

const origins = new Map([
  ["sandbox", "https://api.sandbox.push.apple.com"],
  ["production", "https://api.push.apple.com"],
]);

// Never propagate arbitrary response text, request headers or device paths.
const reasons = new Set([
  "BadCertificate",
  "BadCertificateEnvironment",
  "BadCollapseId",
  "BadDeviceToken",
  "BadExpirationDate",
  "BadMessageId",
  "BadPath",
  "BadPriority",
  "BadTopic",
  "DeviceTokenNotForTopic",
  "DuplicateHeaders",
  "ExpiredProviderToken",
  "Forbidden",
  "IdleTimeout",
  "InternalServerError",
  "InvalidProviderToken",
  "InvalidPushType",
  "MethodNotAllowed",
  "MissingDeviceToken",
  "MissingProviderToken",
  "MissingTopic",
  "PayloadEmpty",
  "PayloadTooLarge",
  "ServiceUnavailable",
  "Shutdown",
  "TooManyProviderTokenUpdates",
  "TooManyRequests",
  "TopicDisallowed",
  "Unregistered",
]);

const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

export function createAPNs(
  env = process.env,
  { open = connect, read = readFileSync, timeoutMs = 10_000 } = {},
) {
  const origin = origins.get(env.APNS_ENV);
  const team = env.APNS_TEAM_ID;
  const kid = env.APNS_KEY_ID;
  const bundle = env.APNS_BUNDLE_ID;
  if (
    !origin ||
    ![team, kid].every((id) => /^[A-Z0-9]{10}$/.test(id)) ||
    !bundle ||
    !/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(bundle) ||
    !env.APNS_KEY_PATH
  )
    throw new Error("Invalid APNs configuration");

  let key;
  try {
    key = createPrivateKey(read(env.APNS_KEY_PATH));
    if (key.asymmetricKeyDetails?.namedCurve !== "prime256v1")
      throw new Error();
  } catch {
    throw new Error("Could not load APNs P-256 signing key");
  }

  let jwt, issued;
  function authorization() {
    // APNs accepts one-hour tokens and limits how often providers rotate.
    const iat = Math.floor(Date.now() / 1000);
    if (!jwt || iat - issued >= 45 * 60 || iat < issued) {
      const input =
        encode({ alg: "ES256", kid }) + "." + encode({ iss: team, iat });
      const signature = sign("sha256", Buffer.from(input), {
        key,
        dsaEncoding: "ieee-p1363",
      });
      jwt = input + "." + signature.toString("base64url");
      issued = iat;
    }
    return "bearer " + jwt;
  }

  let session;
  function connection() {
    if (!session || session.closed || session.destroyed) {
      const client = open(origin);
      client.on("error", () => client.destroy());
      client.on("goaway", () => client.close());
      client.setTimeout(90_000, () => client.close());
      session = client;
    }
    return session;
  }

  return async function send(token, { state, staleDate, event, now }) {
    if (typeof token !== "string" || !/^(?:[a-f\d]{2}){32,512}$/i.test(token))
      return { status: 400, reason: "BadDeviceToken" };
    if (
      !["update", "end"].includes(event) ||
      !Number.isSafeInteger(now) ||
      (event === "update" && !Number.isSafeInteger(staleDate)) ||
      !state ||
      typeof state !== "object" ||
      Array.isArray(state)
    )
      return { status: 400, reason: "InvalidPayload" };
    const ending = event === "end";
    const body = JSON.stringify({
      aps: {
        timestamp: now,
        event,
        "content-state": state,
        ...(ending
          ? { "dismissal-date": now + 300 }
          : { "stale-date": staleDate }),
      },
    });
    if (Buffer.byteLength(body) > 4096)
      return { status: 413, reason: "PayloadTooLarge" };

    return new Promise((resolve) => {
      let client,
        stream,
        status,
        response = "";
      const finish = (result) => {
        clearTimeout(deadline);
        resolve(result);
      };
      const fail = () => finish({ status: 0, reason: "TransportError" });
      const deadline = setTimeout(() => {
        finish({ status: 0, reason: "Timeout" });
        stream?.destroy();
        if (client?.connecting) client.destroy();
      }, timeoutMs);
      try {
        client = connection();
        stream = client.request({
          ":method": "POST",
          ":path": "/3/device/" + token,
          authorization: authorization(),
          "apns-topic": bundle + ".push-type.liveactivity",
          "apns-push-type": "liveactivity",
          "apns-priority": ending ? "10" : "5",
          "apns-expiration": "0",
          "content-type": "application/json",
        });
        stream.on("error", fail);
        stream.once("response", (headers) => {
          status = headers[":status"];
        });
        stream.on("data", (chunk) => {
          if (response.length < 4096) response += chunk;
        });
        stream.once("end", () => {
          if (!status) return fail();
          if (status === 200) return finish({ status });
          let reason;
          try {
            reason = JSON.parse(response).reason;
          } catch {
            /* No diagnostic body */
          }
          finish(reasons.has(reason) ? { status, reason } : { status });
        });
        stream.once("close", fail);
        stream.end(body);
      } catch {
        fail();
      }
    });
  };
}

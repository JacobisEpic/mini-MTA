# Follow on Lock Screen

The iOS 17+ companion follows a public train run. It cannot tell whether a friend is aboard. Safari cannot install the companion or create a Live Activity. This source requires a signed app and an HTTPS update service. No App Store release, App Clip or hosted service is included.

## Try it on a signed iPhone

1. Open a MiniMTA **Watch my train** link in iPhone Safari. For the web handoff, use a build of the website containing this change. Choose **Follow on Lock Screen** and **Open MiniMTA app**, or paste the HTTPS link directly into the installed companion.
2. Confirm the train, date-specific link and optional meetup, then choose **Follow on Lock Screen**. The app requests one Live Activity at a time, with updates delivered through APNs. Allow Live Activities in iPhone Settings.
3. Check the Lock Screen and, on a compatible phone, Dynamic Island. Tap to reopen the companion. Compare the next stop, estimated Eastern time and freshness with the web view. If a push is delayed, iOS can mark the activity stale. The display then hides the ETA.
4. Choose **Stop following** to end immediately. A confirmed stop at the meetup or terminal also ends tracking. A missing train, a skipped meetup or an elapsed ETA cannot confirm arrival. The service expires a watch after four hours.

The app and service use the existing HTTPS watch path on jacobisepic.github.io. The optional minimta://watch handoff preserves the encoded query. Custom URL schemes do not prove app ownership. Only public train fields travel through this scheme. For a future verified Universal Link, use a domain that can serve an Apple association file and configure Associated Domains.

## Build

Use a Mac with Xcode 16 or newer and XcodeGen. From the repository root run

```sh
brew install xcodegen
sh ios/check.sh
open ios/MiniMTA.xcodeproj
```

The script generates the project and performs an unsigned simulator build. The simulator build does not establish delivery. For on-device testing use your own Apple Developer team for both targets. Replace MINIMTA_BUNDLE_ID in ios/project.yml with an app identifier registered to your team. The widget uses its .TrainWidget suffix. Set MINIMTA_SERVICE_URL there to the HTTPS origin of the service below, then regenerate the project. Enable Push Notifications for the app identifier and verify that the provisioning profile includes the aps-environment entitlement. Debug uses development signing. Release and TestFlight use production. The service URL is intentionally blank by default. The app explains this if opened before configuration.

## Update service

Use Node 24 and a single always-on process. From a private checkout run npm ci. Keep the Apple .p8 file outside the checkout, restrict it to the service account, and use an encrypted persistent disk for the subscription database. Provide settings through your host's secret manager. Example shell configuration for development

```sh
export APNS_TEAM_ID=YOURTEAMID
export APNS_KEY_ID=YOURKEYID1
export APNS_KEY_PATH=/private/keys/AuthKey.p8
export APNS_BUNDLE_ID=com.example.MiniMTA
export APNS_ENV=sandbox
export MINIMTA_DB=/private/minimta/watches.sqlite
npm run activity
```

APNS_BUNDLE_ID is the app ID without the team prefix or extension suffix. For a production-signed build set APNS_ENV to production and use a separate database. Keep the MTA feed files and public/Weekday.json.gz in the checkout. The Node process binds to 127.0.0.1 on PORT (default 8787). Front it with an HTTPS reverse proxy with per-client rate limits and no request-body logging. Expose only the three JSON POST endpoints. The web app remains static and does not require the service.

| Path | Request | Response |
| --- | --- | --- |
| /v1/preview | link | state and staleDate |
| /v1/subscribe | link, token, optional previousToken | ok |
| /v1/unsubscribe | token | ok |

The token is a private ActivityKit capability. Never put it in a URL. No account, location, friend name, contacts or general device push token are needed. SQLite retains the token, canonical watch link, expiry, last delivery time and display data for deduplication and end retries. The service deletes subscriptions on unsubscribe, invalid tokens or successful final delivery. Failed final deliveries are discarded at the first running sweep after four hours plus five minutes. Offline servers clean up when restarted. Do not back up this ephemeral database.

One feed cache serves all subscriptions. Every 30 seconds while watches exist, the service checks for changes. Routine updates use priority 5 and terminal events priority 10. Apple may coalesce, throttle or drop updates. A recently expired feed is not GPS evidence. APNs acceptance cannot guarantee device delivery. The service is capped at 500 subscriptions and 600 requests per minute. It relies on token possession, without app attestation. Add abuse monitoring and App Attest before opening registrations at scale.

## Verification

Run npm test on Node 24. The server checks use synthetic GTFS-realtime data, loopback HTTP, SQLite, temporary signing keys and a mock APNs transport. After npm run build serve dist on port 3013 and run node ios.browser.mjs. This checks the handoff in Chromium with a Safari user agent. Physical device and Apple sandbox checks remain necessary before distribution.

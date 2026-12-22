# MiniMTA

**[Open MiniMTA Live](https://jacobisepic.github.io/mini-MTA/)**

An interactive model of the NYC Subway across Manhattan, Brooklyn, Queens and the Bronx. Opens in Live mode using direct HTTPS requests to the seven MTA NYC Subway GTFS-Realtime feeds. No proxy, account or API key is required. Choose a weekday, Saturday or Sunday replay in Filters → Data to use only the bundled schedules. Replay starts at 8:12 AM New York time.

## Watch my train

MiniMTA opens on Manhattan. In Live mode tap **Watch my train**, search for a station, choose a direction and tap the departure you want. **Show all departures** reveals trains beyond the first three per direction. You can also tap a train directly. Confirm the destination and time, then tap **This is my train**. The map follows that run and frames up to three stop labels, including a selected downstream meetup. The list stays readable if the map has too little space for all labels. The optional meetup picker covers all listed downstream stations, including ones beyond that frame.

**Share link** opens the system share sheet when available. Otherwise MiniMTA copies the link or displays it for manual selection. Recipients need a browser and an internet connection. The link is public to anyone who has it and may appear in browser history and hosting logs. It contains a train identity and optional station, never a phone location, account or feedback. Closing the watch returns to the map. Schedule replays do not produce live links.

### Directions

In Live mode tap **Directions**. Fill From and To in either order. Choose a subway station, a curated landmark or neighborhood, or type a numbered street address and tap **Look up address**. Only that explicit lookup sends the query to [NYC Planning GeoSearch](https://geosearch.planninglabs.nyc/) (NYC PAD via Pelias). Common apartment markers such as Apt 4B, #4B or Unit 4B are removed. Review the displayed query before sending. Choose a matching building and verify its borough. **Use my location** requests one browser position only on demand. Only station IDs, line and an opaque revision are stored in the Directions history entry. Endpoint labels and distances stay in page memory. Shared URLs contain only the selected run and optional meetup station.

Food business names and categories are searched locally in a compressed snapshot of [NYC DOHMH Restaurant Inspection Results](https://data.cityofnewyork.us/d/43nn-pn8j), built with python3 prepare_venues.py. Listings can be missing, closed or out of date. Category results are sorted near the other endpoint’s subway stop, defaulting to Midtown. Run node venues.browser.mjs with the preview to test a simulated location and train reports.

Tap a line to preview its nearby station pair and **See departures** to select a specific run. Trip details contains upcoming stops, walking advice and, for recipients, feedback.

The picker searches up to ten station points per place within 1.2 km. It prefers the shortest combined straight-line distance with typical direct service, otherwise showing the closest stops. Tap either selected place to pick a different station. Distances use representative points and the map projection. They do not account for entrances, water, street routes or time to walk to the train. To exercise the public address lookup at 390px, run `node places.browser.mjs` against the preview on port 3013.

### Find trains to a stop

In Live mode choose your origin on the map or through **Watch my train**. At Times Square, choose the platform group first. Tap **Find trains to a stop** and search for the destination. Compare departures, stops and estimated arrivals, choose a line or reverse the trip. If a later train has the earliest listed arrival, its row says **Arrives first**. Tap a departure to watch that exact train with the destination already set as the meetup. Closing the watch returns to the comparison. The shared link opens just the selected train and meetup.

This is a single-seat trip comparison. It does not plan transfers. The search suggests typical direct lines using the bundled weekday stop sequences, even offline. A selectable departure requires a fresh assigned run, an upcoming boarding time and a later call at the requested station on the same run. Skipped stops, matching route colors and trains going the other way cannot qualify. A missing arrival time stays unavailable. The list can be incomplete during diversions and outages.

The map previews the first listed departure. When the reported sequence differs from the usual service, the map can show an **Estimated track** only if a bundled pattern serves those exact platforms in order and all matching shared shapes agree. Otherwise it shows stops alone. With no live match a typical route is labeled separately. Live departures are never synthesized from the schedule.

### Meeting someone

Open the shared URL in Safari or another browser. A meetup shows the remaining stops and estimated arrival. Under **When should I leave?**, choose your walk to the platform. The estimate subtracts that duration from the latest arrival and rounds down without a safety buffer. It updates while the page is open. Walking time stays in the page and is cleared when the meetup changes. No location permission is requested.

Safari’s **Add to Home Screen** creates a shortcut only. The [native companion prototype](ios/README.md) remains separate from the public website. Use Node 24 for the full test suite.

### Link and data contract

Example fixture link for a local build

`/?watch=141000_3..N01R&date=20261218&route=3&meet=123`

The fixture is synthetic and will not resolve on the live network. Links preserve the app's hosting path. The opaque GTFS realtime trip ID and the MTA service date form the key. The route must also agree. Date never rolls forward with the phone clock. The optional meetup is a parent station ID. There is no server-side lookup, redirect or replacement by another train.

Each fresh snapshot indexes assigned vehicles and trip updates. Its departures reference an exact run key. The run exposes the original ID, service date, route, platform direction, reported stop, vehicle and feed timestamps, and downstream stops with arrival times in epoch seconds or null. Duplicate descriptors and route conflicts cannot select a train. A missing ID or date cannot create a watch. A dropped run can recover on a later report with the same identity. Missing and stale states suppress the train and ETAs. **Trip ended** requires a fresh stopped vehicle at a matching pattern endpoint with arrival evidence and no later listed stop or future departure. The app remembers that observation only in the open view. A link opened later may simply show that the train is missing.

The watch shows the age of the older of the feed and vehicle reports. It can draw a reported stop or an estimated position on a confirmed track leg. An unlocated train uses the reported station as a reference. This is not GPS. Diversions can cause a route trace to stop early. Downstream stops and ETAs can change as MTA reports arrive. If a meetup disappears from the list, the link keeps the original station and reports the loss of the ETA.

Optional feedback counts stay in the current browser. Notes are only available for manual copying. [Private feedback scope](FEEDBACK.md) covers storage, deletion and the simplest option for a future cross-device study.

### Review and test

Use the production build locally. From the repo root run

```sh
npm ci
npm test
npm run build
python3 -m http.server 3013 --bind 127.0.0.1 --directory dist
```

In a second terminal run

```sh
node watch.browser.mjs
node direct.browser.mjs
node watch.live.mjs
node direct.live.mjs
```

These scripts use 390 × 844 touch Chromium. Set CHROMIUM to the browser executable if it differs from /usr/bin/chromium. The first uses generated GTFS-realtime protobuf responses, a controlled clock and a mock native share receiver. It checks the second of two uptown ③ trains at Times Square, meetup at 72 St, a separate browser context, ETA changes across midnight, staleness, loss, recovery, ID reuse on a new service day, ambiguity and terminal confirmation. The direct trip fixture also checks automatic meetup selection, reversing the trip, filtering and returning to the origin card. The two live scripts are optional. The live direct check needs an uptown ③ serving both Times Square and 72 St. The live watch check needs all seven feeds, at least two same-direction ③ trains at Times Square and two downstream stops. It pauses the map while selecting, resumes on watch, opens the address in a new browser context and waits for a newer real feed timestamp with the same key. Network or service conditions can change the result.

## Run

Use Node 22.12+ or Node 24, npm and a WebGL 2 browser with DecompressionStream support.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Use npm test for data and interpolation checks. Run node check.js with Vite on port 5173 and Chromium at /usr/bin/chromium for the Linux browser smoke test. It saves desktop and mobile captures in /tmp. For more coverage, serve dist on port 3000 and run node filters.test.mjs, node touch.test.mjs, node badges.test.mjs, node station.browser.mjs, node gestures.browser.mjs and node network.js. The .mjs checks also accept a TEST_URL override. Run npm run build and serve dist/ at the root of a static web server with HTTP compression enabled.

## Explore

Manhattan opens upright. Open Filters to choose a line, toggle Underground or Train labels, or enable Landmarks and jump to a point of interest. In the same panel, tap the folded map to frame the entire system. Selecting a line frames its stations. Drag to pan. Pinch, scroll or use + and − to zoom. Twist two fingers to rotate around their midpoint. Slide two fingers together up to tilt toward the skyline or down for an overhead view. On desktop, right-drag horizontally or vertically, or focus the map and use the arrow keys. Returning to the upright bearing or flat view requests a short vibration on supported browsers with reduced motion off. Safari on iPhone does not expose the Vibration API. The four corners reset the camera and clear the line filter. Tap a train’s roof for its destination and estimated next stop, a station dot for upcoming trains grouped by direction or a line in search to isolate a service. Route letters and numbers stay upright on the roofs as you rotate. Zoom in to reveal labels hidden by crowding or scale. Search with / and close with Escape. Switch to Underground to remove buildings. Pause Live to freeze the current snapshot and resume to fetch a fresh one. Playback speed controls are available for schedule replays.

## Live data

The clock shows New York time. Live · MTA means all seven feed headers are current. Partial shows how many feeds are current. Offline means none remain usable. The app retries every 30 seconds after a request cycle finishes and stops polling while paused or hidden. Each cycle transfers about 0.7 MB in the tested afternoon sample, varying with service. A failed feed can reuse its last response for up to 120 seconds from the feed timestamp. Vehicle reports expire after 180 seconds. The device clock must be accurate.

[NYCT GTFS-Realtime](https://www.mta.info/developers) is decoded in the browser using pbf. The base endpoint is https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs and the other endpoints append -ace, -bdfm, -g, -jz, -l and -nqrw. No credentials are sent. MiniMTA is an independent visualization.

realtime.js joins vehicle reports with trip updates by service date and trip ID, checking route agreement. Only assigned vehicles with a fresh report and a matching stop are included. Stop times after the reported stop supply station predictions. A vehicle's next stops and destination determine which bundled weekday track shape to use. The static network represents regular service, so unusual routings can be incomplete. During a dwell the icon stays at the stop. Between stops the app uses adjacent stops, a timed departure or recent platform observation, and a later arrival to estimate distance along the segment. Unmatched segments stay at the reported stop. Trains do not advance past the next predicted stop without another report. Live mode never fills gaps with replay trains. Station lists can omit unassigned or unmatched trips.

Run node live.test.mjs with dist served at port 3000 to check two rounds of feed requests, station predictions and pause/resume in Chromium. The live smoke test needs internet access and all seven feeds available.

## Sources and update procedure

- [MTA NYCT subway static GTFS](https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip) from the [MTA developer resources](https://www.mta.info/developers). The bundled calendar spans November 1, 2026 through May 15, 2027. Contains 8,349 weekday, 6,090 Saturday and 5,530 Sunday trips, 475 parent stop IDs and 28 weekday route IDs including express variants and three shuttles. Excludes the separate Staten Island Railway. Parent IDs can represent separate platforms in one transfer complex.
- [MTA Subway Stations](https://data.ny.gov/d/39hk-dx4f) via NY Open Data. Platform suffixes select the north or south direction label. At 34 St–Hudson Yards, departing 7 trains use Queens because the station table lists Last Stop on the departure side. Each group initially shows up to three upcoming trains.
- [NYC borough boundaries GeoJSON](https://github.com/dwillis/nyc-maps/blob/master/boroughs.geojson) via dwillis/nyc-maps. Includes four boroughs with subway service. This is a simplified historical shoreline.
- Unofficial project. Check the [MTA data terms](https://www.mta.info/developers) before public distribution. Manrope via Fontsource and icons via Lucide.

To rebuild the included JSON using Python 3.10+ with the standard library, run from the project directory

```sh
curl -fL https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip -o /tmp/subway.zip
curl -fL https://raw.githubusercontent.com/dwillis/nyc-maps/master/boroughs.geojson -o /tmp/boroughs.json
curl -fL 'https://data.ny.gov/resource/39hk-dx4f.csv?$limit=1000' -o /tmp/station-meta.csv
for day in Weekday Saturday Sunday; do python3 prepare.py /tmp/subway.zip /tmp/boroughs.json "$day"; done
python3 prepare_directions.py /tmp/subway.zip /tmp/station-meta.csv
npm test
```

Verify the downloaded calendar, column order, Weekday service ID, route colors and station counts on refresh. Update the About text and test expectations when the feed changes.

## Design and tradeoffs

prepare.py projects coordinates onto a rotated local grid in roughly 100 m units. It joins trips, shapes and stop times, selects the requested service day, snaps matching vertices to station coordinates and deduplicates service patterns. transit.js computes cumulative distance along each polyline and interpolates between scheduled departure and arrival, including service times beyond midnight. Single-stop visits only supply timetable entries. The day loops without holiday exceptions.

Selecting a line shows its most frequent scheduled stopping pattern and lists other stops separately. The three pairs of identically named, co-located platform IDs share departures, giving 472 distinct locations. Times Sq-42 St has a single search entry with four line groups. Selecting a group shows its own platform location and departures and clears any single-line filter. Opening Filters temporarily hides the card. A line filter persists until you select All lines, reset the view, choose a landmark or open an unrelated station.

main.js uses an orthographic Three.js camera and draws the network over scenery for readability. Underground is a cutaway diagram with a steeper camera. At overview scales, station dots take priority over trains and closely spaced cars are hidden from both the map and hit testing. Zooming in restores the full fleet. Shared tracks, trains and station markers can still overlap. Filter a line or zoom in to separate them. city.js uses seeded procedural scenery, instanced geometry and cached shadows. The renderer caps pixel density and skips unchanged paused frames. Only the selected day loads, under 750 KB compressed. Changing days resets the view and replay. Software WebGL may run slowly, especially at high resolutions.

The map does not show GPS locations, service alerts, passenger counts or exact tunnel depths. The replay assumes constant speed along each segment. Buildings, landmark proportions, vegetation, ferries and bridge geometry are illustrative. Use official MTA information for travel.

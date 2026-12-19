# MiniMTA

**[Open MiniMTA Live](https://jacobisepic.github.io/mini-MTA/)**

An interactive model of the NYC Subway across Manhattan, Brooklyn, Queens and the Bronx. Opens in Live mode using direct HTTPS requests to the seven MTA NYC Subway GTFS-Realtime feeds. No proxy, account or API key is required. Choose a weekday, Saturday or Sunday replay in Filters → Data to use only the bundled schedules. Replay starts at 8:12 AM New York time.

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

realtime.js joins vehicle reports with trip updates by service date, route and trip ID. Only assigned vehicles with a fresh report and a matching stop are included. Stop times after the reported stop supply station predictions. A vehicle's next stops and destination determine which bundled weekday track shape to use. The static network represents regular service, so unusual routings can be incomplete. During a dwell the icon stays at the stop. Between stops the app estimates distance along a segment from predictions, using a scheduled travel duration when the prior departure is missing. Unmatched segments stay at the reported stop. Trains do not advance past the next predicted stop without another report. Live mode never fills gaps with replay trains. Station lists can omit unassigned or unmatched trips.

Run node live.test.mjs with dist served at port 3000 to check two rounds of feed requests, station predictions and pause/resume in Chromium. The live smoke test needs internet access and all seven feeds available.

## Sources and update procedure

- [MTA NYCT subway static GTFS](https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip) from the [MTA developer resources](https://www.mta.info/developers). The bundled calendar spans November 1, 2026 through May 15, 2027. Contains 8,349 weekday, 6,090 Saturday and 5,530 Sunday trips, 475 parent stop IDs and 28 weekday route IDs including express variants and three shuttles. Excludes the separate Staten Island Railway. Parent IDs can represent separate platforms in one transfer complex.
- [MTA Subway Stations](https://data.ny.gov/d/39hk-dx4f) via NY Open Data. Platform suffixes select the north or south direction label. At 34 St–Hudson Yards, departing 7 trains use Queens because the station table lists Last Stop on the departure side. Each group shows up to three upcoming trains.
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

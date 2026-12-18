# MiniMTA

An interactive model of the NYC Subway across Manhattan, Brooklyn, Queens and the Bronx. Choose a weekday, Saturday or Sunday replay in Filters. Opens at 8:12 AM New York time. All data is served locally. No account, runtime API, AI service or backend required.

## Run

Use Node 22.12+ or Node 24, npm and a WebGL 2 browser with DecompressionStream support.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Use npm test for data and interpolation checks. Run node check.js with Vite on port 5173 and Chromium at /usr/bin/chromium for the Linux browser smoke test. It saves desktop and mobile captures in /tmp. For more coverage, serve dist on port 3000 and run node filters.test.mjs, node touch.test.mjs, node badges.test.mjs and node network.js. The .mjs checks also accept a TEST_URL override. Run npm run build and serve dist/ at the root of a static web server with HTTP compression enabled.

## Explore

Manhattan opens upright. Open Filters to choose a line, toggle Underground or Train labels, or enable Landmarks and jump to a point of interest. In the same panel, tap the folded map to frame the entire system. Selecting a line frames its stations. Drag to pan. Pinch, scroll or use + and − to zoom. Right-drag or use the curved arrows to rotate. The four corners reset the camera and clear the line filter. Tap a train or its moving route badge for its destination and estimated next stop, a station dot for scheduled departures or a line in search to isolate a service. Zoom in to reveal overlapping badges. Search with / and close with Escape. Switch to Underground to remove buildings. Pause or cycle through 1×, 5×, 15× and 60× playback.

## Sources and update procedure

- [MTA NYCT subway static GTFS](https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip) from the [MTA developer resources](https://www.mta.info/developers). The bundled calendar spans November 1, 2026 through May 15, 2027. Contains 8,349 weekday, 6,090 Saturday and 5,530 Sunday trips, 475 parent stop IDs and 28 weekday route IDs including express variants and three shuttles. Excludes the separate Staten Island Railway. Parent IDs can represent separate platforms in one transfer complex.
- [NYC borough boundaries GeoJSON](https://github.com/dwillis/nyc-maps/blob/master/boroughs.geojson) via dwillis/nyc-maps. Includes four boroughs with subway service. This is a simplified historical shoreline.
- Unofficial project. Check the [MTA data terms](https://www.mta.info/developers) before public distribution. Manrope via Fontsource and icons via Lucide.

To rebuild the included JSON using Python 3.10+ with the standard library, run from the project directory

```sh
curl -fL https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip -o /tmp/subway.zip
curl -fL https://raw.githubusercontent.com/dwillis/nyc-maps/master/boroughs.geojson -o /tmp/boroughs.json
for day in Weekday Saturday Sunday; do python3 prepare.py /tmp/subway.zip /tmp/boroughs.json "$day"; done
npm test
```

Verify the downloaded calendar, column order, Weekday service ID, route colors and station counts on refresh. Update the About text and test expectations when the feed changes.

## Design and tradeoffs

prepare.py projects coordinates onto a rotated local grid in roughly 100 m units. It joins trips, shapes and stop times, selects the requested service day, snaps matching vertices to station coordinates and deduplicates service patterns. transit.js computes cumulative distance along each polyline and interpolates between scheduled departure and arrival, including service times beyond midnight. Single-stop visits only supply timetable entries. The day loops without holiday exceptions.

Selecting a line shows its most frequent scheduled stopping pattern and lists other stops separately. The three pairs of identically named, co-located platform IDs share departures, giving 472 distinct locations. A line filter persists until you select All lines, reset the view, choose a landmark or open an unrelated station.

main.js uses an orthographic Three.js camera and draws the network over scenery for readability. Underground is a cutaway diagram with a steeper camera. Shared tracks, trains and station markers can overlap. Filter a line or zoom in to separate them. city.js uses seeded procedural scenery, instanced geometry and cached shadows. The renderer caps pixel density and skips unchanged paused frames. Only the selected day loads, under 750 KB compressed. Changing days resets the view and replay. Software WebGL may run slowly, especially at high resolutions.

No live positions, alerts, delays, passenger counts or exact tunnel depths are provided. The replay assumes constant speed along each segment. Buildings, landmark proportions, vegetation, ferries and bridge geometry are illustrative. Use official MTA information for travel.

# Progress

Last updated: 2027-01-01

## Where it stands

The spec's milestones M0 to M7 are built and on `main`, with one gap (sign-in
does not gate the console, see below). That covers the fleet registry and
`PositionPing` ingest contract, the live Mapbox map over SSE, delivery intake
with geocoding, Optimization v1 routing with persisted legs and ETAs, the
simulation worker, the dispatch console, the `DispatchEvent` audit trail, a
seed dataset and CI against a Postgres service. Nearest-depot fleet dispatch
(`POST /api/dispatch/fleet`, the "Dispatch fleet" button) sits on top of that.

The milestone table in `spec.md` still shows every row as "Not started". This
file is the current record.

## Tests

`npm test` runs 173 tests in 49 files. Without `MAPBOX_TOKEN`, 6 live-Mapbox
tests in 5 files are skipped, which is how CI runs unless the secret is set.
Integration tests need Postgres (see the README) and run one file at a time.

## Known issues

- **Optimizing a van that is already on the road drops its en-route stops.**
  `optimizeRouteForVehicle` (`src/routing/routes/routes.ts`) only picks up
  `assigned` stops and replaces the van's route, so stops already `en_route`
  lose their route leg and are never delivered, and the van starts again from
  its depot. Found by reading the code; there is no test for it yet. The fix
  needs a design choice: refuse to re-optimize mid-route, or re-optimize from
  the van's current position.
- **The console and API routes are not behind sign-in.** Auth.js, the Google
  provider and `/signin` are set up, but no page or route checks the session.
  The spec says Google auth gates the console.
- **Route geometry is fixed when a route is optimized.** Taking a stop off a
  moving van no longer corrupts its status (fixed 2026-10-06), but the van
  still drives its old line past that stop until the route is re-optimized,
  which runs into the first issue.

## Recently done

- 2027-01-01: the dashboard loads without `NEXT_PUBLIC_MAPBOX_TOKEN`. Mapbox
  GL used to throw "An API access token is required" while `FleetMap` built
  the map, which took the whole page down ("This page couldn't load"), the
  dispatch panel included. `FleetMap` now checks the token first and shows
  "Map unavailable: NEXT_PUBLIC_MAPBOX_TOKEN is not set. The dispatch panel
  still works." in the map's place; any other error mapbox-gl throws while
  building the map (no WebGL, for example) is shown the same way
  (`src/console/map/availability.ts`). Checked in a browser against
  production builds of `main` (page fails) and the fix (panel works). 7 new
  tests, including the repo's first component test (`FleetMap.test.tsx`, in
  jsdom), which fails on the old component.

- 2026-12-30: the console's Add delivery box sends a time window and time on
  site, and waybill tickets show them. The box has "Window from" and "to"
  clock times (read as today in the browser's time zone) and minutes on site;
  `buildIntakeBody` (`src/console/dispatch/intake-form.ts`) turns them into
  the `timeWindowStart`, `timeWindowEnd` and `serviceDuration` that
  `POST /api/deliveries` takes, and refuses a window that ends before it
  starts or minutes that are not a whole number from 0 to 1440. The box used
  to ignore the route's answer, so a stop Mapbox could not geocode vanished
  without a word; the reason now shows under the box ("Could not geocode
  address") and the fields keep what was typed. The dispatch board
  (`src/dispatch/board.ts`) returns each stop's window and service time, and
  tickets show them under the address ("09:00 to 12:00 · 15 min on site").
  22 new tests (19 unit, 3 against Postgres, including one that posts the
  form's body to the real route and reads the stop back off the board).

- 2026-12-26: route ETAs count service time. `persistRoute`
  (`src/routing/routes/routes.ts`) used to add up drive time only, so a stop
  that takes 15 minutes to hand over made no difference to the ETAs of the
  stops after it. Each leg's ETA now comes from `stopEtas`
  (`src/routing/routes/etas.ts`): stop i is reached after the drive time of
  legs 0 to i plus the `serviceDuration` of every stop before it. A stop's own
  service time does not move its own ETA, the leg back to the depot is
  ignored, and a route with no service times gets the same ETAs as before.
  7 new tests (6 unit, 1 against Postgres that fails on the old code). Two
  limits stay: a van that would arrive before a stop's window opens is not
  held back, and the simulator does not wait at stops, so a simulated van
  reaches later stops before their ETA.

- 2026-12-25: delivery intake takes the spec's optional time window and
  service duration. The `Delivery` table always had `serviceDuration`,
  `timeWindowStart` and `timeWindowEnd`, but `POST /api/deliveries` only read
  the address, so every stop was stored with no window and 0 seconds of
  service. The route now validates and stores all three
  (`src/deliveries/orders/intake.ts`), answers 400 with the reason for a bad
  value (a window that ends before it starts, a negative or fractional
  duration, a date without a time zone) and returns them in the delivery it
  creates. 27 new tests, including a route test that runs in CI without a
  Mapbox token.

- 2026-12-21: fleet dispatch names the vans it could not route. If Mapbox
  fails for a van, `dispatchFleet` still carries on with the others and that
  van's stops stay assigned without a route, but `POST /api/dispatch/fleet`
  now lists the van in `unrouted` (`vehicleId`, `label` and the optimizer's
  reason), and the console shows a line under "Dispatch fleet", for example
  "Dispatched 3 stops across 3 vans. Not routed: Van 1 · City (Route
  optimizer failed: Mapbox answered HTTP 401 (Not Authorized - Invalid
  Token)). Press Optimize on it to retry." The console logic is in
  `src/console/dispatch/fleet-answer.ts`. 12 new tests.

- 2026-12-14: the console's Optimize button shows the answer under the van:
  "Optimizing…" while the request runs (the button is disabled), "Route
  optimized" on success, and the API's reason on failure ("No depot or no
  assigned deliveries", "Vehicle <id> not found", or the 502's `Route
  optimizer failed: ...`). A non-JSON error page or an unreachable server
  gets a plain fallback line. The logic is in
  `src/console/dispatch/optimize-answer.ts`. 10 new tests.

- 2026-12-11: a failed Mapbox optimizer call on `POST /api/vehicles/:id/optimize`
  answers 502 with the reason (`Route optimizer failed: Mapbox answered HTTP
  401 (Not Authorized - Invalid Token)`, `... Mapbox returned no trip
  (NoTrips: ...)`, `... could not reach Mapbox (...)`) instead of 409 "No
  depot or no assigned deliveries". `optimizeTrip` throws `OptimizerError`
  instead of returning null; the van's current route is left as it was.
  `dispatchFleet` catches it per van so the other vans are still routed.
  9 new tests.

- 2026-12-10: optimizing a vehicle id that does not exist answers 404
  `Vehicle <id> not found` on `POST /api/vehicles/:id/optimize` instead of
  409 "No depot or no assigned deliveries". `optimizeRouteForVehicle` throws
  `VehicleNotFoundError` for it, as assign and ingest do; a vehicle with no
  depot or no assigned stops still answers 409. 4 new tests.

- 2026-11-09: a position ping for a vehicle id that does not exist answers
  404 `Vehicle <id> not found` on `POST /api/ingest` instead of a 500. The
  ping is not stored, no vehicle moves and no notification goes out.
  `ingestPing` turns the foreign-key error on its insert into a
  `VehicleNotFoundError`, which now lives in `src/fleet/registry/vehicles.ts`
  (assign uses the same one). 2 new tests.

- 2026-11-08: assigning a stop to a vehicle id that does not exist answers 404
  `Vehicle <id> not found` instead of a 500, and leaves the stop as it was
  with no audit event. `assignDelivery` turns the foreign-key error on its
  UPDATE into a `VehicleNotFoundError`. 4 new tests.

- 2026-10-06: the simulator only delivers stops that still belong to the van,
  departure only marks the route's own stops en route, and delivered or failed
  stops can't be unassigned or reassigned (409 from the API, no Unassign
  button in the console). 11 new tests.

## Next

1. Let the simulator wait at each stop for its service time, so simulated vans
   keep to their ETAs.
2. Decide how re-optimizing a moving van should work, then fix the first known
   issue with a test.
3. Gate the dashboard and the dispatch API routes behind sign-in.
4. Stretch goals in `spec.md`. Fleet-wide VRP on Optimization v2 was tried
   earlier and the Mapbox account returned forbidden, so
   `assignNearest` in `src/routing/fleet/assign.ts` is the swap point for now.

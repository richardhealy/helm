# Changelog

## 2027-01-01

### Fixed

- The dashboard no longer breaks when `NEXT_PUBLIC_MAPBOX_TOKEN` is not set.
  Mapbox GL threw "An API access token is required" while `FleetMap` built
  the map, and the error took the whole page down, dispatch panel included
  ("This page couldn't load"). `FleetMap` now checks the token before building
  the map and, without one, shows "Map unavailable: NEXT_PUBLIC_MAPBOX_TOKEN
  is not set. The dispatch panel still works." in the map's place. If
  mapbox-gl throws while building the map for another reason (no WebGL, for
  example), its message is shown the same way.

### Added

- `src/console/map/availability.ts` (`missingTokenReason`, `mapErrorReason`)
  with unit tests, and the first component test in the repo:
  `src/console/map/FleetMap.test.tsx` mounts `FleetMap` in jsdom with no
  token, a blank token and a token jsdom cannot use (no WebGL). All three
  fail on the old component.

## 2026-12-30

### Added

- The console's Add delivery box takes an optional delivery window ("Window
  from" and "to" clock times, read as today in the browser's time zone) and
  minutes on site, and sends them to `POST /api/deliveries` as
  `timeWindowStart`, `timeWindowEnd` and `serviceDuration`. Before this it
  sent only the address, so a stop added from the console never had a window
  or a service time.
- Waybill tickets show a stop's window and time on site under the address,
  for example "09:00 to 12:00 · 15 min on site". The dispatch board returns
  `serviceDuration`, `timeWindowStart` and `timeWindowEnd` for unassigned
  stops and for each van's stops.
- `src/console/dispatch/intake-form.ts`: `buildIntakeBody` and
  `requestAddDelivery`, with unit tests and an integration test that posts the
  form's body to the real route and reads the stop back off the board.
- `formatWindow` and `formatServiceTime` in `src/dispatch/format.ts`.

### Fixed

- The Add delivery box ignored the route's answer, so a stop that was refused
  (an address Mapbox could not geocode, a bad window) disappeared without a
  word and the address box was cleared anyway. The reason now shows under the
  box and the fields keep what was typed until a stop is added.

## 2026-12-26

### Fixed

- Route ETAs now count each stop's service time. When a van's route was
  optimized, `persistRoute` set every stop's ETA from drive time alone, so
  the `serviceDuration` taken at intake made no difference: two stops 200 s
  and 400 s apart, the first taking 5 minutes, got ETAs of 09:03:20 and
  09:10:00 for a 09:00 start. The second now reads 09:15:00. A stop's own
  service time does not change its own ETA, and routes whose stops have no
  service time get the same ETAs as before.

### Added

- `src/routing/routes/etas.ts`: `stopEtas`, the arrival time at each stop
  from the optimizer's legs and the stops' service times, with unit tests,
  plus an integration test of `persistRoute` against Postgres.

## 2026-12-25

### Added

- `POST /api/deliveries` accepts the optional time window and service
  duration from the spec: `serviceDuration` (whole seconds, 0 to 86400,
  default 0), `timeWindowStart` and `timeWindowEnd` (ISO 8601 date-times with
  a time zone; either alone, or both with the end after the start). They are
  stored on the delivery and returned in the 201 answer and in the delivery
  summaries. Before this, the route read only the address, so the columns the
  schema already had were always empty.
- `src/deliveries/orders/intake.ts`: `parseIntake`, which validates the
  request body and names the field at fault, with unit tests and a route test
  against Postgres that stubs geocoding, so it runs in CI without a Mapbox
  token.

### Changed

- The route used to drop any field other than `address` and `bias` without a
  word, so a stop sent with `serviceDuration: -60` was stored with 0 and
  answered 201. A bad value now answers 400 with its own reason (for example
  `timeWindowEnd must be after timeWindowStart`) and nothing is stored. A
  missing or blank address still answers `address is required`.

## 2026-12-21

### Fixed

- "Dispatch fleet" now says which vans it could not route. When the Mapbox
  optimizer failed for a van, its stops were assigned but left without a
  route, and neither the API nor the console said so. `POST
  /api/dispatch/fleet` now answers with an `unrouted` list (`vehicleId`,
  `label`, `reason`), and the console shows a line under the button: how many
  stops went to how many vans, and for each van that was not routed, its
  label and the optimizer's reason, with a prompt to press Optimize on it.
  A 409 (nothing to dispatch), a non-JSON error page or an unreachable server
  get their own line. The button is disabled while the request runs.

### Added

- `src/console/dispatch/fleet-answer.ts`: `requestFleetDispatch` and
  `readFleetAnswer`, with unit tests and an integration test that runs the
  real route handler against Postgres with Mapbox answering 401.

## 2026-12-14

### Fixed

- The dispatch console's Optimize button now shows what happened under the
  van. It used to ignore the answer, so a failed optimize looked like nothing
  happened. While the request runs the line reads "Optimizing…" and the
  button is disabled; on success it reads "Route optimized"; on failure it
  shows the API's reason, for example "No depot or no assigned deliveries" or
  "Route optimizer failed: Mapbox answered HTTP 401 (Not Authorized - Invalid
  Token)". An error page that is not JSON, or a server that cannot be reached,
  gets a plain fallback line.

### Added

- `src/console/dispatch/optimize-answer.ts`: `requestOptimize` and
  `readOptimizeAnswer`, which turn the optimize route's answer into the line
  the console shows, with unit tests and an integration test that runs the
  real route handler.

## 2026-12-11

### Fixed

- `POST /api/vehicles/:id/optimize` now answers 502 with the reason when the
  Mapbox optimizer fails, for example `Route optimizer failed: Mapbox answered
  HTTP 401 (Not Authorized - Invalid Token)`. It used to answer 409 "No depot
  or no assigned deliveries", which pointed at the vehicle when the fault was
  the Mapbox call. The vehicle's current route and events are left as they
  were. A vehicle with no depot or no assigned stops still answers 409.

### Changed

- `optimizeTrip` (`src/routing/optimize/optimize.ts`) throws the new
  `OptimizerError` when Mapbox cannot be reached, answers with an HTTP error
  or returns no trip, instead of returning null. `dispatchFleet` catches it for
  each van, so one failed van does not stop the rest being routed (the same
  outcome as before).

## 2026-12-10

### Fixed

- `POST /api/vehicles/:id/optimize` with an id that matches no vehicle now
  answers 404 with `Vehicle <id> not found`. It used to answer 409 "No depot
  or no assigned deliveries", which sent the caller looking for a missing
  depot or stops on a vehicle that does not exist. `optimizeRouteForVehicle`
  now throws `VehicleNotFoundError` for it, the same error assign and ingest
  use (`src/routing/routes/routes.ts`). Nothing is written: no route and no
  `optimized` event. A vehicle with no depot or no assigned stops still
  answers 409.

## 2026-11-09

### Fixed

- `POST /api/ingest` with a `vehicleId` that matches no vehicle now answers
  404 with `Vehicle <id> not found`. It used to fail with a 500, because
  Postgres refused the ping insert on its foreign key (Prisma P2003) and
  nothing caught it, so a telematics feed sending a stale or mistyped id got a
  server error. The ping is not stored, no vehicle position changes and no
  `vehicle_position` notification is sent (`src/fleet/ingest/ingest.ts`).

### Changed

- `VehicleNotFoundError` moved to `src/fleet/registry/vehicles.ts` and the
  foreign-key check to `isForeignKeyViolation` in `src/lib/db.ts`, so ingest
  and assign share them. `src/deliveries/orders/deliveries.ts` still exports
  `VehicleNotFoundError`.

## 2026-11-08

### Fixed

- `POST /api/deliveries/:id/assign` with a `vehicleId` that matches no vehicle
  now answers 404 with `Vehicle <id> not found`. It used to fail with a 500,
  because the foreign-key error Postgres raised on the update (Prisma P2003)
  was not caught. The stop is left exactly as it was and no `assigned` event
  is logged. A finished stop still answers 409 whatever vehicle is named, and
  an unknown stop still answers 404 (`src/deliveries/orders/deliveries.ts`).

## 2026-10-06

### Fixed

- The simulator no longer delivers stops that were taken off a van after it set
  off. If the dispatcher unassigned an en-route stop or moved it to another
  van, the original van still marked it delivered when it drove past. An
  unassigned stop then disappeared from the board with no vehicle, and a
  reassigned stop showed as delivered by the wrong van. Arrival now only
  delivers a stop that still belongs to that van (`src/simulation/driver.ts`).
- When a van departs, only the stops on its route go en route. A stop assigned
  after the route was optimized now stays `assigned` instead of sitting
  `en_route` with no leg that could ever reach it.
- Delivered and failed stops can no longer be unassigned or reassigned. Before,
  unassigning a delivered stop put it back in the pool with `completedAt`
  still set. `POST /api/deliveries/:id/assign` and `/unassign` now answer 409
  for a finished stop and 404 for an unknown delivery (that used to be a 500),
  and the console no longer shows Unassign on finished stops.

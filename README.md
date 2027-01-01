# helm

A fleet dispatch console on Mapbox. Dispatchers watch a live map of vehicles,
batch deliveries onto a van, and the system computes the optimal stop order,
draws the route with ETAs, and tracks every stop to completion — driven by a
simulation engine that stands in for real telematics behind a swap-in
`PositionPing` ingest contract.

## What it does

- **Live map** — Mapbox GL board that fits to the active routes; vehicles move
  in real time over SSE (Postgres `LISTEN/NOTIFY`).
- **Delivery intake**: address → coordinates via Mapbox Geocoding, with an
  optional time window and service duration (see below).
- **Optimized routing** — Mapbox Optimization v1: ordered stops, drawn route
  geometry, per-stop ETAs that count the service time of the stops before.
- **Simulation engine** — a persistent worker glides vehicles along their
  routes and flips stops to delivered on arrival.
- **Dispatch console** — add/assign/reassign/optimize, a status-lamp roster,
  and a live audit-trail activity feed. When Optimize fails, the reason shows
  under the van (no depot or no stops, or Mapbox's own error). "Dispatch
  fleet" spreads the unassigned stops across the vans by nearest depot,
  routes each van, and names any van Mapbox could not route.

See [`spec.md`](./spec.md) for the full design and [`docs/DEPLOY.md`](./docs/DEPLOY.md)
to deploy.

## Delivery intake API

`POST /api/deliveries` takes an address and, optionally, how long the stop
takes and when it can be made:

```json
{
  "address": "Oxford Circus, London",
  "bias": { "country": "gb" },
  "serviceDuration": 300,
  "timeWindowStart": "2026-12-28T09:00:00Z",
  "timeWindowEnd": "2026-12-28T12:00:00Z"
}
```

`serviceDuration` is whole seconds from 0 to 86400 (default 0). The window
ends are ISO 8601 date-times with a time zone (`Z` or an offset); either can
be given alone, and when both are given the end must be after the start. A
bad value answers 400 with the reason, for example `{"error": "timeWindowEnd
must be after timeWindowStart"}`, and nothing is stored. The answer (201)
echoes the stored delivery, these fields included.

When a van's route is optimized, each stop's `serviceDuration` is added to the
ETAs of the stops after it: a stop 10 minutes' drive away that takes 5 minutes
to hand over puts the next stop, 20 minutes on, at 35 minutes rather than 30.
The optimizer does not use the window yet (an ETA can fall outside it, and a
van that would arrive early is not held back), and the simulator does not wait
at stops, so a simulated van reaches later stops before their ETA.

In the console, the Add delivery box takes an optional window ("from" and "to"
clock times, read as today in the browser's time zone) and minutes on site, and
each waybill ticket shows them under the address, for example "09:00 to 12:00 ·
15 min on site". If the route refuses a stop (a bad window, or an address
Mapbox cannot geocode), its reason shows under the box and what was typed is
kept so it can be corrected.

## Getting started

```bash
cp .env.example .env.local        # then fill in secrets
docker compose up -d              # local Postgres (if the db module is enabled)
npx prisma migrate dev            # create the schema
npm run dev                       # http://localhost:3000
```

## Scripts

| Command | Does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | Typecheck |
| `npx prisma generate` | Regenerate the Prisma client |
| `npx prisma migrate dev` | Apply migrations locally |

## Layout

- `src/app` — App Router routes
- `src/lib` — shared server/client utilities (`db`, `env`, `providers`, …)
- `prisma` — schema and migrations

## Run the live demo

1. `docker compose up -d` — start Postgres
2. `npm run db:migrate` — apply the schema
3. Fill `NEXT_PUBLIC_MAPBOX_TOKEN` in `.env.local` (without it the dashboard
   still loads, but shows "Map unavailable" where the map would be)
4. `npm run dev` — start the app
5. `npx tsx scripts/demo-mover.ts` — drive a simulated vehicle
6. Open http://localhost:3000/dashboard — watch it move in real time

This proves the liveness chain end to end: `POST /api/ingest` → Postgres
`NOTIFY` → SSE `/api/stream` → the Mapbox map, with no page refresh.

## Run the routing demo

With the app running (`npm run dev`) and Postgres up:

```bash
npx tsx scripts/demo-deliveries.ts
```

This geocodes five London addresses (biased to GB so ambiguous names resolve
in London), assigns them to the demo vehicle, and runs Mapbox Optimization v1 —
the dashboard then draws the optimized route through the ordered stops.
Re-running `optimize` after adding/removing stops redraws the route live over
SSE (`route_updated`).

## Run the simulation

The simulator drives vehicles along their optimized routes, emitting positions
through the same `PositionPing` ingest contract a real telematics feed would.

```bash
npx tsx scripts/demo-deliveries.ts   # deliveries + optimized route
npx tsx scripts/simulator.ts         # glide the vehicle along it
```

Watch http://localhost:3000/dashboard: the vehicle moves smoothly along the
route and stops turn green (`delivered`) on arrival. Speed is configurable via
`SIM_SPEED_MPS`. In production this runs as a persistent Railway worker.

## Run a full fleet demo

To see several vehicles working at once (instead of the single-van
`demo-deliveries`):

```bash
npx tsx scripts/demo-fleet.ts          # 3 vans, each an optimized route across London
SIM_LOOP=true npx tsx scripts/simulator.ts   # drives them, and re-dispatches on finish
```

`SIM_LOOP=true` re-dispatches each van when it completes its route, so the fleet
keeps moving indefinitely (handy for a live demo). Without it, vans go idle once
delivered — as a real fleet would.

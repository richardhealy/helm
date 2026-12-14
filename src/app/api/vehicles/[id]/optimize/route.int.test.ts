import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { prisma } from "@/lib/db";
import { persistRoute } from "@/routing/routes/routes";
import { POST } from "./route";

// None of these cases reach Mapbox: each one stops before the optimizer is
// called, or stubs fetch to answer as Mapbox does when it fails, so the suite
// runs without MAPBOX_TOKEN.

let depotId: string;
let noDepotVehicleId: string;
let idleVehicleId: string;
let loadedVehicleId: string;
let stopId: string;

beforeAll(async () => {
  const depot = await prisma.depot.create({
    data: { name: "optimize-route-test", lat: 51.5, lng: -0.12 },
  });
  depotId = depot.id;
  const noDepot = await prisma.vehicle.create({ data: { label: "optimize-no-depot" } });
  noDepotVehicleId = noDepot.id;
  const idle = await prisma.vehicle.create({
    data: { label: "optimize-no-stops", depotId },
  });
  idleVehicleId = idle.id;
  const loaded = await prisma.vehicle.create({
    data: { label: "optimize-mapbox-fails", depotId },
  });
  loadedVehicleId = loaded.id;
  const stop = await prisma.delivery.create({
    data: {
      address: "optimize-route-test stop",
      lat: 51.51,
      lng: -0.13,
      status: "assigned",
      vehicleId: loadedVehicleId,
    },
  });
  stopId = stop.id;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await prisma.dispatchEvent.deleteMany({ where: { vehicleId: loadedVehicleId } });
  await prisma.route.deleteMany({ where: { vehicleId: loadedVehicleId } });
  await prisma.delivery.deleteMany({ where: { id: stopId } });
  await prisma.vehicle.deleteMany({
    where: { id: { in: [noDepotVehicleId, idleVehicleId, loadedVehicleId] } },
  });
  await prisma.depot.delete({ where: { id: depotId } });
  await prisma.$disconnect();
});

function post(vehicleId: string) {
  return POST(
    new Request(`http://localhost/api/vehicles/${vehicleId}/optimize`, {
      method: "POST",
    }),
    { params: Promise.resolve({ id: vehicleId }) },
  );
}

describe("POST /api/vehicles/:id/optimize", () => {
  it("answers 404 for a vehicle id that matches no vehicle", async () => {
    const missingId = "no-such-vehicle-optimize-test";
    const res = await post(missingId);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: `Vehicle ${missingId} not found` });
    const routes = await prisma.route.count({ where: { vehicleId: missingId } });
    expect(routes).toBe(0);
    const events = await prisma.dispatchEvent.count({ where: { vehicleId: missingId } });
    expect(events).toBe(0);
  });

  it("still answers 409 for a vehicle with no depot", async () => {
    const res = await post(noDepotVehicleId);
    expect(res.status).toBe(409);
  });

  it("still answers 409 for a vehicle with no assigned stops", async () => {
    const res = await post(idleVehicleId);
    expect(res.status).toBe(409);
  });

  it("answers 502 with Mapbox's reason when the optimizer fails", async () => {
    vi.stubEnv("MAPBOX_TOKEN", "test-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { code: "NoTrips", message: "No trips found" },
          { status: 200 },
        ),
      ),
    );
    const res = await post(loadedVehicleId);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: "Route optimizer failed: Mapbox returned no trip (NoTrips: No trips found)",
    });
    const routes = await prisma.route.count({ where: { vehicleId: loadedVehicleId } });
    expect(routes).toBe(0);
    const events = await prisma.dispatchEvent.count({
      where: { vehicleId: loadedVehicleId, type: "optimized" },
    });
    expect(events).toBe(0);
  });

  it("keeps the vehicle's current route when Mapbox answers an HTTP error", async () => {
    const { routeId } = await persistRoute(
      loadedVehicleId,
      [stopId],
      {
        geometry: { type: "LineString", coordinates: [[-0.12, 51.5], [-0.13, 51.51]] },
        distance: 1000,
        duration: 200,
        legs: [{ distance: 1000, duration: 200 }],
        orderedStopIndices: [0],
      },
      new Date("2026-12-11T09:00:00Z"),
    );
    vi.stubEnv("MAPBOX_TOKEN", "test-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ message: "Not Authorized - Invalid Token" }, { status: 401 }),
      ),
    );
    const res = await post(loadedVehicleId);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: "Route optimizer failed: Mapbox answered HTTP 401 (Not Authorized - Invalid Token)",
    });
    const route = await prisma.route.findFirst({ where: { vehicleId: loadedVehicleId } });
    expect(route?.id).toBe(routeId);
  });
});

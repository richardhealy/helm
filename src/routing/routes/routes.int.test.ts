import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { persistRoute, getActiveRoute, optimizeRouteForVehicle } from "./routes";
import { VehicleNotFoundError } from "@/fleet/registry/vehicles";
import type { OptimizedTrip } from "@/routing/optimize/optimize";

let vehicleId: string;
const deliveryIds: string[] = [];

beforeAll(async () => {
  const v = await prisma.vehicle.create({ data: { label: "route-test" } });
  vehicleId = v.id;
  for (const addr of ["A", "B"]) {
    const d = await prisma.delivery.create({
      data: { address: addr, lat: 51.5, lng: -0.12, status: "assigned", vehicleId },
    });
    deliveryIds.push(d.id);
  }
});

afterAll(async () => {
  await prisma.routeLeg.deleteMany({ where: { toDeliveryId: { in: deliveryIds } } });
  await prisma.route.deleteMany({ where: { vehicleId } });
  await prisma.delivery.deleteMany({ where: { id: { in: deliveryIds } } });
  await prisma.vehicle.delete({ where: { id: vehicleId } });
  await prisma.$disconnect();
});

describe("persistRoute", () => {
  it("persists a route with per-stop ETAs and sequences", async () => {
    const trip: OptimizedTrip = {
      geometry: { type: "LineString", coordinates: [[-0.12, 51.5], [-0.1, 51.52]] },
      distance: 3000,
      duration: 600,
      legs: [
        { distance: 1000, duration: 200 },
        { distance: 2000, duration: 400 },
      ],
      orderedStopIndices: [1, 0],
    };
    // visiting order: deliveryIds[1] then deliveryIds[0]
    const ordered = [deliveryIds[1], deliveryIds[0]];
    const start = new Date("2026-07-03T09:00:00Z");

    const { routeId } = await persistRoute(vehicleId, ordered, trip, start);
    expect(routeId).toBeTruthy();

    const active = await getActiveRoute(vehicleId);
    expect(active?.legs).toHaveLength(2);
    // first stop ETA = start + 200s
    expect(active!.legs[0].eta.toISOString()).toBe("2026-07-03T09:03:20.000Z");
    // second stop ETA = start + 200s + 400s
    expect(active!.legs[1].eta.toISOString()).toBe("2026-07-03T09:10:00.000Z");
    expect(active!.legs[0].toDeliveryId).toBe(deliveryIds[1]);

    const first = await prisma.delivery.findUniqueOrThrow({ where: { id: deliveryIds[1] } });
    expect(first.sequence).toBe(0);
  });

  it("adds each stop's service time to the ETAs of the stops after it", async () => {
    // deliveryIds[1] is visited first and takes 5 min to hand over; deliveryIds[0] takes 15.
    await prisma.delivery.update({ where: { id: deliveryIds[1] }, data: { serviceDuration: 300 } });
    await prisma.delivery.update({ where: { id: deliveryIds[0] }, data: { serviceDuration: 900 } });
    const trip: OptimizedTrip = {
      geometry: { type: "LineString", coordinates: [[-0.12, 51.5], [-0.1, 51.52]] },
      distance: 3500,
      duration: 900,
      legs: [
        { distance: 1000, duration: 200 },
        { distance: 2000, duration: 400 },
        { distance: 500, duration: 300 }, // back to the depot
      ],
      orderedStopIndices: [1, 0],
    };
    const start = new Date("2026-07-03T09:00:00Z");

    try {
      await persistRoute(vehicleId, [deliveryIds[1], deliveryIds[0]], trip, start);
      const active = await getActiveRoute(vehicleId);
      // first stop: drive 200 s; its own 5 min of service does not delay its arrival
      expect(active!.legs[0].eta.toISOString()).toBe("2026-07-03T09:03:20.000Z");
      // second stop: 200 s + 300 s at the first stop + 400 s
      expect(active!.legs[1].eta.toISOString()).toBe("2026-07-03T09:15:00.000Z");
    } finally {
      await prisma.delivery.updateMany({
        where: { id: { in: deliveryIds } },
        data: { serviceDuration: 0 },
      });
    }
  });
});

describe("optimizeRouteForVehicle", () => {
  it("throws VehicleNotFoundError for a vehicle id that matches no vehicle", async () => {
    const missingId = "no-such-vehicle-routes-test";
    const err = await optimizeRouteForVehicle(missingId).catch((e) => e);
    expect(err).toBeInstanceOf(VehicleNotFoundError);
    expect(err.message).toBe(`Vehicle ${missingId} not found`);
  });
});

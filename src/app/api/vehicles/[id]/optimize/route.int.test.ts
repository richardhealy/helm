import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { POST } from "./route";

// None of these cases reach Mapbox: each one stops before the optimizer is
// called, so the suite runs without MAPBOX_TOKEN.

let depotId: string;
let noDepotVehicleId: string;
let idleVehicleId: string;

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
});

afterAll(async () => {
  await prisma.vehicle.deleteMany({
    where: { id: { in: [noDepotVehicleId, idleVehicleId] } },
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
});

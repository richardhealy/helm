import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { POST } from "@/app/api/vehicles/[id]/optimize/route";
import { readOptimizeAnswer } from "./optimize-answer";

// Runs the real optimize route handler and reads its answer the way the
// console does, so a change to the route's error shape shows up here. None of
// these cases reach Mapbox.

let depotId: string;
let noDepotVehicleId: string;
let idleVehicleId: string;

beforeAll(async () => {
  const depot = await prisma.depot.create({
    data: { name: "optimize-answer-test", lat: 51.5, lng: -0.12 },
  });
  depotId = depot.id;
  noDepotVehicleId = (
    await prisma.vehicle.create({ data: { label: "optimize-answer-no-depot" } })
  ).id;
  idleVehicleId = (
    await prisma.vehicle.create({ data: { label: "optimize-answer-no-stops", depotId } })
  ).id;
});

afterAll(async () => {
  await prisma.vehicle.deleteMany({
    where: { id: { in: [noDepotVehicleId, idleVehicleId] } },
  });
  await prisma.depot.delete({ where: { id: depotId } });
  await prisma.$disconnect();
});

function optimize(vehicleId: string) {
  return POST(
    new Request(`http://localhost/api/vehicles/${vehicleId}/optimize`, { method: "POST" }),
    { params: Promise.resolve({ id: vehicleId }) },
  );
}

describe("console reading of POST /api/vehicles/:id/optimize", () => {
  it("names the missing vehicle", async () => {
    const notice = await readOptimizeAnswer(await optimize("no-such-van-answer-test"));
    expect(notice).toEqual({
      tone: "error",
      text: "Vehicle no-such-van-answer-test not found",
    });
  });

  it("explains a van with no depot", async () => {
    const notice = await readOptimizeAnswer(await optimize(noDepotVehicleId));
    expect(notice).toEqual({ tone: "error", text: "No depot or no assigned deliveries" });
  });

  it("explains a van with no assigned stops", async () => {
    const notice = await readOptimizeAnswer(await optimize(idleVehicleId));
    expect(notice).toEqual({ tone: "error", text: "No depot or no assigned deliveries" });
  });
});

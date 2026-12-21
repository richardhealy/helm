import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { prisma } from "@/lib/db";
import { POST } from "@/app/api/dispatch/fleet/route";
import { readFleetAnswer } from "./fleet-answer";

// Runs the real fleet dispatch route against Postgres with Mapbox answering
// 401, and reads the answer the way the console does, so the van that could
// not be routed has to come through the route's JSON by name. fetch is stubbed,
// so nothing reaches Mapbox. The depot and stop are in Edinburgh, far from the
// London seed data, so the stop's nearest depot is this test's own van.

let depotId: string;
let vehicleId: string;
let deliveryId: string;

beforeAll(async () => {
  const depot = await prisma.depot.create({
    data: { name: "fleet-answer-test", lat: 55.953, lng: -3.188 },
  });
  depotId = depot.id;
  vehicleId = (
    await prisma.vehicle.create({ data: { label: "fleet-answer-van", depotId } })
  ).id;
  deliveryId = (
    await prisma.delivery.create({
      data: { address: "fleet-answer stop", lat: 55.949, lng: -3.2, status: "unassigned" },
    })
  ).id;

  vi.stubEnv("MAPBOX_TOKEN", "not-a-real-token");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ message: "Not Authorized - Invalid Token" }, { status: 401 }),
    ),
  );
});

afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await prisma.dispatchEvent.deleteMany({ where: { vehicleId } });
  await prisma.delivery.delete({ where: { id: deliveryId } });
  await prisma.vehicle.delete({ where: { id: vehicleId } });
  await prisma.depot.delete({ where: { id: depotId } });
  await prisma.$disconnect();
});

describe("console reading of POST /api/dispatch/fleet", () => {
  it("names the van Mapbox could not route and leaves its stop assigned", async () => {
    const res = await POST();
    expect(res.status).toBe(200);

    const body = (await res.clone().json()) as {
      unrouted: { vehicleId: string; label: string; reason: string }[];
    };
    expect(body.unrouted).toContainEqual({
      vehicleId,
      label: "fleet-answer-van",
      reason: "Route optimizer failed: Mapbox answered HTTP 401 (Not Authorized - Invalid Token)",
    });

    const notice = await readFleetAnswer(res);
    expect(notice.tone).toBe("error");
    expect(notice.text).toContain(
      "fleet-answer-van (Route optimizer failed: Mapbox answered HTTP 401 (Not Authorized - Invalid Token))",
    );

    const stop = await prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId } });
    expect(stop.status).toBe("assigned");
    expect(stop.vehicleId).toBe(vehicleId);
    expect(await prisma.route.count({ where: { vehicleId } })).toBe(0);
  });
});

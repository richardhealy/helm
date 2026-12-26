import { describe, it, expect, afterAll, vi } from "vitest";
import { prisma } from "@/lib/db";

// Geocoding is Mapbox's job and has its own live tests; here it is stubbed so
// the intake contract runs in CI without a token.
vi.mock("@/deliveries/geocode/geocode", () => ({
  geocodeAddress: vi.fn(async () => ({ lat: 51.515, lng: -0.1415 })),
}));

const { POST } = await import("./route");

const created: string[] = [];
const ADDRESS = "intake-window-test, Oxford Circus, London";

afterAll(async () => {
  await prisma.delivery.deleteMany({
    where: { OR: [{ id: { in: created } }, { address: ADDRESS }] },
  });
  await prisma.$disconnect();
});

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/deliveries", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
    }),
  );
}

describe("POST /api/deliveries with a time window and service duration", () => {
  it("stores both and returns them", async () => {
    const res = await post({
      address: ADDRESS,
      serviceDuration: 300,
      timeWindowStart: "2026-12-28T09:00:00Z",
      timeWindowEnd: "2026-12-28T12:00:00Z",
    });
    expect(res.status).toBe(201);
    const json = await res.json();
    created.push(json.id);
    expect(json).toMatchObject({
      status: "unassigned",
      serviceDuration: 300,
      timeWindowStart: "2026-12-28T09:00:00.000Z",
      timeWindowEnd: "2026-12-28T12:00:00.000Z",
    });

    const row = await prisma.delivery.findUniqueOrThrow({ where: { id: json.id } });
    expect(row.serviceDuration).toBe(300);
    expect(row.timeWindowStart?.toISOString()).toBe("2026-12-28T09:00:00.000Z");
    expect(row.timeWindowEnd?.toISOString()).toBe("2026-12-28T12:00:00.000Z");
  });

  it("leaves both empty when they are not given", async () => {
    const res = await post({ address: ADDRESS });
    expect(res.status).toBe(201);
    const json = await res.json();
    created.push(json.id);
    expect(json).toMatchObject({
      serviceDuration: 0,
      timeWindowStart: null,
      timeWindowEnd: null,
    });
  });

  it("answers 400 with the reason for a window that ends before it starts, and stores nothing", async () => {
    const before = await prisma.delivery.count({ where: { address: ADDRESS } });
    const res = await post({
      address: ADDRESS,
      timeWindowStart: "2026-12-28T12:00:00Z",
      timeWindowEnd: "2026-12-28T09:00:00Z",
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "timeWindowEnd must be after timeWindowStart",
    });
    expect(await prisma.delivery.count({ where: { address: ADDRESS } })).toBe(before);
  });

  it("answers 400 for a negative service duration", async () => {
    const res = await post({ address: ADDRESS, serviceDuration: -60 });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/^serviceDuration must be/);
  });

  it("still answers 400 'address is required' for a missing address", async () => {
    const res = await post({ serviceDuration: 300 });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "address is required" });
  });
});

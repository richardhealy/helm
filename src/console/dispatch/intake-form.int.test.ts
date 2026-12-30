import { describe, it, expect, afterAll, vi } from "vitest";
import { prisma } from "@/lib/db";
import { getDispatchBoard } from "@/dispatch/board";
import { formatServiceTime, formatWindow } from "@/dispatch/format";
import { EMPTY_INTAKE, buildIntakeBody, readAddAnswer } from "./intake-form";

// Builds the body the console's Add delivery box sends, posts it to the real
// intake route, then reads the stop back off the dispatch board the way the
// waybill ticket does. Geocoding is stubbed so this runs in CI without a token.
vi.mock("@/deliveries/geocode/geocode", () => ({
  geocodeAddress: vi.fn(async (address: string) =>
    address.includes("nowhere") ? null : { lat: 51.515, lng: -0.1415 },
  ),
}));

const { POST } = await import("@/app/api/deliveries/route");

const ADDRESS = "intake-form-test, Oxford Circus, London";
const DAY = new Date(2026, 11, 30, 8, 0);

afterAll(async () => {
  await prisma.delivery.deleteMany({ where: { address: { startsWith: "intake-form-test" } } });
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

describe("the console's Add delivery box against POST /api/deliveries", () => {
  it("stores the window and time on site, and the board shows them on the ticket", async () => {
    const built = buildIntakeBody(
      { address: ADDRESS, windowStart: "09:00", windowEnd: "12:00", serviceMinutes: "15" },
      DAY,
    );
    if (!built.ok) throw new Error(built.error);

    const res = await post(built.body);
    expect(res.status).toBe(201);
    expect(await readAddAnswer(res.clone(), ADDRESS)).toEqual({
      tone: "ok",
      text: `Added ${ADDRESS}`,
    });
    const { id } = await res.json();

    const row = await prisma.delivery.findUniqueOrThrow({ where: { id } });
    expect(row.serviceDuration).toBe(900);
    expect(row.timeWindowStart?.getHours()).toBe(9);
    expect(row.timeWindowEnd?.getHours()).toBe(12);

    const board = await getDispatchBoard();
    const ticket = board.unassigned.find((d) => d.id === id);
    expect(ticket).toBeDefined();
    expect(formatWindow(ticket!.timeWindowStart, ticket!.timeWindowEnd)).toBe("09:00 to 12:00");
    expect(formatServiceTime(ticket!.serviceDuration)).toBe("15 min on site");
  });

  it("shows the route's reason when the address cannot be geocoded", async () => {
    const built = buildIntakeBody({ ...EMPTY_INTAKE, address: "intake-form-test nowhere" }, DAY);
    if (!built.ok) throw new Error(built.error);
    expect(await readAddAnswer(await post(built.body), built.body.address)).toEqual({
      tone: "error",
      text: "Could not geocode address",
    });
  });
});

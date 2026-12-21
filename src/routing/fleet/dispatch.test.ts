import { describe, it, expect, vi, beforeEach } from "vitest";
import { OptimizerError } from "@/routing/optimize/optimize";

// dispatchFleet with the database, assignment and routing swapped out, so the
// case where one van's optimizer call fails runs without Postgres or Mapbox.
const { findDeliveries, findVehicles, assignDelivery, optimizeRouteForVehicle } =
  vi.hoisted(() => ({
    findDeliveries: vi.fn(),
    findVehicles: vi.fn(),
    assignDelivery: vi.fn(),
    optimizeRouteForVehicle: vi.fn(),
  }));

vi.mock("@/lib/db", () => ({
  prisma: {
    delivery: { findMany: findDeliveries },
    vehicle: { findMany: findVehicles },
  },
}));
vi.mock("@/deliveries/orders/deliveries", () => ({ assignDelivery }));
vi.mock("@/routing/routes/routes", () => ({ optimizeRouteForVehicle }));

import { dispatchFleet } from "./dispatch";

beforeEach(() => {
  vi.clearAllMocks();
  findDeliveries.mockResolvedValue([
    { id: "d-west", lat: 51.512, lng: -0.128 },
    { id: "d-city", lat: 51.515, lng: -0.085 },
  ]);
  findVehicles.mockResolvedValue([
    { id: "v-west", label: "Van West", depot: { lat: 51.51, lng: -0.13 } },
    { id: "v-city", label: "Van City", depot: { lat: 51.517, lng: -0.082 } },
  ]);
  assignDelivery.mockResolvedValue(undefined);
});

describe("dispatchFleet when the optimizer fails", () => {
  it("routes the other vans when one van's optimizer call fails", async () => {
    optimizeRouteForVehicle.mockImplementation(async (vehicleId: string) => {
      if (vehicleId === "v-west") {
        throw new OptimizerError("Mapbox answered HTTP 422 (NoTrips)");
      }
      return { routeId: `r-${vehicleId}` };
    });

    const result = await dispatchFleet();

    expect(result).toEqual({
      assigned: 2,
      vehicles: 2,
      unrouted: [
        {
          vehicleId: "v-west",
          label: "Van West",
          reason: "Route optimizer failed: Mapbox answered HTTP 422 (NoTrips)",
        },
      ],
    });
    expect(optimizeRouteForVehicle).toHaveBeenCalledWith("v-west");
    expect(optimizeRouteForVehicle).toHaveBeenCalledWith("v-city");
  });

  it("names every van that could not be routed", async () => {
    optimizeRouteForVehicle.mockRejectedValue(
      new OptimizerError("could not reach Mapbox (fetch failed)"),
    );

    const result = await dispatchFleet();

    expect(result.assigned).toBe(2);
    expect(result.unrouted.map((u) => u.label).sort()).toEqual(["Van City", "Van West"]);
    for (const u of result.unrouted) {
      expect(u.reason).toBe("Route optimizer failed: could not reach Mapbox (fetch failed)");
    }
  });

  it("reports no unrouted vans when every optimizer call succeeds", async () => {
    optimizeRouteForVehicle.mockImplementation(async (vehicleId: string) => ({
      routeId: `r-${vehicleId}`,
    }));
    expect(await dispatchFleet()).toEqual({ assigned: 2, vehicles: 2, unrouted: [] });
  });

  it("still throws errors that are not optimizer failures", async () => {
    optimizeRouteForVehicle.mockRejectedValue(new Error("database is down"));
    await expect(dispatchFleet()).rejects.toThrow("database is down");
  });
});

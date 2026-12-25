import { prisma } from "@/lib/db";
import { assignDelivery } from "@/deliveries/orders/deliveries";
import { optimizeRouteForVehicle } from "@/routing/routes/routes";
import { OptimizerError } from "@/routing/optimize/optimize";
import { assignNearest, type VehicleDepot, type UnassignedStop } from "./assign";

/** A van that was given stops but whose optimizer call failed. */
export type UnroutedVehicle = {
  vehicleId: string;
  label: string;
  /** The optimizer's reason, e.g. "Route optimizer failed: Mapbox answered HTTP 401 (...)". */
  reason: string;
};

export type FleetDispatchResult = {
  /** Stops assigned to a van in this run. */
  assigned: number;
  /** Vans that were given at least one of those stops. */
  vehicles: number;
  /** Vans among those that could not be routed; their stops stay assigned without a route. */
  unrouted: UnroutedVehicle[];
};

export async function dispatchFleet(): Promise<FleetDispatchResult> {
  const [stops, vehicles] = await Promise.all([
    prisma.delivery.findMany({
      where: { status: "unassigned" },
      select: { id: true, lat: true, lng: true },
    }),
    prisma.vehicle.findMany({
      where: { depotId: { not: null } },
      include: { depot: true },
    }),
  ]);

  const depots: VehicleDepot[] = vehicles
    .filter((v) => v.depot)
    .map((v) => ({ vehicleId: v.id, lat: v.depot!.lat, lng: v.depot!.lng }));

  if (stops.length === 0 || depots.length === 0) {
    return { assigned: 0, vehicles: 0, unrouted: [] };
  }

  const unassigned: UnassignedStop[] = stops.map((s) => ({
    id: s.id,
    lat: s.lat,
    lng: s.lng,
  }));
  const assignments = assignNearest(unassigned, depots);

  for (const a of assignments) {
    await assignDelivery(a.deliveryId, a.vehicleId);
  }

  const labels = new Map(vehicles.map((v) => [v.id, v.label]));
  const affected = [...new Set(assignments.map((a) => a.vehicleId))];
  const unrouted: UnroutedVehicle[] = [];
  for (const vehicleId of affected) {
    try {
      await optimizeRouteForVehicle(vehicleId);
    } catch (err) {
      // One van's failed optimizer call should not stop the others being
      // routed. Its stops stay assigned, and Optimize on that van retries;
      // the van is named in the result so the dispatcher knows to do that.
      if (!(err instanceof OptimizerError)) throw err;
      unrouted.push({
        vehicleId,
        label: labels.get(vehicleId) ?? vehicleId,
        reason: err.message,
      });
    }
  }

  return { assigned: assignments.length, vehicles: affected.length, unrouted };
}

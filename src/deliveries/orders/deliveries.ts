import { isForeignKeyViolation, prisma } from "@/lib/db";
import { VehicleNotFoundError } from "@/fleet/registry/vehicles";
import { geocodeAddress, type GeocodeBias } from "@/deliveries/geocode/geocode";
import { logEvent } from "@/dispatch/events";
import { FINAL_STATUSES } from "./lifecycle";

export type DeliverySummary = {
  id: string;
  address: string;
  lat: number;
  lng: number;
  status: string;
  vehicleId: string | null;
  sequence: number | null;
  /** Seconds spent at the stop. */
  serviceDuration: number;
  timeWindowStart: Date | null;
  timeWindowEnd: Date | null;
};

type DeliveryRow = DeliverySummary;

function toSummary(d: DeliveryRow): DeliverySummary {
  return {
    id: d.id,
    address: d.address,
    lat: d.lat,
    lng: d.lng,
    status: d.status,
    vehicleId: d.vehicleId,
    sequence: d.sequence,
    serviceDuration: d.serviceDuration,
    timeWindowStart: d.timeWindowStart,
    timeWindowEnd: d.timeWindowEnd,
  };
}

export async function createDelivery(input: {
  address: string;
  bias?: GeocodeBias;
  serviceDuration?: number;
  timeWindowStart?: Date | null;
  timeWindowEnd?: Date | null;
}): Promise<DeliverySummary> {
  const coords = await geocodeAddress(input.address, input.bias);
  if (!coords) throw new Error("Could not geocode address");
  const d = await prisma.delivery.create({
    data: {
      address: input.address,
      lat: coords.lat,
      lng: coords.lng,
      serviceDuration: input.serviceDuration ?? 0,
      timeWindowStart: input.timeWindowStart ?? null,
      timeWindowEnd: input.timeWindowEnd ?? null,
    },
  });
  return toSummary(d);
}

export async function listUnassigned(): Promise<DeliverySummary[]> {
  const rows = await prisma.delivery.findMany({
    where: { status: "unassigned" },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(toSummary);
}

export async function listForVehicle(
  vehicleId: string,
): Promise<DeliverySummary[]> {
  const rows = await prisma.delivery.findMany({
    where: { vehicleId },
    orderBy: [{ sequence: "asc" }, { createdAt: "asc" }],
  });
  return rows.map(toSummary);
}

export class DeliveryNotFoundError extends Error {
  constructor(deliveryId: string) {
    super(`Delivery ${deliveryId} not found`);
    this.name = "DeliveryNotFoundError";
  }
}

export class DeliveryStateError extends Error {
  constructor(deliveryId: string, status: string) {
    super(`Delivery ${deliveryId} is already ${status} and can't be changed`);
    this.name = "DeliveryStateError";
  }
}

// Re-exported so callers that already import it from here keep working.
export { VehicleNotFoundError };

/**
 * Apply a dispatcher change to a stop that is still in play. The status check
 * is part of the UPDATE, so a stop the simulator delivers at the same moment
 * can't be pulled back into the pool.
 */
async function updateOpenDelivery(
  deliveryId: string,
  data: {
    vehicleId: string | null;
    status: "assigned" | "unassigned";
    assignedAt?: Date;
    sequence?: null;
  },
) {
  const { count } = await prisma.delivery.updateMany({
    where: { id: deliveryId, status: { notIn: [...FINAL_STATUSES] } },
    data,
  });
  if (count === 0) {
    const existing = await prisma.delivery.findUnique({
      where: { id: deliveryId },
      select: { status: true },
    });
    if (!existing) throw new DeliveryNotFoundError(deliveryId);
    throw new DeliveryStateError(deliveryId, existing.status);
  }
  return prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId } });
}

/**
 * Put a stop on a vehicle. Throws DeliveryNotFoundError for an unknown stop,
 * DeliveryStateError for a finished one and VehicleNotFoundError for an
 * unknown vehicle. The vehicle is checked by the foreign key on the same
 * UPDATE rather than a separate lookup, so a refused assignment changes
 * nothing and logs no event.
 */
export async function assignDelivery(
  deliveryId: string,
  vehicleId: string,
): Promise<void> {
  let delivery;
  try {
    delivery = await updateOpenDelivery(deliveryId, {
      vehicleId,
      status: "assigned",
      assignedAt: new Date(),
    });
  } catch (err) {
    // vehicleId is the only foreign key this update sets, so a violation
    // means no vehicle has that id.
    if (isForeignKeyViolation(err)) throw new VehicleNotFoundError(vehicleId);
    throw err;
  }
  await logEvent({
    type: "assigned",
    actor: "dispatcher",
    deliveryId,
    vehicleId,
    detail: delivery.address,
  });
}

export async function unassignDelivery(deliveryId: string): Promise<void> {
  const delivery = await updateOpenDelivery(deliveryId, {
    vehicleId: null,
    sequence: null,
    status: "unassigned",
  });
  await logEvent({
    type: "unassigned",
    actor: "dispatcher",
    deliveryId,
    detail: delivery.address,
  });
}

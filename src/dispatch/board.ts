import { prisma } from "@/lib/db";
import { getActiveRoute } from "@/routing/routes/routes";
import { listEvents, type DispatchEventView } from "./events";

/** What a waybill ticket shows about a stop, whichever list it is in. */
export type BoardDelivery = {
  id: string;
  address: string;
  /** Seconds spent at the stop. */
  serviceDuration: number;
  /** ISO date-times, or null for an open end. */
  timeWindowStart: string | null;
  timeWindowEnd: string | null;
};

export type BoardStop = BoardDelivery & {
  status: string;
  sequence: number | null;
  eta: string | null;
};

export type BoardVehicle = {
  id: string;
  label: string;
  status: string;
  stops: BoardStop[];
};

export type DispatchBoard = {
  unassigned: BoardDelivery[];
  vehicles: BoardVehicle[];
  events: DispatchEventView[];
};

function toBoardDelivery(d: {
  id: string;
  address: string;
  serviceDuration: number;
  timeWindowStart: Date | null;
  timeWindowEnd: Date | null;
}): BoardDelivery {
  return {
    id: d.id,
    address: d.address,
    serviceDuration: d.serviceDuration,
    timeWindowStart: d.timeWindowStart?.toISOString() ?? null,
    timeWindowEnd: d.timeWindowEnd?.toISOString() ?? null,
  };
}

export async function getDispatchBoard(): Promise<DispatchBoard> {
  const [unassignedRows, vehicles, events] = await Promise.all([
    prisma.delivery.findMany({
      where: { status: "unassigned" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        address: true,
        serviceDuration: true,
        timeWindowStart: true,
        timeWindowEnd: true,
      },
    }),
    prisma.vehicle.findMany({ orderBy: { label: "asc" } }),
    listEvents(20),
  ]);

  const boardVehicles: BoardVehicle[] = [];
  for (const v of vehicles) {
    const [stops, route] = await Promise.all([
      prisma.delivery.findMany({
        where: { vehicleId: v.id, status: { not: "unassigned" } },
        orderBy: [{ sequence: "asc" }, { createdAt: "asc" }],
      }),
      getActiveRoute(v.id),
    ]);
    const etaByDelivery = new Map(
      (route?.legs ?? []).map((l) => [l.toDeliveryId, l.eta.toISOString()]),
    );
    boardVehicles.push({
      id: v.id,
      label: v.label,
      status: v.status,
      stops: stops.map((s) => ({
        ...toBoardDelivery(s),
        status: s.status,
        sequence: s.sequence,
        eta: etaByDelivery.get(s.id) ?? null,
      })),
    });
  }

  return {
    unassigned: unassignedRows.map(toBoardDelivery),
    vehicles: boardVehicles,
    events,
  };
}

import { NextResponse } from "next/server";
import { optimizeRouteForVehicle } from "@/routing/routes/routes";
import { VehicleNotFoundError } from "@/fleet/registry/vehicles";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  let result: Awaited<ReturnType<typeof optimizeRouteForVehicle>>;
  try {
    result = await optimizeRouteForVehicle(id);
  } catch (err) {
    if (err instanceof VehicleNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    throw err;
  }
  if (!result) {
    return NextResponse.json(
      { error: "No depot or no assigned deliveries" },
      { status: 409 },
    );
  }
  return NextResponse.json(result, { status: 200 });
}

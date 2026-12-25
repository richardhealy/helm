import { NextResponse } from "next/server";
import { createDelivery } from "@/deliveries/orders/deliveries";
import { parseIntake } from "@/deliveries/orders/intake";

export async function POST(request: Request) {
  const parsed = parseIntake(await request.json().catch(() => null));
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  try {
    const delivery = await createDelivery(parsed.data);
    return NextResponse.json(delivery, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Could not geocode address" },
      { status: 400 },
    );
  }
}

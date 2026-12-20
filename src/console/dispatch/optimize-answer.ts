// What the console shows under a van after its Optimize button is pressed.
// POST /api/vehicles/:id/optimize answers 200 with the new route, or an error
// status with `{ error: string }`: 404 for an unknown van, 409 for no depot or
// no assigned stops, 502 with Mapbox's reason when the optimizer fails.

export type OptimizeNotice = {
  tone: "pending" | "ok" | "error";
  text: string;
};

export const OPTIMIZING: OptimizeNotice = { tone: "pending", text: "Optimizing…" };

export const OPTIMIZE_UNREACHABLE: OptimizeNotice = {
  tone: "error",
  text: "Could not optimize: the server could not be reached",
};

/** Turn the optimize route's answer into a line for the dispatcher. */
export async function readOptimizeAnswer(res: Response): Promise<OptimizeNotice> {
  if (res.ok) return { tone: "ok", text: "Route optimized" };

  let error: unknown;
  try {
    error = ((await res.json()) as { error?: unknown } | null)?.error;
  } catch {
    // Not JSON, e.g. an HTML error page from an unhandled exception.
  }
  if (typeof error === "string" && error.trim()) {
    return { tone: "error", text: error };
  }
  return {
    tone: "error",
    text: `Could not optimize: the server answered HTTP ${res.status}`,
  };
}

/** POST the optimize request and describe the outcome. Never throws. */
export async function requestOptimize(
  vehicleId: string,
  send: typeof fetch = fetch,
): Promise<OptimizeNotice> {
  let res: Response;
  try {
    res = await send(`/api/vehicles/${vehicleId}/optimize`, { method: "POST" });
  } catch {
    return OPTIMIZE_UNREACHABLE;
  }
  return readOptimizeAnswer(res);
}

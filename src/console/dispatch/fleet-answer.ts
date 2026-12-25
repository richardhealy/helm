// What the console shows under "Dispatch fleet" after it is pressed.
// POST /api/dispatch/fleet answers 200 with `{ assigned, vehicles, unrouted }`,
// where `unrouted` names the vans whose optimizer call failed (their stops are
// assigned but have no route), or 409 with `{ error }` when there is nothing
// to dispatch.

import type { OptimizeNotice } from "./optimize-answer";

export type FleetNotice = OptimizeNotice;

export const DISPATCHING: FleetNotice = { tone: "pending", text: "Dispatching…" };

export const DISPATCH_UNREACHABLE: FleetNotice = {
  tone: "error",
  text: "Could not dispatch: the server could not be reached",
};

type UnroutedVan = { label: string; reason: string };

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function isUnroutedVan(v: unknown): v is UnroutedVan {
  const o = v as { label?: unknown; reason?: unknown } | null;
  return typeof o?.label === "string" && typeof o?.reason === "string";
}

/** Turn the fleet dispatch route's answer into a line for the dispatcher. */
export async function readFleetAnswer(res: Response): Promise<FleetNotice> {
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    // Not JSON, e.g. an HTML error page from an unhandled exception.
  }

  if (!res.ok) {
    const error = (body as { error?: unknown } | undefined)?.error;
    if (typeof error === "string" && error.trim()) {
      return { tone: "error", text: error };
    }
    return {
      tone: "error",
      text: `Could not dispatch: the server answered HTTP ${res.status}`,
    };
  }

  const result = (body ?? {}) as {
    assigned?: unknown;
    vehicles?: unknown;
    unrouted?: unknown;
  };
  const assigned = typeof result.assigned === "number" ? result.assigned : 0;
  const vehicles = typeof result.vehicles === "number" ? result.vehicles : 0;
  const unrouted = Array.isArray(result.unrouted)
    ? result.unrouted.filter(isUnroutedVan)
    : [];

  const done = `Dispatched ${plural(assigned, "stop")} across ${plural(vehicles, "van")}`;
  if (unrouted.length === 0) return { tone: "ok", text: done };

  const names = unrouted.map((v) => `${v.label} (${v.reason})`).join("; ");
  const retry = unrouted.length === 1 ? "it" : "each";
  return {
    tone: "error",
    text: `${done}. Not routed: ${names}. Press Optimize on ${retry} to retry.`,
  };
}

/** POST the fleet dispatch request and describe the outcome. Never throws. */
export async function requestFleetDispatch(
  send: typeof fetch = fetch,
): Promise<FleetNotice> {
  let res: Response;
  try {
    res = await send("/api/dispatch/fleet", { method: "POST" });
  } catch {
    return DISPATCH_UNREACHABLE;
  }
  return readFleetAnswer(res);
}

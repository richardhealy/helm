// The console's Add delivery box. It turns what the dispatcher typed into the
// body POST /api/deliveries accepts, and the route's answer into a line under
// the box. The route takes `serviceDuration` in seconds and the window ends as
// ISO 8601 date-times; the box asks for minutes and two clock times, which are
// read as today in the browser's time zone.

import type { OptimizeNotice } from "./optimize-answer";

export type IntakeFields = {
  address: string;
  /** "HH:MM" (or "HH:MM:SS") from an <input type="time">, or "" for none. */
  windowStart: string;
  windowEnd: string;
  /** Minutes on site as typed, or "" for none. */
  serviceMinutes: string;
};

export type IntakeBody = {
  address: string;
  bias: { country: string; proximity: { lat: number; lng: number } };
  serviceDuration?: number;
  timeWindowStart?: string;
  timeWindowEnd?: string;
};

export type IntakeFormResult =
  | { ok: true; body: IntakeBody }
  | { ok: false; error: string };

/** The geocoding bias the console has always sent: London, Great Britain. */
export const LONDON_BIAS = { country: "gb", proximity: { lat: 51.5, lng: -0.12 } };

/** One day, the most the route accepts for `serviceDuration`. */
export const MAX_SERVICE_MINUTES = 1440;

export const EMPTY_INTAKE: IntakeFields = {
  address: "",
  windowStart: "",
  windowEnd: "",
  serviceMinutes: "",
};

const CLOCK = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

/** "09:30" on `day`, in the local time zone, as an ISO string; null if malformed. */
function clockTimeOn(day: Date, value: string): string | null {
  const m = CLOCK.exec(value);
  if (!m) return null;
  const [h, min, s] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
  if (h > 23 || min > 59 || s > 59) return null;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, min, s).toISOString();
}

/** Check the box's fields and build the request body, or say what is wrong. */
export function buildIntakeBody(fields: IntakeFields, day: Date = new Date()): IntakeFormResult {
  const address = fields.address.trim();
  if (!address) return { ok: false, error: "Enter an address" };

  const body: IntakeBody = { address, bias: LONDON_BIAS };

  const minutes = fields.serviceMinutes.trim();
  if (minutes) {
    const n = /^\d+$/.test(minutes) ? Number(minutes) : NaN;
    if (!Number.isInteger(n) || n > MAX_SERVICE_MINUTES) {
      return {
        ok: false,
        error: `Time on site must be a whole number of minutes from 0 to ${MAX_SERVICE_MINUTES}`,
      };
    }
    body.serviceDuration = n * 60;
  }

  if (fields.windowStart) {
    const start = clockTimeOn(day, fields.windowStart);
    if (!start) return { ok: false, error: "The window start must be a time such as 09:00" };
    body.timeWindowStart = start;
  }
  if (fields.windowEnd) {
    const end = clockTimeOn(day, fields.windowEnd);
    if (!end) return { ok: false, error: "The window end must be a time such as 12:00" };
    body.timeWindowEnd = end;
  }
  if (
    body.timeWindowStart &&
    body.timeWindowEnd &&
    Date.parse(body.timeWindowEnd) <= Date.parse(body.timeWindowStart)
  ) {
    return { ok: false, error: "The window must end after it starts" };
  }

  return { ok: true, body };
}

export const ADDING: OptimizeNotice = { tone: "pending", text: "Adding…" };

export const ADD_UNREACHABLE: OptimizeNotice = {
  tone: "error",
  text: "Could not add the delivery: the server could not be reached",
};

/** Turn the intake route's answer into a line for the dispatcher. */
export async function readAddAnswer(res: Response, address: string): Promise<OptimizeNotice> {
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    // Not JSON, e.g. an HTML error page from an unhandled exception.
  }
  if (res.ok) {
    const stored = (json as { address?: unknown } | undefined)?.address;
    return { tone: "ok", text: `Added ${typeof stored === "string" ? stored : address}` };
  }
  const error = (json as { error?: unknown } | null | undefined)?.error;
  if (typeof error === "string" && error.trim()) {
    return { tone: "error", text: error };
  }
  return {
    tone: "error",
    text: `Could not add the delivery: the server answered HTTP ${res.status}`,
  };
}

/** POST the new delivery and describe the outcome. Never throws. */
export async function requestAddDelivery(
  body: IntakeBody,
  send: typeof fetch = fetch,
): Promise<OptimizeNotice> {
  let res: Response;
  try {
    res = await send("/api/deliveries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return ADD_UNREACHABLE;
  }
  return readAddAnswer(res, body.address);
}

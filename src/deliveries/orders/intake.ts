import { z } from "zod";
import type { GeocodeBias } from "@/deliveries/geocode/geocode";

/**
 * What `POST /api/deliveries` accepts. The spec says a delivery lands in the
 * unassigned pool "with an optional time window and service duration", so
 * both are captured here alongside the address:
 *
 * - `serviceDuration`: seconds spent at the stop, a whole number from 0 to
 *   86400 (one day). Defaults to 0.
 * - `timeWindowStart` / `timeWindowEnd`: ISO 8601 date-times with a time
 *   zone (`Z` or an offset), so a window means the same moment wherever the
 *   console runs. Either end may be given alone ("not before" or "by"); when
 *   both are given the end must be after the start.
 *
 * The routing core does not use the window yet: time-window enforcement is
 * a stretch goal in the spec.
 */
export type DeliveryIntake = {
  address: string;
  bias?: GeocodeBias;
  serviceDuration: number;
  timeWindowStart: Date | null;
  timeWindowEnd: Date | null;
};

export type IntakeResult =
  | { ok: true; data: DeliveryIntake }
  | { ok: false; error: string };

export const MAX_SERVICE_DURATION = 86_400;

const SERVICE_DURATION_ERROR = `serviceDuration must be a whole number of seconds from 0 to ${MAX_SERVICE_DURATION}`;

const BIAS_ERROR =
  "bias must be an object with an optional country code and an optional proximity { lat, lng }";

const dateTimeError = (field: string) =>
  `${field} must be an ISO 8601 date-time with a time zone, such as 2026-12-28T09:00:00Z`;

const dateTime = (field: string) =>
  z.iso.datetime({ offset: true, error: dateTimeError(field) }).optional();

const body = z.object({
  address: z.string({ error: "address is required" }).trim().min(1, { error: "address is required" }),
  bias: z
    .object(
      {
        proximity: z
          .object(
            { lat: z.number({ error: BIAS_ERROR }), lng: z.number({ error: BIAS_ERROR }) },
            { error: BIAS_ERROR },
          )
          .optional(),
        country: z.string({ error: BIAS_ERROR }).optional(),
      },
      { error: BIAS_ERROR },
    )
    .optional(),
  serviceDuration: z
    .number({ error: SERVICE_DURATION_ERROR })
    .int({ error: SERVICE_DURATION_ERROR })
    .min(0, { error: SERVICE_DURATION_ERROR })
    .max(MAX_SERVICE_DURATION, { error: SERVICE_DURATION_ERROR })
    .optional(),
  timeWindowStart: dateTime("timeWindowStart"),
  timeWindowEnd: dateTime("timeWindowEnd"),
});

export function parseIntake(input: unknown): IntakeResult {
  if (input === null || typeof input !== "object") {
    return { ok: false, error: "address is required" };
  }
  const parsed = body.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid delivery" };
  }
  const { address, bias, serviceDuration, timeWindowStart, timeWindowEnd } = parsed.data;
  const start = timeWindowStart ? new Date(timeWindowStart) : null;
  const end = timeWindowEnd ? new Date(timeWindowEnd) : null;
  if (start && end && end.getTime() <= start.getTime()) {
    return { ok: false, error: "timeWindowEnd must be after timeWindowStart" };
  }
  return {
    ok: true,
    data: {
      address,
      bias,
      serviceDuration: serviceDuration ?? 0,
      timeWindowStart: start,
      timeWindowEnd: end,
    },
  };
}

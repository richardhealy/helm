// Why the live map cannot be shown, as a line for the dashboard. The map is
// optional: without it the dispatch panel next to it must keep working, so
// FleetMap shows one of these lines instead of letting mapbox-gl throw.

export const NO_TOKEN_REASON =
  "Map unavailable: NEXT_PUBLIC_MAPBOX_TOKEN is not set. The dispatch panel still works.";

/** The reason to show when no usable token was given, or null if there is one. */
export function missingTokenReason(token: string | undefined): string | null {
  return token && token.trim() !== "" ? null : NO_TOKEN_REASON;
}

/** A line for an error mapbox-gl threw while building the map. */
export function mapErrorReason(error: unknown): string {
  const message =
    error instanceof Error ? error.message.trim() : String(error ?? "").trim();
  return `Map unavailable: ${message || "the map could not be built"}`;
}

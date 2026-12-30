export function formatEta(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function fleetStatusLine(vehicles: { status: string }[]): string {
  const enRoute = vehicles.filter((v) => v.status === "en_route").length;
  return `${vehicles.length} vehicle${vehicles.length === 1 ? "" : "s"} · ${enRoute} en route`;
}

export function formatEventTime(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function clock(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * A stop's delivery window for its waybill ticket, in local time: "09:00 to
 * 12:00", "from 09:00", "by 12:00", or null when the stop has no window.
 */
export function formatWindow(start: string | null, end: string | null): string | null {
  if (start && end) return `${clock(start)} to ${clock(end)}`;
  if (start) return `from ${clock(start)}`;
  if (end) return `by ${clock(end)}`;
  return null;
}

/**
 * Time on site for a waybill ticket ("15 min on site", "1 h 30 min on site",
 * "45 s on site"), or null when the stop takes no time.
 */
export function formatServiceTime(seconds: number): string | null {
  if (!seconds || seconds < 0) return null;
  const h = Math.floor(seconds / 3600);
  const min = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const parts = [h && `${h} h`, min && `${min} min`, s && `${s} s`].filter(Boolean);
  return `${parts.join(" ")} on site`;
}

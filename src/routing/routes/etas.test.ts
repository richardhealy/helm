import { describe, it, expect } from "vitest";
import { stopEtas } from "./etas";

const start = new Date("2026-07-03T09:00:00Z");
const iso = (dates: Date[]) => dates.map((d) => d.toISOString());

describe("stopEtas", () => {
  it("adds each leg's drive time when no stop has service time", () => {
    const etas = stopEtas(start, [{ duration: 200 }, { duration: 400 }], [0, 0]);
    expect(iso(etas)).toEqual(["2026-07-03T09:03:20.000Z", "2026-07-03T09:10:00.000Z"]);
  });

  it("adds a stop's service time to the ETAs of the stops after it", () => {
    // Drive 10 min, spend 5 min at stop 0, drive 20 min, spend 2 min at stop 1, drive 5 min.
    const etas = stopEtas(
      start,
      [{ duration: 600 }, { duration: 1200 }, { duration: 300 }],
      [300, 120, 0],
    );
    expect(iso(etas)).toEqual([
      "2026-07-03T09:10:00.000Z",
      "2026-07-03T09:35:00.000Z",
      "2026-07-03T09:42:00.000Z",
    ]);
  });

  it("does not add a stop's own service time to its arrival", () => {
    const [eta] = stopEtas(start, [{ duration: 60 }], [900]);
    expect(eta.toISOString()).toBe("2026-07-03T09:01:00.000Z");
  });

  it("returns one ETA per stop and ignores the leg back to the depot", () => {
    // Optimization v1 round trips end at the depot, so there is one more leg than stops.
    const etas = stopEtas(start, [{ duration: 60 }, { duration: 60 }, { duration: 999 }], [30, 30]);
    expect(iso(etas)).toEqual(["2026-07-03T09:01:00.000Z", "2026-07-03T09:02:30.000Z"]);
  });

  it("treats a missing leg as no drive time, as persistRoute always has", () => {
    const etas = stopEtas(start, [{ duration: 60 }], [120, 0]);
    expect(iso(etas)).toEqual(["2026-07-03T09:01:00.000Z", "2026-07-03T09:03:00.000Z"]);
  });

  it("returns no ETAs for no stops", () => {
    expect(stopEtas(start, [{ duration: 60 }], [])).toEqual([]);
  });
});

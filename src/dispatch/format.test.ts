import { describe, it, expect } from "vitest";
import { formatEta, fleetStatusLine, formatServiceTime, formatWindow } from "./format";

describe("formatEta", () => {
  it("returns a dash for null", () => {
    expect(formatEta(null)).toBe("—");
  });
  it("formats an ISO time as HH:MM", () => {
    // 09:05 UTC — assert the shape, not the tz-shifted value
    expect(formatEta("2026-07-03T09:05:00.000Z")).toMatch(/^\d{2}:\d{2}$/);
  });
});

describe("fleetStatusLine", () => {
  it("counts vehicles and those en route", () => {
    expect(
      fleetStatusLine([{ status: "idle" }, { status: "en_route" }, { status: "en_route" }]),
    ).toBe("3 vehicles · 2 en route");
  });
});

describe("formatWindow", () => {
  // Built from local times so the expected clock readings hold in any time zone.
  const nine = new Date(2026, 11, 30, 9, 0).toISOString();
  const noonThirty = new Date(2026, 11, 30, 12, 30).toISOString();

  it("shows both ends", () => {
    expect(formatWindow(nine, noonThirty)).toBe("09:00 to 12:30");
  });
  it("shows an open end", () => {
    expect(formatWindow(nine, null)).toBe("from 09:00");
    expect(formatWindow(null, noonThirty)).toBe("by 12:30");
  });
  it("returns null for no window", () => {
    expect(formatWindow(null, null)).toBeNull();
  });
});

describe("formatServiceTime", () => {
  it("returns null for no time on site", () => {
    expect(formatServiceTime(0)).toBeNull();
  });
  it("shows minutes, hours and odd seconds", () => {
    expect(formatServiceTime(900)).toBe("15 min on site");
    expect(formatServiceTime(5400)).toBe("1 h 30 min on site");
    expect(formatServiceTime(3600)).toBe("1 h on site");
    expect(formatServiceTime(45)).toBe("45 s on site");
    expect(formatServiceTime(90)).toBe("1 min 30 s on site");
  });
});

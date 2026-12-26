import { describe, it, expect } from "vitest";
import { parseIntake } from "./intake";

describe("parseIntake", () => {
  it("accepts an address on its own, with no window and no service time", () => {
    const r = parseIntake({ address: "Oxford Circus, London" });
    expect(r).toEqual({
      ok: true,
      data: {
        address: "Oxford Circus, London",
        bias: undefined,
        serviceDuration: 0,
        timeWindowStart: null,
        timeWindowEnd: null,
      },
    });
  });

  it("reads a time window and a service duration", () => {
    const r = parseIntake({
      address: "Oxford Circus, London",
      serviceDuration: 300,
      timeWindowStart: "2026-12-28T09:00:00Z",
      timeWindowEnd: "2026-12-28T12:00:00+01:00",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.serviceDuration).toBe(300);
    expect(r.data.timeWindowStart?.toISOString()).toBe("2026-12-28T09:00:00.000Z");
    expect(r.data.timeWindowEnd?.toISOString()).toBe("2026-12-28T11:00:00.000Z");
  });

  it("accepts a window with only one end", () => {
    const notBefore = parseIntake({ address: "A", timeWindowStart: "2026-12-28T09:00:00Z" });
    const by = parseIntake({ address: "A", timeWindowEnd: "2026-12-28T17:00:00Z" });
    expect(notBefore.ok && notBefore.data.timeWindowEnd).toBe(null);
    expect(by.ok && by.data.timeWindowStart).toBe(null);
  });

  it("keeps the bias it is given", () => {
    const r = parseIntake({ address: "A", bias: { country: "gb" } });
    expect(r.ok && r.data.bias).toEqual({ country: "gb" });
  });

  it.each([
    ["gb"],
    [{ country: 44 }],
    [{ proximity: { lat: "51.5", lng: -0.12 } }],
    [{ proximity: [51.5, -0.12] }],
  ])("rejects bias %j and says what it should look like", (bias) => {
    expect(parseIntake({ address: "A", bias })).toEqual({
      ok: false,
      error:
        "bias must be an object with an optional country code and an optional proximity { lat, lng }",
    });
  });

  it.each([
    [null, "address is required"],
    [{}, "address is required"],
    [{ address: "" }, "address is required"],
    [{ address: "   " }, "address is required"],
  ])("rejects %j: %s", (body, error) => {
    expect(parseIntake(body)).toEqual({ ok: false, error });
  });

  it.each([
    [-1, "serviceDuration must be a whole number of seconds from 0 to 86400"],
    [1.5, "serviceDuration must be a whole number of seconds from 0 to 86400"],
    [86401, "serviceDuration must be a whole number of seconds from 0 to 86400"],
    ["300", "serviceDuration must be a whole number of seconds from 0 to 86400"],
  ])("rejects serviceDuration %j", (serviceDuration, error) => {
    expect(parseIntake({ address: "A", serviceDuration })).toEqual({ ok: false, error });
  });

  it.each([
    ["timeWindowStart", "tomorrow morning"],
    ["timeWindowStart", "2026-12-28"],
    ["timeWindowEnd", "2026-12-28T12:00:00"],
    ["timeWindowEnd", 1766923200000],
  ])("rejects %s %j that is not a date-time with an offset", (field, value) => {
    expect(parseIntake({ address: "A", [field]: value })).toEqual({
      ok: false,
      error: `${field} must be an ISO 8601 date-time with a time zone, such as 2026-12-28T09:00:00Z`,
    });
  });

  it("rejects a window that ends before it starts", () => {
    expect(
      parseIntake({
        address: "A",
        timeWindowStart: "2026-12-28T12:00:00Z",
        timeWindowEnd: "2026-12-28T09:00:00Z",
      }),
    ).toEqual({ ok: false, error: "timeWindowEnd must be after timeWindowStart" });
  });

  it("rejects a window that starts and ends at the same moment", () => {
    expect(
      parseIntake({
        address: "A",
        timeWindowStart: "2026-12-28T12:00:00Z",
        timeWindowEnd: "2026-12-28T13:00:00+01:00",
      }),
    ).toEqual({ ok: false, error: "timeWindowEnd must be after timeWindowStart" });
  });
});

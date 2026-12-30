import { describe, it, expect, vi } from "vitest";
import {
  ADD_UNREACHABLE,
  EMPTY_INTAKE,
  LONDON_BIAS,
  buildIntakeBody,
  readAddAnswer,
  requestAddDelivery,
} from "./intake-form";

// 30 December 2026 in the local time zone, so the expected ISO strings hold
// wherever the tests run.
const DAY = new Date(2026, 11, 30, 15, 45);
const at = (h: number, m: number, s = 0) => new Date(2026, 11, 30, h, m, s).toISOString();

describe("buildIntakeBody", () => {
  it("sends just the address and the London bias when nothing else is filled in", () => {
    expect(buildIntakeBody({ ...EMPTY_INTAKE, address: "  10 Downing St  " }, DAY)).toEqual({
      ok: true,
      body: { address: "10 Downing St", bias: LONDON_BIAS },
    });
  });

  it("turns a window and minutes on site into the route's fields", () => {
    const result = buildIntakeBody(
      { address: "Oxford Circus", windowStart: "09:00", windowEnd: "12:30", serviceMinutes: "15" },
      DAY,
    );
    expect(result).toEqual({
      ok: true,
      body: {
        address: "Oxford Circus",
        bias: LONDON_BIAS,
        serviceDuration: 900,
        timeWindowStart: at(9, 0),
        timeWindowEnd: at(12, 30),
      },
    });
  });

  it("reads the window on the given day, in local time", () => {
    const result = buildIntakeBody({ ...EMPTY_INTAKE, address: "A", windowStart: "08:15:30" }, DAY);
    expect(result.ok && result.body.timeWindowStart).toBe(at(8, 15, 30));
    expect(result.ok && new Date(result.body.timeWindowStart!).getHours()).toBe(8);
  });

  it("allows either end of the window on its own", () => {
    const from = buildIntakeBody({ ...EMPTY_INTAKE, address: "A", windowStart: "09:00" }, DAY);
    expect(from.ok && from.body).toEqual({ address: "A", bias: LONDON_BIAS, timeWindowStart: at(9, 0) });
    const by = buildIntakeBody({ ...EMPTY_INTAKE, address: "A", windowEnd: "17:00" }, DAY);
    expect(by.ok && by.body).toEqual({ address: "A", bias: LONDON_BIAS, timeWindowEnd: at(17, 0) });
  });

  it("sends 0 minutes on site as 0 seconds", () => {
    const result = buildIntakeBody({ ...EMPTY_INTAKE, address: "A", serviceMinutes: "0" }, DAY);
    expect(result.ok && result.body.serviceDuration).toBe(0);
  });

  it("refuses a window that ends before or when it starts", () => {
    for (const windowEnd of ["08:59", "09:00"]) {
      expect(
        buildIntakeBody({ ...EMPTY_INTAKE, address: "A", windowStart: "09:00", windowEnd }, DAY),
      ).toEqual({ ok: false, error: "The window must end after it starts" });
    }
  });

  it("refuses minutes on site that are not a whole number from 0 to 1440", () => {
    for (const serviceMinutes of ["-5", "2.5", "1441", "ten", "1e2"]) {
      expect(
        buildIntakeBody({ ...EMPTY_INTAKE, address: "A", serviceMinutes }, DAY),
      ).toEqual({
        ok: false,
        error: "Time on site must be a whole number of minutes from 0 to 1440",
      });
    }
  });

  it("refuses a malformed clock time", () => {
    expect(buildIntakeBody({ ...EMPTY_INTAKE, address: "A", windowStart: "25:00" }, DAY)).toEqual({
      ok: false,
      error: "The window start must be a time such as 09:00",
    });
    expect(buildIntakeBody({ ...EMPTY_INTAKE, address: "A", windowEnd: "9am" }, DAY)).toEqual({
      ok: false,
      error: "The window end must be a time such as 12:00",
    });
  });

  it("asks for an address before anything else", () => {
    expect(buildIntakeBody({ ...EMPTY_INTAKE, address: " ", serviceMinutes: "-1" }, DAY)).toEqual({
      ok: false,
      error: "Enter an address",
    });
  });
});

describe("readAddAnswer", () => {
  it("names the stop that was added", async () => {
    const res = Response.json({ id: "d1", address: "Oxford Circus" }, { status: 201 });
    expect(await readAddAnswer(res, "typed")).toEqual({ tone: "ok", text: "Added Oxford Circus" });
  });

  it("shows the route's reason for a 400", async () => {
    const res = Response.json({ error: "Could not geocode address" }, { status: 400 });
    expect(await readAddAnswer(res, "Nowhere")).toEqual({
      tone: "error",
      text: "Could not geocode address",
    });
  });

  it("falls back to the status when the body is not JSON", async () => {
    const res = new Response("<html>Internal Server Error</html>", { status: 500 });
    expect(await readAddAnswer(res, "A")).toEqual({
      tone: "error",
      text: "Could not add the delivery: the server answered HTTP 500",
    });
  });
});

describe("requestAddDelivery", () => {
  it("POSTs the body as JSON to the intake route", async () => {
    const send = vi.fn(async () => Response.json({ address: "A" }, { status: 201 }));
    const body = { address: "A", bias: LONDON_BIAS, serviceDuration: 60 };
    await requestAddDelivery(body, send as unknown as typeof fetch);
    expect(send).toHaveBeenCalledWith("/api/deliveries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  });

  it("says the server could not be reached when fetch throws", async () => {
    const send = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(
      await requestAddDelivery({ address: "A", bias: LONDON_BIAS }, send as unknown as typeof fetch),
    ).toBe(ADD_UNREACHABLE);
  });
});

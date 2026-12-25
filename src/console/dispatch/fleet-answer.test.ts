import { describe, it, expect, vi } from "vitest";
import {
  DISPATCH_UNREACHABLE,
  readFleetAnswer,
  requestFleetDispatch,
} from "./fleet-answer";

describe("readFleetAnswer", () => {
  it("reports how many stops and vans when every van was routed", async () => {
    const res = Response.json({ assigned: 5, vehicles: 2, unrouted: [] });
    expect(await readFleetAnswer(res)).toEqual({
      tone: "ok",
      text: "Dispatched 5 stops across 2 vans",
    });
  });

  it("uses the singular for one stop on one van", async () => {
    const res = Response.json({ assigned: 1, vehicles: 1, unrouted: [] });
    expect((await readFleetAnswer(res)).text).toBe("Dispatched 1 stop across 1 van");
  });

  it("names a van that could not be routed, with the optimizer's reason", async () => {
    const res = Response.json({
      assigned: 3,
      vehicles: 2,
      unrouted: [
        {
          vehicleId: "v1",
          label: "Van West",
          reason: "Route optimizer failed: Mapbox answered HTTP 401 (Not Authorized - Invalid Token)",
        },
      ],
    });
    expect(await readFleetAnswer(res)).toEqual({
      tone: "error",
      text:
        "Dispatched 3 stops across 2 vans. Not routed: Van West (Route optimizer failed: " +
        "Mapbox answered HTTP 401 (Not Authorized - Invalid Token)). Press Optimize on it to retry.",
    });
  });

  it("names every van that could not be routed", async () => {
    const res = Response.json({
      assigned: 4,
      vehicles: 2,
      unrouted: [
        { vehicleId: "v1", label: "Van West", reason: "Route optimizer failed: a" },
        { vehicleId: "v2", label: "Van City", reason: "Route optimizer failed: b" },
      ],
    });
    expect((await readFleetAnswer(res)).text).toBe(
      "Dispatched 4 stops across 2 vans. Not routed: Van West (Route optimizer failed: a); " +
        "Van City (Route optimizer failed: b). Press Optimize on each to retry.",
    );
  });

  it("shows the API's reason for a 409", async () => {
    const error =
      "Nothing to dispatch (no unassigned deliveries or no vehicles with depots)";
    const res = Response.json({ error }, { status: 409 });
    expect(await readFleetAnswer(res)).toEqual({ tone: "error", text: error });
  });

  it("falls back to the status when an error body is not JSON", async () => {
    const res = new Response("<html>Internal Server Error</html>", { status: 500 });
    expect(await readFleetAnswer(res)).toEqual({
      tone: "error",
      text: "Could not dispatch: the server answered HTTP 500",
    });
  });

  it("treats a success without an unrouted list as all routed", async () => {
    const res = Response.json({ assigned: 2, vehicles: 1 });
    expect(await readFleetAnswer(res)).toEqual({
      tone: "ok",
      text: "Dispatched 2 stops across 1 van",
    });
  });
});

describe("requestFleetDispatch", () => {
  it("posts to the fleet dispatch route", async () => {
    const send = vi.fn(async () => Response.json({ assigned: 1, vehicles: 1, unrouted: [] }));
    const notice = await requestFleetDispatch(send);
    expect(send).toHaveBeenCalledWith("/api/dispatch/fleet", { method: "POST" });
    expect(notice.tone).toBe("ok");
  });

  it("says the server could not be reached when fetch rejects", async () => {
    const send = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await requestFleetDispatch(send)).toEqual(DISPATCH_UNREACHABLE);
  });
});

import { describe, it, expect, vi } from "vitest";
import {
  OPTIMIZE_UNREACHABLE,
  readOptimizeAnswer,
  requestOptimize,
} from "./optimize-answer";

describe("readOptimizeAnswer", () => {
  it("reports success for a 200", async () => {
    const notice = await readOptimizeAnswer(Response.json({ routeId: "r1" }));
    expect(notice).toEqual({ tone: "ok", text: "Route optimized" });
  });

  it("shows the API's reason for a 409", async () => {
    const res = Response.json(
      { error: "No depot or no assigned deliveries" },
      { status: 409 },
    );
    expect(await readOptimizeAnswer(res)).toEqual({
      tone: "error",
      text: "No depot or no assigned deliveries",
    });
  });

  it("shows Mapbox's reason for a 502", async () => {
    const error =
      "Route optimizer failed: Mapbox answered HTTP 401 (Not Authorized - Invalid Token)";
    const res = Response.json({ error }, { status: 502 });
    expect(await readOptimizeAnswer(res)).toEqual({ tone: "error", text: error });
  });

  it("falls back to the status when the body is not JSON", async () => {
    const res = new Response("<html>Internal Server Error</html>", { status: 500 });
    expect(await readOptimizeAnswer(res)).toEqual({
      tone: "error",
      text: "Could not optimize: the server answered HTTP 500",
    });
  });

  it("falls back to the status when the JSON has no error message", async () => {
    const res = Response.json({ error: "" }, { status: 503 });
    expect((await readOptimizeAnswer(res)).text).toBe(
      "Could not optimize: the server answered HTTP 503",
    );
  });
});

describe("requestOptimize", () => {
  it("posts to the vehicle's optimize route", async () => {
    const send = vi.fn(async () => Response.json({ routeId: "r1" }));
    const notice = await requestOptimize("van-7", send);
    expect(send).toHaveBeenCalledWith("/api/vehicles/van-7/optimize", { method: "POST" });
    expect(notice.tone).toBe("ok");
  });

  it("says the server could not be reached when fetch rejects", async () => {
    const send = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await requestOptimize("van-7", send)).toEqual(OPTIMIZE_UNREACHABLE);
  });
});

import { describe, expect, it } from "vitest";
import { NO_TOKEN_REASON, mapErrorReason, missingTokenReason } from "./availability";

describe("missingTokenReason", () => {
  it("is null for a token", () => {
    expect(missingTokenReason("pk.abc")).toBeNull();
  });

  it("names the variable when the token is missing, empty or blank", () => {
    expect(missingTokenReason(undefined)).toBe(NO_TOKEN_REASON);
    expect(missingTokenReason("")).toBe(NO_TOKEN_REASON);
    expect(missingTokenReason("  \n")).toBe(NO_TOKEN_REASON);
    expect(NO_TOKEN_REASON).toContain("NEXT_PUBLIC_MAPBOX_TOKEN");
  });
});

describe("mapErrorReason", () => {
  it("passes on mapbox-gl's message", () => {
    expect(mapErrorReason(new Error("Failed to initialize WebGL"))).toBe(
      "Map unavailable: Failed to initialize WebGL",
    );
  });

  it("copes with a thrown string or an error with no message", () => {
    expect(mapErrorReason("boom")).toBe("Map unavailable: boom");
    expect(mapErrorReason(new Error(""))).toBe(
      "Map unavailable: the map could not be built",
    );
    expect(mapErrorReason(undefined)).toBe(
      "Map unavailable: the map could not be built",
    );
  });
});

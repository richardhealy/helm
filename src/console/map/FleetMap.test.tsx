// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FleetMap } from "./FleetMap";
import { NO_TOKEN_REASON } from "./availability";

// React only runs effects inside act() when this flag is set.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllEnvs();
});

function mount() {
  act(() => {
    root.render(<FleetMap vehicles={[]} routes={[]} stops={[]} />);
  });
}

describe("FleetMap", () => {
  it("shows a notice instead of throwing when NEXT_PUBLIC_MAPBOX_TOKEN is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_MAPBOX_TOKEN", "");
    expect(mount).not.toThrow();
    expect(host.textContent).toContain(NO_TOKEN_REASON);
  });

  it("treats a token of only spaces as unset", () => {
    vi.stubEnv("NEXT_PUBLIC_MAPBOX_TOKEN", "   ");
    expect(mount).not.toThrow();
    expect(host.textContent).toContain(NO_TOKEN_REASON);
  });

  it("shows Mapbox's reason when the map cannot be built", () => {
    // jsdom has no WebGL, so mapbox-gl refuses to build a map even with a
    // token: the same path a browser without WebGL takes.
    vi.stubEnv("NEXT_PUBLIC_MAPBOX_TOKEN", "pk.test");
    expect(mount).not.toThrow();
    expect(host.textContent).toMatch(/^Map unavailable: .+/);
    expect(host.textContent).not.toContain(NO_TOKEN_REASON);
  });
});

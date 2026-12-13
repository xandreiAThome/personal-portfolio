import { describe, expect, it } from "vitest";
import { homeSkyTime, sceneMode, showAccessibleModeOption } from "./scene-mode";

describe("sceneMode", () => {
  it("shows the live 3D scene by default when the browser has WebGL, even if OS reduced motion is on", () => {
    expect(sceneMode({ webgl: true, accessibleMode: false, failed: false })).toBe("live");
  });

  it("shows the static image when the browser has no WebGL", () => {
    expect(sceneMode({ webgl: false, accessibleMode: false, failed: false })).toBe("static");
  });

  it("shows the static image when the visitor opts into accessible mode", () => {
    expect(sceneMode({ webgl: true, accessibleMode: true, failed: false })).toBe("static");
  });

  it("falls back to the static image when the live scene broke", () => {
    expect(sceneMode({ webgl: true, accessibleMode: false, failed: true })).toBe("static");
  });

  it("waits while the browser has not checked WebGL, as on the server", () => {
    expect(sceneMode({ webgl: null, accessibleMode: false, failed: false })).toBe("pending");
  });

  it("does not wait for a WebGL check when accessible mode is already enabled", () => {
    expect(sceneMode({ webgl: null, accessibleMode: true, failed: false })).toBe("static");
  });
});

describe("showAccessibleModeOption", () => {
  it("offers the accessible mode option only when reduced motion is detected and live WebGL is available", () => {
    expect(showAccessibleModeOption({ webgl: true, reducedMotion: true, failed: false })).toBe(true);
    expect(showAccessibleModeOption({ webgl: true, reducedMotion: false, failed: false })).toBe(false);
    expect(showAccessibleModeOption({ webgl: true, reducedMotion: null, failed: false })).toBe(false);
    expect(showAccessibleModeOption({ webgl: false, reducedMotion: true, failed: false })).toBe(false);
    expect(showAccessibleModeOption({ webgl: null, reducedMotion: true, failed: false })).toBe(false);
    expect(showAccessibleModeOption({ webgl: true, reducedMotion: true, failed: true })).toBe(false);
  });
});

describe("homeSkyTime", () => {
  const visit = new Date("2027-03-01T09:30:00Z");

  it("is the moment of the visit when the live scene draws the sky", () => {
    expect(homeSkyTime("live", visit)).toEqual(visit);
    expect(homeSkyTime("pending", visit)).toEqual(visit);
  });

  it("is the capture time of the static image when the static image shows", () => {
    // The static image shows the sky above Manila at 10:00 PM on 10 December 2026.
    expect(homeSkyTime("static", visit)).toEqual(new Date("2026-12-10T14:00:00Z"));
  });
});

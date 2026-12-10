import { describe, expect, it } from "vitest";
import { sceneMode } from "./scene-mode";

describe("sceneMode", () => {
  it("shows the live scene when the browser has WebGL and the visitor allows motion", () => {
    expect(sceneMode({ webgl: true, reducedMotion: false, failed: false })).toBe("live");
  });

  it("shows the static image when the browser has no WebGL", () => {
    expect(sceneMode({ webgl: false, reducedMotion: false, failed: false })).toBe("static");
  });

  it("shows the static image when the visitor asks for reduced motion, so the camera never flies", () => {
    expect(sceneMode({ webgl: true, reducedMotion: true, failed: false })).toBe("static");
  });

  it("falls back to the static image when the live scene broke", () => {
    expect(sceneMode({ webgl: true, reducedMotion: false, failed: true })).toBe("static");
  });

  it("waits while the browser has not checked WebGL or the motion setting, as on the server", () => {
    expect(sceneMode({ webgl: null, reducedMotion: false, failed: false })).toBe("pending");
    expect(sceneMode({ webgl: true, reducedMotion: null, failed: false })).toBe("pending");
  });

  it("does not wait for a WebGL check when the visitor asks for reduced motion", () => {
    expect(sceneMode({ webgl: null, reducedMotion: true, failed: false })).toBe("static");
  });
});

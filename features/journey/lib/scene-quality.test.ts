import { describe, expect, it } from "vitest";
import {
  FULL_QUALITY,
  nextQuality,
  pinnedQuality,
  qualitySettings,
  startingQuality,
  trustsFrameRateVerdict,
} from "./scene-quality";

describe("scene quality", () => {
  it("draws every particle with bloom at full quality", () => {
    expect(qualitySettings(FULL_QUALITY)).toMatchObject({ particleShare: 1, bloom: true });
  });

  it("first draws fewer particles on a low frame rate, and keeps the bloom", () => {
    const settings = qualitySettings(nextQuality(FULL_QUALITY, "decline"));
    expect(settings.particleShare).toBeLessThan(1);
    expect(settings.bloom).toBe(true);
  });

  it("then turns off the bloom, and stays there on a still lower frame rate", () => {
    let quality = FULL_QUALITY;
    for (let i = 0; i < 4; i++) quality = nextQuality(quality, "decline");
    const settings = qualitySettings(quality);
    expect(settings.particleShare).toBeLessThan(1);
    expect(settings.bloom).toBe(false);
  });

  it("steps down in order on a low frame rate: fewer particles, fewer pixels, then no bloom, then flat Plates", () => {
    const steps = [FULL_QUALITY];
    for (let i = 0; i < 4; i++) steps.push(nextQuality(steps[i], "decline"));
    expect(steps.map(qualitySettings)).toEqual([
      { particleShare: 1, bloom: true, maxPixelRatio: 2, flatPlates: false },
      { particleShare: 0.5, bloom: true, maxPixelRatio: 1.5, flatPlates: false },
      { particleShare: 0.5, bloom: true, maxPixelRatio: 1, flatPlates: false },
      { particleShare: 0.5, bloom: false, maxPixelRatio: 1, flatPlates: false },
      { particleShare: 0.5, bloom: false, maxPixelRatio: 1, flatPlates: true },
    ]);
    // Flat Plates is the last step.
    expect(nextQuality(steps[4], "decline")).toMatchObject({ level: steps[4].level });
  });

  it("keeps the bloom until the pixel ratio is at its lowest", () => {
    let quality = FULL_QUALITY;
    while (qualitySettings(quality).bloom) quality = nextQuality(quality, "decline");
    let lastWithBloom = FULL_QUALITY;
    for (let level = 0; level < quality.level; level++) lastWithBloom = { ...FULL_QUALITY, level };
    expect(qualitySettings(lastWithBloom)).toMatchObject({ bloom: true, maxPixelRatio: 1, particleShare: 0.5 });
  });

  it("steps back up when the frame rate recovers, but not above full quality", () => {
    let low = FULL_QUALITY;
    for (let i = 0; i < 3; i++) low = nextQuality(low, "decline");
    expect(qualitySettings(low).bloom).toBe(false);
    expect(qualitySettings(nextQuality(low, "incline")).bloom).toBe(true);
    expect(nextQuality(FULL_QUALITY, "incline")).toEqual(FULL_QUALITY);
  });

  it("settles at the level it is at when the level keeps flipping", () => {
    // full -> fewer particles -> full -> fewer particles -> full: four real changes.
    let quality = FULL_QUALITY;
    for (const event of ["decline", "incline", "decline", "incline"] as const) quality = nextQuality(quality, event);
    expect(quality).toMatchObject({ level: 0, settled: true });
    // After it settles, a single verdict no longer changes the level.
    expect(nextQuality(quality, "incline").level).toBe(0);
    expect(nextQuality(quality, "decline")).toEqual(quality);
  });

  /** Flips the quality down, up, down, down: it settles one level above the no-bloom level. */
  function settledLow() {
    let quality = { ...FULL_QUALITY, level: 2 };
    for (const event of ["decline", "incline", "decline", "decline"] as const) quality = nextQuality(quality, event);
    return quality;
  }

  it("lets a settled quality try one level better after 20 s of good frame rates", () => {
    let quality = settledLow();
    expect(quality).toMatchObject({ level: 4, settled: true });
    for (let i = 0; i < 7; i++) quality = nextQuality(quality, "incline");
    expect(quality.level).toBe(4);
    quality = nextQuality(quality, "incline");
    expect(quality).toMatchObject({ level: 3, settled: false });
  });

  it("starts the run of good frame rates again after a low one", () => {
    let quality = settledLow();
    for (let i = 0; i < 7; i++) quality = nextQuality(quality, "incline");
    quality = nextQuality(quality, "decline");
    for (let i = 0; i < 7; i++) quality = nextQuality(quality, "incline");
    expect(quality.level).toBe(4);
  });

  it("settles again one level down when the better level is too slow, and waits twice as long to try again", () => {
    let quality = settledLow();
    for (let i = 0; i < 8; i++) quality = nextQuality(quality, "incline");
    quality = nextQuality(quality, "decline");
    expect(quality).toMatchObject({ level: 4, settled: true, retries: 1 });
    for (let i = 0; i < 15; i++) quality = nextQuality(quality, "incline");
    expect(quality.level).toBe(4);
    quality = nextQuality(quality, "incline");
    expect(quality.level).toBe(3);
  });

  it("turns the bloom back on after a slow moment locked it off", () => {
    // Regression: four flips settled the quality without bloom for the rest of the visit.
    // Fewer particles -> fewer pixels -> no bloom -> fewer pixels -> no bloom: four real changes.
    let quality = { ...FULL_QUALITY, level: 1 };
    for (const event of ["decline", "decline", "incline", "decline"] as const) quality = nextQuality(quality, event);
    expect(quality).toMatchObject({ level: 3, settled: true });
    expect(qualitySettings(quality).bloom).toBe(false);
    for (let i = 0; i < 8; i++) quality = nextQuality(quality, "incline");
    expect(qualitySettings(quality).bloom).toBe(true);
  });

  it("does not count a step up at full quality as a flip, so it never settles the quality there", () => {
    let quality = FULL_QUALITY;
    for (let i = 0; i < 10; i++) quality = nextQuality(quality, "incline");
    expect(quality.settled).toBe(false);
    expect(nextQuality(quality, "decline").level).toBe(1);
  });

  it("does not count a step down at the last level as a flip", () => {
    let quality = FULL_QUALITY;
    for (let i = 0; i < 10; i++) quality = nextQuality(quality, "decline");
    // Four real steps down to flat Plates. The six steps past the last level do not count.
    expect(quality).toMatchObject({ level: 4, flips: 4 });
  });

  it("does not trust a frame rate verdict whose window overlaps a Flight", () => {
    const now = 100_000;
    // The camera moved 1 s ago: the verdict measured the Flight's slow frames.
    expect(trustsFrameRateVerdict(now - 1_000, now)).toBe(false);
    // The camera moved just before a window that slow frames stretched past 2.5 s.
    expect(trustsFrameRateVerdict(now - 3_000, now)).toBe(false);
    // No Flight yet, or the last Flight ended long before the window began.
    expect(trustsFrameRateVerdict(null, now)).toBe(true);
    expect(trustsFrameRateVerdict(now - 10_000, now)).toBe(true);
  });

  it("keeps the bloom after a slow Flight on a fast computer", () => {
    // Regression: the Projects-to-Skills Flight lowered the quality, and the
    // monitor then settled at the lowest level for the rest of the visit.
    const verdicts: { atMs: number; event: "decline" | "incline" }[] = [
      { atMs: 2_500, event: "incline" },
      { atMs: 5_000, event: "incline" },
      { atMs: 7_500, event: "decline" }, // measured during the Flight
      { atMs: 10_000, event: "decline" }, // measured partly during the Flight
      { atMs: 12_500, event: "incline" },
      { atMs: 15_000, event: "incline" },
      { atMs: 17_500, event: "incline" },
    ];
    const lastFlightMs = (atMs: number) => (atMs >= 8_000 ? 8_000 : atMs >= 5_500 ? atMs : null);
    let quality = FULL_QUALITY;
    for (const { atMs, event } of verdicts) {
      if (trustsFrameRateVerdict(lastFlightMs(atMs), atMs)) quality = nextQuality(quality, event);
    }
    expect(qualitySettings(quality).bloom).toBe(true);
    expect(quality.settled).toBe(false);
  });

  it("starts a desktop computer at full quality", () => {
    expect(startingQuality({ cores: 8, touchScreen: false })).toEqual(FULL_QUALITY);
  });

  it("starts a phone or a computer with few cores with fewer particles and no bloom, and the monitor can step it up", () => {
    for (const device of [
      { cores: 8, touchScreen: true },
      { cores: 4, touchScreen: false },
    ]) {
      const start = startingQuality(device);
      expect(qualitySettings(start).particleShare).toBeLessThan(1);
      expect(qualitySettings(start).bloom).toBe(false);
      // A phone starts with tilted Plates; only a measured low frame rate flattens them.
      expect(qualitySettings(start).flatPlates).toBe(false);
      expect(qualitySettings(nextQuality(start, "incline")).bloom).toBe(true);
    }
  });

  it("pins a quality step from the `quality` URL parameter, so the monitor never changes it", () => {
    const flat = pinnedQuality("4")!;
    expect(qualitySettings(flat).flatPlates).toBe(true);
    let quality = flat;
    for (let i = 0; i < 100; i++) quality = nextQuality(quality, "incline");
    expect(quality).toEqual(flat);
    expect(pinnedQuality("0")).toMatchObject({ level: 0, pinned: true });
  });

  it("ignores a missing or unknown `quality` URL parameter", () => {
    for (const param of [null, "", "5", "-1", "1.5", "high"]) expect(pinnedQuality(param)).toBeNull();
  });
});

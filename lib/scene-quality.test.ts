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

  it("steps down in order on a low frame rate: fewer particles, then no bloom, then flat Plates", () => {
    const steps = [FULL_QUALITY];
    for (let i = 0; i < 3; i++) steps.push(nextQuality(steps[i], "decline"));
    expect(steps.map(qualitySettings).map(({ particleShare, bloom, flatPlates }) => ({ particleShare, bloom, flatPlates }))).toEqual([
      { particleShare: 1, bloom: true, flatPlates: false },
      { particleShare: 0.5, bloom: true, flatPlates: false },
      { particleShare: 0.5, bloom: false, flatPlates: false },
      { particleShare: 0.5, bloom: false, flatPlates: true },
    ]);
    // Flat Plates is the last step.
    expect(nextQuality(steps[3], "decline")).toMatchObject({ level: steps[3].level });
  });

  it("draws fewer pixels on a sharp screen as the quality goes down", () => {
    const fewer = nextQuality(FULL_QUALITY, "decline");
    const lowest = nextQuality(fewer, "decline");
    expect(qualitySettings(FULL_QUALITY).maxPixelRatio).toBe(2);
    expect(qualitySettings(fewer).maxPixelRatio).toBeLessThan(2);
    expect(qualitySettings(lowest).maxPixelRatio).toBe(1);
  });

  it("steps back up when the frame rate recovers, but not above full quality", () => {
    const low = nextQuality(nextQuality(FULL_QUALITY, "decline"), "decline");
    expect(qualitySettings(nextQuality(low, "incline")).bloom).toBe(true);
    expect(nextQuality(FULL_QUALITY, "incline")).toEqual(FULL_QUALITY);
  });

  it("settles at the level it is at when the level keeps flipping", () => {
    // full -> fewer particles -> full -> fewer particles -> full: four real changes.
    let quality = FULL_QUALITY;
    for (const event of ["decline", "incline", "decline", "incline"] as const) quality = nextQuality(quality, event);
    expect(quality).toMatchObject({ level: 0, settled: true });
    // After it settles, the level no longer changes.
    expect(nextQuality(quality, "incline")).toEqual(quality);
    expect(nextQuality(quality, "decline")).toEqual(quality);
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
    expect(quality.settled).toBe(false);
    expect(qualitySettings(nextQuality(quality, "incline")).flatPlates).toBe(false);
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

  it("pins a quality step from the `quality` URL parameter, so the monitor no longer changes it", () => {
    const flat = pinnedQuality("3")!;
    expect(qualitySettings(flat).flatPlates).toBe(true);
    expect(nextQuality(flat, "incline")).toEqual(flat);
    expect(pinnedQuality("0")).toMatchObject({ level: 0, settled: true });
  });

  it("ignores a missing or unknown `quality` URL parameter", () => {
    for (const param of [null, "", "4", "-1", "1.5", "high"]) expect(pinnedQuality(param)).toBeNull();
  });
});

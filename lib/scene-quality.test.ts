import { describe, expect, it } from "vitest";
import { FULL_QUALITY, nextQuality, pinnedQuality, qualitySettings, startingQuality } from "./scene-quality";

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

  it("settles at the lowest level it reached when the frame rate keeps flipping", () => {
    // full -> fewer particles -> full, then the monitor gives up.
    const flipped = nextQuality(nextQuality(FULL_QUALITY, "decline"), "incline");
    const settled = nextQuality(flipped, "settle");
    expect(qualitySettings(settled).particleShare).toBeLessThan(1);
    // After it settles, the level no longer changes.
    expect(nextQuality(settled, "incline")).toEqual(settled);
    expect(nextQuality(settled, "decline")).toEqual(settled);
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
    expect(pinnedQuality("0")).toEqual({ level: 0, lowest: 0, settled: true });
  });

  it("ignores a missing or unknown `quality` URL parameter", () => {
    for (const param of [null, "", "4", "-1", "1.5", "high"]) expect(pinnedQuality(param)).toBeNull();
  });
});

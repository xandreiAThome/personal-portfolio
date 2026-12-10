import { describe, expect, it } from "vitest";
import { FULL_QUALITY, nextQuality, qualitySettings, startingQuality } from "./scene-quality";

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
      expect(qualitySettings(nextQuality(start, "incline")).bloom).toBe(true);
    }
  });
});

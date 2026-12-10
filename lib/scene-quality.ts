/** How much the scene draws. */
export interface QualitySettings {
  /** The share of the star and galaxy particles that the scene draws, from 0 to 1. */
  particleShare: number;
  bloom: boolean;
  /** The most device pixels the canvas draws for each CSS pixel. */
  maxPixelRatio: number;
}

/** The quality levels, best first. On a low frame rate the scene steps down one level. */
const LEVELS: readonly QualitySettings[] = [
  { particleShare: 1, bloom: true, maxPixelRatio: 2 },
  { particleShare: 0.5, bloom: true, maxPixelRatio: 1.5 },
  { particleShare: 0.5, bloom: false, maxPixelRatio: 1 },
];

export interface Quality {
  /** An index in `LEVELS`. */
  level: number;
  /** The lowest level so far (the highest index). */
  lowest: number;
  /** True when the level no longer changes. */
  settled: boolean;
}

export const FULL_QUALITY: Quality = { level: 0, lowest: 0, settled: false };

/**
 * What the performance monitor reports: the frame rate went down or up, or
 * it keeps flipping between the two, so the monitor stops.
 */
export type FrameRateEvent = "decline" | "incline" | "settle";

/**
 * The quality after a frame rate change. A low frame rate first lowers the
 * particle count, then turns off the bloom. When the frame rate keeps
 * flipping, the quality settles at the lowest level it reached, so the scene
 * does not keep changing.
 */
export function nextQuality(quality: Quality, event: FrameRateEvent): Quality {
  if (quality.settled) return quality;
  if (event === "settle") return { level: quality.lowest, lowest: quality.lowest, settled: true };
  const step = event === "decline" ? 1 : -1;
  const level = Math.min(Math.max(quality.level + step, 0), LEVELS.length - 1);
  return { level, lowest: Math.max(level, quality.lowest), settled: false };
}

export function qualitySettings(quality: Quality): QualitySettings {
  return LEVELS[quality.level];
}

/** What the browser tells about the device. */
export interface Device {
  /** `navigator.hardwareConcurrency`. */
  cores: number;
  /** True if the main pointer is a finger, as on a phone or a tablet. */
  touchScreen: boolean;
}

/**
 * The quality to start with, before the performance monitor has measured the
 * frame rate. Phones and computers with few cores start at the lowest level:
 * fewer particles and no bloom. The monitor can step them up.
 */
export function startingQuality({ cores, touchScreen }: Device): Quality {
  if (!touchScreen && cores > 4) return FULL_QUALITY;
  const lowest = LEVELS.length - 1;
  return { level: lowest, lowest, settled: false };
}

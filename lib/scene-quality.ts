/** How much the scene draws. */
export interface QualitySettings {
  /** The share of the star and galaxy particles that the scene draws, from 0 to 1. */
  particleShare: number;
  bloom: boolean;
  /** The most device pixels the canvas draws for each CSS pixel. */
  maxPixelRatio: number;
  /** True when Plates face the screen with no 3D tilt. */
  flatPlates: boolean;
}

/**
 * The quality levels, best first. On a low frame rate the scene steps down one
 * level. The bloom is the look of the scene, so it goes last: the scene first
 * draws fewer particles and fewer pixels, and the bloom costs little at a
 * pixel ratio of 1.
 */
const LEVELS: readonly QualitySettings[] = [
  { particleShare: 1, bloom: true, maxPixelRatio: 2, flatPlates: false },
  { particleShare: 0.5, bloom: true, maxPixelRatio: 1.5, flatPlates: false },
  { particleShare: 0.5, bloom: true, maxPixelRatio: 1, flatPlates: false },
  { particleShare: 0.5, bloom: false, maxPixelRatio: 1, flatPlates: false },
  { particleShare: 0.5, bloom: false, maxPixelRatio: 1, flatPlates: true },
];

/** The level that phones start at: fewer particles and no bloom, but tilted Plates. */
const NO_BLOOM_LEVEL = 3;

export interface Quality {
  /** An index in `LEVELS`. */
  level: number;
  /** How many times the level changed. */
  flips: number;
  /** True when the level changes only after a long run of good frame rates. */
  settled: boolean;
  /** True when the `quality` URL parameter pins the level, so it never changes. */
  pinned: boolean;
  /** How many good frame rate verdicts in a row came since the quality settled. */
  goodStreak: number;
  /** How many times a settled quality tried a better level. */
  retries: number;
}

export const FULL_QUALITY: Quality = {
  level: 0,
  flips: 0,
  settled: false,
  pinned: false,
  goodStreak: 0,
  retries: 0,
};

/** After this many level changes, the level settles where it is. */
const MAX_FLIPS = 4;

/**
 * How many good frame rate verdicts in a row a settled quality needs before it
 * tries one level better. A verdict measures 2.5 s, so 8 is 20 s. Each retry
 * doubles the count, so a device at the edge of a level does not flip often.
 */
const RETRY_STREAK = 8;

/** What the performance monitor reports: the frame rate went down or up. */
export type FrameRateEvent = "decline" | "incline";

/**
 * The quality after a frame rate change. A low frame rate first lowers the
 * particle count and the pixel ratio, then turns off the bloom, then flattens
 * the Plates. When the level keeps flipping, it settles at the level it is at,
 * so the scene does not keep changing. A step past the best or the last level
 * changes nothing and does not count as a flip.
 *
 * A settled quality is not final: after a long run of good verdicts it tries
 * one level better. One more low verdict there settles it again one level
 * down, and the next try needs twice the run.
 */
export function nextQuality(quality: Quality, event: FrameRateEvent): Quality {
  if (quality.pinned) return quality;
  if (quality.settled) return nextSettledQuality(quality, event);
  const step = event === "decline" ? 1 : -1;
  const level = Math.min(Math.max(quality.level + step, 0), LEVELS.length - 1);
  if (level === quality.level) return quality;
  const flips = quality.flips + 1;
  return { ...quality, level, flips, settled: flips >= MAX_FLIPS, goodStreak: 0 };
}

function nextSettledQuality(quality: Quality, event: FrameRateEvent): Quality {
  if (event === "decline") return quality.goodStreak === 0 ? quality : { ...quality, goodStreak: 0 };
  if (quality.level === 0) return quality;
  const goodStreak = quality.goodStreak + 1;
  if (goodStreak < RETRY_STREAK * 2 ** quality.retries) return { ...quality, goodStreak };
  return {
    ...quality,
    level: quality.level - 1,
    // One more flip settles it again.
    flips: MAX_FLIPS - 1,
    settled: false,
    goodStreak: 0,
    retries: quality.retries + 1,
  };
}

/**
 * How long ago a Flight can have moved the camera and still be inside the
 * window that a monitor verdict measured. The monitor measures 10 samples of
 * at least 250 ms, so 2.5 s, and slow frames make each sample longer. Twice
 * that is a safe bound.
 */
const FLIGHT_IN_WINDOW_MS = 5_000;

/**
 * True when a frame rate verdict of the performance monitor can change the
 * quality. A Flight draws slow frames that do not show a slow device, so a
 * verdict whose window overlaps a Flight does not count. `lastFlightMs` is the
 * last time a Flight moved the camera, or `null` if none did.
 */
export function trustsFrameRateVerdict(lastFlightMs: number | null, nowMs: number): boolean {
  return lastFlightMs === null || nowMs - lastFlightMs >= FLIGHT_IN_WINDOW_MS;
}

export function qualitySettings(quality: Pick<Quality, "level">): QualitySettings {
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
 * frame rate. Phones and computers with few cores start with fewer particles
 * and no bloom, but with tilted Plates: only a measured low frame rate
 * flattens the Plates. The monitor can step them up or down.
 */
export function startingQuality({ cores, touchScreen }: Device): Quality {
  if (!touchScreen && cores > 4) return FULL_QUALITY;
  return { ...FULL_QUALITY, level: NO_BLOOM_LEVEL };
}

/**
 * The quality step that the `quality` URL parameter pins, such as `?quality=4`
 * for flat Plates, for screenshots and for testing on a slow device. The step
 * is pinned, so the performance monitor does not change it. `null` when the
 * parameter is missing or is not a step.
 */
export function pinnedQuality(param: string | null): Quality | null {
  if (param === null || !/^\d+$/.test(param)) return null;
  const level = Number(param);
  if (level >= LEVELS.length) return null;
  return { ...FULL_QUALITY, level, settled: true, pinned: true };
}

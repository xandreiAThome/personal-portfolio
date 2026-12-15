import { projectsIntroFrame } from "@/features/journey/lib/star-flight";
import type { SceneLayout } from "@/features/sky/lib/layout";
import { add, scale, type Vec3 } from "@/features/sky/lib/vector";

/** Eridians have five-fold radial symmetry. */
export const ROCKY_LEG_COUNT = 5;

/** World-space radius of Rocky's xenonite EVA sphere (larger on desktop, compact on mobile). */
export const ROCKY_SPHERE_RADIUS = 135;

export function rockySphereRadius(narrow: boolean): number {
  return narrow ? ROCKY_SPHERE_RADIUS : 215;
}

/** Duration of a click/tap "jazz hands" wave pulse, in seconds. */
export const ROCKY_WAVE_PULSE_SECONDS = 2.2;

/**
 * Anchor position for Rocky in the Projects Intro Hold framing:
 * - Desktop (`narrow = false`): upper-right of the nearby-stars shell so he
 *   never overlaps the left-side Intro Plate, the Sun, or the bottom landmark label.
 * - Mobile (`narrow = true`): upper-right of the narrow upper-middle cluster,
 *   clear of the bottom caption.
 */
export function rockyAnchorPosition(layout: SceneLayout, narrow: boolean): Vec3 {
  const { right, up, forward } = projectsIntroFrame(layout, narrow);
  const rightOffset = narrow ? 240 : 540;
  const upOffset = narrow ? 320 : 290;
  const depthOffset = narrow ? -220 : -320;

  return add(
    add(scale(right, rightOffset), scale(up, upOffset)),
    scale(forward, depthOffset),
  );
}

export interface RockyDriftPose {
  /** Local zero-G drift offset in scene units. */
  offset: Vec3;
  /** Gentle zero-G tumble Euler angles in radians `[rx, ry, rz]`. */
  rotation: Vec3;
  /** Per-leg elevation angles in radians (5 legs, indices 0 and 1 wave on interaction). */
  legElevations: [number, number, number, number, number];
  /** Per-leg wrist/forearm wiggle for "jazz hands" when waving. */
  handWiggle: number;
}

/**
 * Deterministic zero-G drift, slow tumble, and leg articulation for Rocky.
 * When `waveIntensity` > 0, the two front legs lift into a gentle "jazz hands" wave.
 */
export function rockyDriftPose(elapsedSeconds: number, waveIntensity: number): RockyDriftPose {
  const wave = Math.max(0, Math.min(1, waveIntensity));

  const offset: Vec3 = [
    Math.sin(elapsedSeconds * 0.27) * 24 + Math.cos(elapsedSeconds * 0.13) * 10,
    Math.cos(elapsedSeconds * 0.31) * 20,
    Math.sin(elapsedSeconds * 0.19 + 1.1) * 16,
  ];

  const rotation: Vec3 = [
    0.22 + Math.sin(elapsedSeconds * 0.23) * 0.16,
    elapsedSeconds * 0.11 + Math.sin(elapsedSeconds * 0.17) * 0.2,
    Math.cos(elapsedSeconds * 0.21) * 0.14,
  ];

  const jazzLift = wave * 0.68;
  const jazzOsc = wave * Math.sin(elapsedSeconds * 8.5) * 0.18;

  const legElevations: [number, number, number, number, number] = [
    Math.sin(elapsedSeconds * 0.85) * 0.08 + jazzLift + jazzOsc,
    Math.sin(elapsedSeconds * 0.85 + 1.2) * 0.08 + jazzLift - jazzOsc,
    Math.sin(elapsedSeconds * 0.85 + 2.4) * 0.08,
    Math.sin(elapsedSeconds * 0.85 + 3.6) * 0.08,
    Math.sin(elapsedSeconds * 0.85 + 4.8) * 0.08,
  ];

  const handWiggle = wave * Math.sin(elapsedSeconds * 14) * 0.32;

  return { offset, rotation, legElevations, handWiggle };
}

/**
 * Smoothly steps Rocky's wave intensity in `[0, 1]` and counts down any active
 * click/tap pulse duration.
 */
export function stepWaveIntensity(
  current: number,
  hovered: boolean,
  pulseRemaining: number,
  dt: number,
): { intensity: number; pulseRemaining: number } {
  const nextPulse = Math.max(0, pulseRemaining - Math.max(0, dt));
  const target = hovered || nextPulse > 0 ? 1 : 0;
  const rate = target > current ? 5.5 : 3.2;
  const alpha = 1 - Math.exp(-rate * Math.max(0, dt));
  const intensity = Math.max(0, Math.min(1, current + (target - current) * alpha));
  return { intensity, pulseRemaining: nextPulse };
}

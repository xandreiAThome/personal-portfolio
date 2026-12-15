import { describe, expect, it } from "vitest";
import { sceneLayout } from "@/features/sky/lib/layout";
import { projectsIntroFrame } from "@/features/journey/lib/star-flight";
import { dot, length, sub } from "@/features/sky/lib/vector";
import {
  ROCKY_LEG_COUNT,
  applyRockyNudge,
  createRockyNudge,
  rockyAnchorPosition,
  rockyDriftPose,
  stepRockyNudge,
  stepWaveIntensity,
} from "./rocky";

describe("rockyAnchorPosition", () => {
  const layout = sceneLayout(new Date("2026-06-01T12:00:00Z"));

  it("places Rocky off to the upper-right of the Sun in the desktop Projects Intro frame", () => {
    const frame = projectsIntroFrame(layout, false);
    const pos = rockyAnchorPosition(layout, false);

    // Offset from the Sun ([0, 0, 0]) projected onto the Intro Hold camera basis
    const rightOffset = dot(pos, frame.right);
    const upOffset = dot(pos, frame.up);

    expect(rightOffset).toBeGreaterThan(200);
    expect(upOffset).toBeGreaterThan(100);
    // Should sit well away from the Sun so it never crowds the center
    expect(length(pos)).toBeGreaterThan(250);
  });

  it("places Rocky in the upper frame on narrow mobile screens", () => {
    const frame = projectsIntroFrame(layout, true);
    const pos = rockyAnchorPosition(layout, true);

    const upOffset = dot(pos, frame.up);
    expect(upOffset).toBeGreaterThan(150);
    // Distinct from desktop placement so narrow framing stays balanced
    const desktopPos = rockyAnchorPosition(layout, false);
    expect(length(sub(pos, desktopPos))).toBeGreaterThan(50);
  });
});

describe("rockyDriftPose", () => {
  it("produces gentle bounded zero-G drift and 5 leg poses", () => {
    const pose0 = rockyDriftPose(0, 0);
    const pose1 = rockyDriftPose(4, 0);

    expect(pose0.legElevations).toHaveLength(ROCKY_LEG_COUNT);
    expect(ROCKY_LEG_COUNT).toBe(5);
    // Drift stays bounded and moves over time
    expect(length(pose0.offset)).toBeLessThan(60);
    expect(length(sub(pose1.offset, pose0.offset))).toBeGreaterThan(1);
  });

  it("raises the two front legs into a jazz-hands wave when waveIntensity > 0", () => {
    const idle = rockyDriftPose(1.5, 0);
    const waving = rockyDriftPose(1.5, 1);

    // Front two legs (indices 0 and 1) lift significantly when waving
    expect(waving.legElevations[0]).toBeGreaterThan(idle.legElevations[0] + 0.3);
    expect(waving.legElevations[1]).toBeGreaterThan(idle.legElevations[1] + 0.3);
    // Back legs stay relatively calm
    expect(Math.abs(waving.legElevations[3] - idle.legElevations[3])).toBeLessThan(0.15);
  });
});

describe("stepWaveIntensity", () => {
  it("ramps smoothly toward 1 when hovered and decays toward 0 when idle", () => {
    const ramped = stepWaveIntensity(0, true, 0, 0.25);
    expect(ramped.intensity).toBeGreaterThan(0.3);
    expect(ramped.intensity).toBeLessThanOrEqual(1);

    const decayed = stepWaveIntensity(1, false, 0, 0.25);
    expect(decayed.intensity).toBeLessThan(0.7);
    expect(decayed.intensity).toBeGreaterThanOrEqual(0);
  });

  it("holds wave active while a click/tap pulse is remaining and counts it down", () => {
    const active = stepWaveIntensity(0.2, false, 1.5, 0.5);
    expect(active.intensity).toBeGreaterThan(0.5);
    expect(active.pulseRemaining).toBeCloseTo(1.0, 5);

    const finished = stepWaveIntensity(0.8, false, 0.2, 0.5);
    expect(finished.pulseRemaining).toBe(0);
  });
});

describe("rocky nudge physics", () => {
  it("displaces Rocky when nudged and smoothly damps back toward rest", () => {
    let state = createRockyNudge();
    state = applyRockyNudge(state, 0.5, 0, [1, 0, 0], [0, 1, 0]);
    // Clicking right of center nudges Rocky slightly left (-X)
    state = stepRockyNudge(state, 0.1);
    expect(state.offset[0]).toBeLessThan(-5);

    // Over several seconds, damped spring brings him smoothly back near origin
    for (let i = 0; i < 80; i++) {
      state = stepRockyNudge(state, 0.1);
    }
    expect(length(state.offset)).toBeLessThan(2);
  });
});

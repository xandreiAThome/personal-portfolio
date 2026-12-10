import { describe, expect, it } from "vitest";
import { sceneLayout } from "@/lib/sky/layout";
import { dot, length, normalize, sub } from "@/lib/sky/vector";
import { buildTimeline } from "./timeline";
import {
  EARTH_RADIUS,
  earthToSunPath,
  moonPosition,
} from "./earth-to-sun";

const TEST_DATE = new Date("2026-12-10T14:00:00Z");

function expectVecClose(actual: readonly [number, number, number], expected: readonly [number, number, number], digits = 5) {
  expect(actual[0]).toBeCloseTo(expected[0], digits);
  expect(actual[1]).toBeCloseTo(expected[1], digits);
  expect(actual[2]).toBeCloseTo(expected[2], digits);
}

describe("earthToSunPath", () => {
  const layout = sceneLayout(TEST_DATE);
  const path = earthToSunPath(layout);
  const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

  it("matches the Hold poses at the start and end of Flight 1", () => {
    const heroEnd = path.heroHoldPose(1);
    const flightStart = path.flightPose(0);
    const flightEnd = path.flightPose(1);
    const aboutStart = path.aboutHoldPose(0);

    expectVecClose(flightStart.position, heroEnd.position);
    expectVecClose(
      normalize(sub(flightStart.target, flightStart.position)),
      normalize(sub(heroEnd.target, heroEnd.position)),
    );
    expectVecClose(flightStart.up, heroEnd.up);

    expectVecClose(flightEnd.position, aboutStart.position);
    expectVecClose(
      normalize(sub(flightEnd.target, flightEnd.position)),
      normalize(sub(aboutStart.target, aboutStart.position)),
    );
    expectVecClose(flightEnd.up, aboutStart.up);
  });

  it("hands off seamlessly from the end of the About Hold to layout.poses.about", () => {
    const aboutEnd = path.aboutHoldPose(1);
    const targetPose = layout.poses.about;

    expectVecClose(aboutEnd.position, targetPose.position);
    expectVecClose(
      normalize(sub(aboutEnd.target, aboutEnd.position)),
      normalize(sub(targetPose.target, targetPose.position)),
    );
  });

  it("drifts slowly during Holds instead of standing frozen or jumping", () => {
    const hero0 = path.heroHoldPose(0);
    const hero1 = path.heroHoldPose(1);
    const about0 = path.aboutHoldPose(0);
    const about1 = path.aboutHoldPose(1);

    // Hero stays right above the Manila surface while panning gently across the sky.
    expect(length(sub(hero1.position, hero0.position))).toBeLessThan(0.05);
    const heroDir0 = normalize(sub(hero0.target, hero0.position));
    const heroDir1 = normalize(sub(hero1.target, hero1.position));
    expect(dot(heroDir0, heroDir1)).toBeLessThan(0.9999);
    expect(dot(heroDir0, heroDir1)).toBeGreaterThan(0.95);

    // About drifts gently around the Sun.
    expect(length(sub(about1.position, about0.position))).toBeGreaterThan(1);
    expect(length(sub(about1.position, about0.position))).toBeLessThan(40);
  });

  it("climbs above the atmosphere and lingers near the sunlit side of the Moon during Flight 1", () => {
    const moon = moonPosition(layout);
    const atAtmosphere = path.flightPose(0.14);
    expect(length(atAtmosphere.position)).toBeGreaterThan(EARTH_RADIUS + 0.08);

    // Moon pass lasts across t = 0.48 .. 0.62 — close to the Moon and facing it.
    const moonApproach = path.flightPose(0.5);
    const moonClosest = path.flightPose(0.56);
    const moonExit = path.flightPose(0.62);
    expect(length(sub(moonApproach.position, moon))).toBeLessThan(1.6);
    expect(length(sub(moonClosest.position, moon))).toBeLessThan(1.2);
    expect(length(sub(moonExit.position, moon))).toBeLessThan(1.8);
  });

  it("places the 3D Moon along its true unrefracted geometric direction rather than the refracted sky direction", () => {
    const lowMoonLayout = sceneLayout(new Date("2026-12-10T10:00:00Z"));
    const placedDir = normalize(moonPosition(lowMoonLayout));

    expectVecClose(placedDir, lowMoonLayout.moonDirection, 6);
    // Distinct from the atmospherically refracted Home Sky direction near the horizon.
    expect(dot(placedDir, normalize(lowMoonLayout.moonSkyDirection))).toBeLessThan(0.999998);
  });

  it("produces valid orthogonal unit up vectors at every sample along Hero -> About", () => {
    const aboutHold = timeline.holdOf("about")!;
    for (let i = 0; i <= 40; i++) {
      const s = (i / 40) * aboutHold.end;
      const pose = path.poseAt(timeline, s);
      const forward = normalize(sub(pose.target, pose.position));
      expect(length(pose.up)).toBeCloseTo(1, 5);
      expect(Math.abs(dot(pose.up, forward))).toBeLessThan(1e-4);
    }
  });

  it("rotates smoothly across internal Flight 1 keypoints without zero-velocity stalls or velocity jolts", () => {
    const dirAt = (t: number) => {
      const pose = path.flightPose(t);
      return normalize(sub(pose.target, pose.position));
    };
    const angularSpeed = (t0: number, t1: number) => {
      const d0 = dirAt(t0);
      const d1 = dirAt(t1);
      const cos = Math.min(Math.max(dot(d0, d1), -1), 1);
      return Math.acos(cos) / Math.abs(t1 - t0);
    };

    const eps = 0.002;
    const internalKeypoints = [0.14, 0.28, 0.39, 0.5, 0.56, 0.64, 0.78];

    for (const k of internalKeypoints) {
      const leftSpeed = angularSpeed(k - eps, k);
      const rightSpeed = angularSpeed(k, k + eps);
      const crossSpeed = angularSpeed(k - eps, k + eps);
      const spanAvg = angularSpeed(k - 0.03, k + 0.03);

      // No zero-velocity stall at internal turning keypoints when the camera is actively turning.
      if (spanAvg > 0.5) {
        expect(crossSpeed).toBeGreaterThan(spanAvg * 0.35);
      }
      // Continuous angular velocity from left to right across the keypoint.
      expect(Math.abs(leftSpeed - rightSpeed)).toBeLessThan(Math.max(leftSpeed, rightSpeed, 1) * 0.15);
    }

    // Bounded angular velocity across the whole flight (no whip/overshoot even near New Moon).
    for (let i = 0; i < 200; i++) {
      const t0 = i / 200;
      const t1 = (i + 1) / 200;
      expect(angularSpeed(t0, t1)).toBeLessThan(35);
    }

    // Also stays smooth and bounded on a Full Moon date (opposite Moon geometry).
    const fullMoonPath = earthToSunPath(sceneLayout(new Date("2026-12-24T14:00:00Z")));
    for (let i = 0; i < 200; i++) {
      const p0 = fullMoonPath.flightPose(i / 200);
      const p1 = fullMoonPath.flightPose((i + 1) / 200);
      const d0 = normalize(sub(p0.target, p0.position));
      const d1 = normalize(sub(p1.target, p1.position));
      const speed = Math.acos(Math.min(Math.max(dot(d0, d1), -1), 1)) * 200;
      expect(speed).toBeLessThan(35);
    }
  });
});

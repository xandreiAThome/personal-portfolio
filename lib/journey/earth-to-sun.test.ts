import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { horizonAngles, horizonDirection } from "@/features/sky/lib/coordinates";
import { sceneLayout } from "@/features/sky/lib/layout";
import { SKYLINE_MAX_HEIGHT_DEG } from "@/features/sky/lib/skyline";
import { add, cross, dot, length, normalize, scale, sub, type Vec3 } from "@/features/sky/lib/vector";
import { anchoredContentLayout } from "./anchors";
import { buildTimeline } from "./timeline";
import {
  applyAboutViewportFraming,
  EARTH_RADIUS,
  earthToSunPath,
  earthToSunVisibility,
  moonPosition,
} from "./earth-to-sun";

const TEST_DATE = new Date("2026-12-10T14:00:00Z");

function expectVecClose(
  actual: readonly [number, number, number],
  expected: readonly [number, number, number],
  digits = 5,
) {
  expect(actual[0]).toBeCloseTo(expected[0], digits);
  expect(actual[1]).toBeCloseTo(expected[1], digits);
  expect(actual[2]).toBeCloseTo(expected[2], digits);
}

function projectToPixels(
  point: Vec3,
  pose: { position: Vec3; target: Vec3; up: Vec3 },
  width: number,
  height: number,
) {
  const camera = new PerspectiveCamera(60, width / height, 0.1, 60_000);
  camera.position.set(...pose.position);
  camera.up.set(...pose.up);
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const projected = new Vector3(...point).project(camera);
  return {
    x: ((projected.x + 1) / 2) * width,
    y: ((1 - projected.y) / 2) * height,
    z: projected.z,
  };
}

describe("earthToSunPath", () => {
  const layout = sceneLayout(TEST_DATE);
  const path = earthToSunPath(layout);
  const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

  it("matches Hold and Flight poses strictly across every boundary in the anchored stretch", () => {
    const pairs = [
      [path.heroHoldPose(1), path.orbitFlightPose(0)],
      [path.orbitFlightPose(1), path.aboutHoldPose(0)],
      [path.aboutHoldPose(1), path.moonToSunFlightPose(0)],
      [path.moonToSunFlightPose(1), path.skillsHoldPose(0)],
    ] as const;

    for (const [a, b] of pairs) {
      expectVecClose(b.position, a.position);
      expectVecClose(
        normalize(sub(b.target, b.position)),
        normalize(sub(a.target, a.position)),
      );
      expectVecClose(b.up, a.up);
    }
  });

  it("hands off seamlessly from the end of the Skill Constellation Hold to layout.poses.about", () => {
    const skillsEnd = path.skillsHoldPose(1);
    const targetPose = layout.poses.about;

    expectVecClose(skillsEnd.position, targetPose.position);
    expectVecClose(
      normalize(sub(skillsEnd.target, skillsEnd.position)),
      normalize(sub(targetPose.target, targetPose.position)),
    );
  });

  it("drifts slowly during all three Holds (Hero, Earth-orbit About, Solar System Skills)", () => {
    const hero0 = path.heroHoldPose(0);
    const hero1 = path.heroHoldPose(1);
    const about0 = path.aboutHoldPose(0);
    const about1 = path.aboutHoldPose(1);
    const skills0 = path.skillsHoldPose(0);
    const skills1 = path.skillsHoldPose(1);

    // Hero stays right above Manila while panning gently across the sky.
    expect(length(sub(hero1.position, hero0.position))).toBeLessThan(0.05);
    const heroDir0 = normalize(sub(hero0.target, hero0.position));
    const heroDir1 = normalize(sub(hero1.target, hero1.position));
    expect(dot(heroDir0, heroDir1)).toBeLessThan(0.9999);
    expect(dot(heroDir0, heroDir1)).toBeGreaterThan(0.95);

    // Earth-orbit About Hold drifts subtly in orbit without leaving Earth's neighborhood.
    expect(length(sub(about1.position, about0.position))).toBeGreaterThan(0.03);
    expect(length(sub(about1.position, about0.position))).toBeLessThan(0.5);

    // Skill Constellation Hold drifts gently around the Solar System.
    expect(length(sub(skills1.position, skills0.position))).toBeGreaterThan(1);
    expect(length(sub(skills1.position, skills0.position))).toBeLessThan(30);
  });

  it("clears Earth's globe and atmosphere halo along the camera-to-Moon sightline on every date of the year", () => {
    const dates = [
      "2026-12-10T14:00:00Z", // Near New Moon
      "2026-12-17T14:00:00Z", // First Quarter
      "2026-12-24T14:00:00Z", // Full Moon
      "2026-03-21T02:00:00Z", // Vernal equinox / opposite time of day
      "2026-06-21T18:00:00Z", // Summer solstice
      "2026-09-22T09:00:00Z", // Autumnal equinox
    ];
    const haloRadius = EARTH_RADIUS * 1.12;

    for (const iso of dates) {
      const dateLayout = sceneLayout(new Date(iso));
      const datePath = earthToSunPath(dateLayout);
      const moon = moonPosition(dateLayout);

      for (const t of [0, 0.5, 1]) {
        const pose = datePath.aboutHoldPose(t);
        const camToMoon = sub(moon, pose.position);
        const rayDir = normalize(camToMoon);
        // Closest point on the ray from camera to Moon to Earth center [0,0,0].
        const proj = dot(scale(pose.position, -1), rayDir);
        expect(proj).toBeGreaterThan(0);
        expect(proj).toBeLessThan(length(camToMoon));
        const perpDist = length(cross(pose.position, rayDir));
        expect(perpDist).toBeGreaterThan(haloRadius + 0.18);
      }
    }
  });

  it("frames both Earth and the Moon clearly with zero Plate overlap on Desktop (1440x900) and Mobile (390x844)", () => {
    const anchors = anchoredContentLayout(layout);
    const moon = moonPosition(layout);
    const basePose = path.aboutHoldPose(0);

    // Desktop (1440x900): Earth on right, Moon upper-right beyond Earth limb, About Plate on left.
    const desktopPose = applyAboutViewportFraming(basePose, 1, false);
    const earthD = projectToPixels([0, 0, 0], desktopPose, 1440, 900);
    const moonD = projectToPixels(moon, desktopPose, 1440, 900);
    const plateD = projectToPixels(anchors.about.plateAnchor, desktopPose, 1440, 900);

    expect(earthD.z).toBeLessThan(1);
    expect(moonD.z).toBeLessThan(1);
    expect(earthD.x).toBeGreaterThan(780);
    expect(earthD.x).toBeLessThan(1200);
    expect(moonD.x).toBeGreaterThan(earthD.x + 80);
    expect(moonD.x).toBeLessThan(1340);
    expect(moonD.y).toBeGreaterThan(90);
    expect(moonD.y).toBeLessThan(earthD.y - 80);
    // 380px About Plate right edge clears Earth's left edge (~150px radius) cleanly.
    expect(plateD.x + 190).toBeLessThan(earthD.x - 160);

    // Mobile (390x844): both Earth and Moon sit cleanly in the upper-middle sky above the bottom caption.
    const mobilePose = applyAboutViewportFraming(basePose, 1, true);
    const earthM = projectToPixels([0, 0, 0], mobilePose, 390, 844);
    const moonM = projectToPixels(moon, mobilePose, 390, 844);

    expect(earthM.z).toBeLessThan(1);
    expect(moonM.z).toBeLessThan(1);
    expect(earthM.x).toBeGreaterThan(95);
    expect(earthM.x).toBeLessThan(260);
    expect(earthM.y).toBeGreaterThan(220);
    expect(earthM.y).toBeLessThan(430);
    expect(moonM.x).toBeGreaterThan(earthM.x + 50);
    expect(moonM.x).toBeLessThan(360);
    expect(moonM.y).toBeGreaterThan(150);
    expect(moonM.y).toBeLessThan(earthM.y - 60);
  });

  it("keeps the desktop Hero Plate strictly above the Skyline on 1440x900 (any azimuth) and 1280x720 (night)", () => {
    const anchors = anchoredContentLayout(layout);
    const az = horizonAngles(layout.poses.home.target).azimuth;
    // Approximate half-height of the desktop Hero Plate (~160px tall, centered at plateAnchor).
    const heroPlateHalfHeightPx = 80;

    for (const t of [0, 1]) {
      const pose = path.heroHoldPose(t);
      const plate1440 = projectToPixels(anchors.hero.plateAnchor, pose, 1440, 900);
      const maxSkyline1440 = projectToPixels(
        add(pose.position, scale(horizonDirection(SKYLINE_MAX_HEIGHT_DEG, az), 1000)),
        pose,
        1440,
        900,
      );
      expect(plate1440.y + heroPlateHalfHeightPx).toBeLessThan(maxSkyline1440.y);

      const plate1280 = projectToPixels(anchors.hero.plateAnchor, pose, 1280, 720);
      const nightLowRise1280 = projectToPixels(
        add(pose.position, scale(horizonDirection(1.0, az), 1000)),
        pose,
        1280,
        720,
      );
      expect(plate1280.y + heroPlateHalfHeightPx).toBeLessThan(nightLowRise1280.y);
    }
  });

  it("climbs above the atmosphere during flight-home-to-about and lingers near the sunlit Moon during flight-about-to-skills", () => {
    const moon = moonPosition(layout);
    const atAtmosphere = path.orbitFlightPose(0.32);
    expect(length(atAtmosphere.position)).toBeGreaterThan(EARTH_RADIUS + 0.08);

    // Never clips inside Earth on any date/time along either flight.
    for (const iso of ["2026-12-10T14:00:00Z", "2026-12-24T02:00:00Z", "2026-06-21T18:00:00Z"]) {
      const p = earthToSunPath(sceneLayout(new Date(iso)));
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        expect(length(p.orbitFlightPose(t).position)).toBeGreaterThan(EARTH_RADIUS);
        expect(length(p.moonToSunFlightPose(t).position)).toBeGreaterThan(EARTH_RADIUS + 0.3);
      }
    }

    // Moon pass lasts across t = 0.28 .. 0.48 of flight-about-to-skills — close to the sunlit Moon.
    const moonApproach = path.moonToSunFlightPose(0.28);
    const moonClosest = path.moonToSunFlightPose(0.38);
    const moonExit = path.moonToSunFlightPose(0.48);
    expect(length(sub(moonApproach.position, moon))).toBeLessThan(1.6);
    expect(length(sub(moonClosest.position, moon))).toBeLessThan(1.1);
    expect(length(sub(moonExit.position, moon))).toBeLessThan(1.8);
  });

  it("places the 3D Moon along its true unrefracted geometric direction rather than the refracted sky direction", () => {
    const lowMoonLayout = sceneLayout(new Date("2026-12-10T10:00:00Z"));
    const placedDir = normalize(moonPosition(lowMoonLayout));

    expectVecClose(placedDir, lowMoonLayout.moonDirection, 6);
    expect(dot(placedDir, normalize(lowMoonLayout.moonSkyDirection))).toBeLessThan(0.999998);
  });

  it("produces valid orthogonal unit up vectors at every sample along Hero -> About -> Skills", () => {
    const skillsHold = timeline.holdById("hold-skills")!;
    for (let i = 0; i <= 60; i++) {
      const s = (i / 60) * skillsHold.end;
      const pose = path.poseAt(timeline, s);
      const forward = normalize(sub(pose.target, pose.position));
      expect(length(pose.up)).toBeCloseTo(1, 5);
      expect(Math.abs(dot(pose.up, forward))).toBeLessThan(1e-4);
    }
  });

  it("keeps Earth, halo, Manila marker, and Moon at 1.0 during hold-about and fades to Solar System and Skill Constellation for hold-skills", () => {
    const aboutHold = timeline.holdOf("about")!;
    const skillsHold = timeline.holdById("hold-skills")!;
    const aboutMid = aboutHold.start + 0.5;
    const skillsMid = skillsHold.start + 0.5;

    // Earth orbit About Hold: Earth + halo + Manila + Moon fully visible, Solar System hidden.
    expect(earthToSunVisibility("earthGlobe", timeline, aboutMid)).toBe(1);
    expect(earthToSunVisibility("earthHalo", timeline, aboutMid)).toBe(1);
    expect(earthToSunVisibility("manilaMarker", timeline, aboutMid)).toBe(1);
    expect(earthToSunVisibility("moon", timeline, aboutMid)).toBe(1);
    expect(earthToSunVisibility("solarSystem", timeline, aboutMid)).toBe(0);
    expect(earthToSunVisibility("skillConstellation", timeline, aboutMid)).toBe(0);

    // Solar System Skills Hold: Solar System + Skill Constellation fully visible, Earth + Moon hidden.
    expect(earthToSunVisibility("earthGlobe", timeline, skillsMid)).toBe(0);
    expect(earthToSunVisibility("earthHalo", timeline, skillsMid)).toBe(0);
    expect(earthToSunVisibility("moon", timeline, skillsMid)).toBe(0);
    expect(earthToSunVisibility("solarSystem", timeline, skillsMid)).toBe(1);
    expect(earthToSunVisibility("skillConstellation", timeline, skillsMid)).toBe(1);
    expect(earthToSunVisibility("stars", timeline, skillsMid)).toBeCloseTo(0.55, 5);
    expect(earthToSunVisibility("nearbyStars", timeline, skillsMid)).toBeCloseTo(0.15, 5);
  });

  it("keeps the Skyline fully visible in the Hero Hold and fades it out early in the Flight to About", () => {
    const homeHold = timeline.holdOf("home")!;
    const aboutHold = timeline.holdOf("about")!;
    const flightStart = homeHold.end;
    const flightSpan = aboutHold.start - homeHold.end;

    expect(earthToSunVisibility("skyline", timeline, homeHold.start)).toBe(1);
    expect(earthToSunVisibility("skyline", timeline, (homeHold.start + homeHold.end) / 2)).toBe(1);
    expect(earthToSunVisibility("skyline", timeline, flightStart + flightSpan * 0.1)).toBeCloseTo(0.6, 5);
    expect(earthToSunVisibility("skyline", timeline, flightStart + flightSpan * 0.24)).toBeCloseTo(0, 5);
    expect(earthToSunVisibility("skyline", timeline, flightStart + flightSpan * 0.3)).toBe(0);
    expect(earthToSunVisibility("skyline", timeline, aboutHold.start + 0.5)).toBe(0);
  });

  it("rotates smoothly across internal keypoints of both Flights without stalls or velocity jolts", () => {
    const checkFlight = (
      poseFn: (t: number) => { position: Vec3; target: Vec3; up: Vec3 },
      internalKeypoints: readonly number[],
    ) => {
      const dirAt = (t: number) => {
        const pose = poseFn(t);
        return normalize(sub(pose.target, pose.position));
      };
      const angularSpeed = (t0: number, t1: number) => {
        const d0 = dirAt(t0);
        const d1 = dirAt(t1);
        const cos = Math.min(Math.max(dot(d0, d1), -1), 1);
        return Math.acos(cos) / Math.abs(t1 - t0);
      };

      const eps = 0.002;
      for (const k of internalKeypoints) {
        const leftSpeed = angularSpeed(k - eps, k);
        const rightSpeed = angularSpeed(k, k + eps);
        const crossSpeed = angularSpeed(k - eps, k + eps);
        const spanAvg = angularSpeed(k - 0.03, k + 0.03);

        if (spanAvg > 0.5) {
          expect(crossSpeed).toBeGreaterThan(spanAvg * 0.35);
        }
        expect(Math.abs(leftSpeed - rightSpeed)).toBeLessThan(
          Math.max(leftSpeed, rightSpeed, 1) * 0.15,
        );
      }

      for (let i = 0; i < 200; i++) {
        expect(angularSpeed(i / 200, (i + 1) / 200)).toBeLessThan(35);
      }
    };

    checkFlight(path.orbitFlightPose, [0.3, 0.65]);
    checkFlight(path.moonToSunFlightPose, [0.16, 0.28, 0.38, 0.48, 0.68]);

    // Also bounded on a Full Moon date.
    const fullMoonPath = earthToSunPath(sceneLayout(new Date("2026-12-24T14:00:00Z")));
    checkFlight(fullMoonPath.orbitFlightPose, [0.3, 0.65]);
    checkFlight(fullMoonPath.moonToSunFlightPose, [0.16, 0.28, 0.38, 0.48, 0.68]);
  });

  it("keeps cumulative gaze turning and camera roll modest across lunar phases during flight-about-to-skills", () => {
    const dates = [
      "2026-12-10T14:00:00Z", // New Moon
      "2026-12-17T14:00:00Z", // First Quarter
      "2026-12-24T14:00:00Z", // Full Moon
      "2026-12-31T14:00:00Z", // Last Quarter
      "2026-03-21T02:00:00Z", // Vernal equinox
      "2026-06-21T18:00:00Z", // Summer solstice
      "2026-09-22T09:00:00Z", // Autumnal equinox
    ];

    const angleDeg = (a: Vec3, b: Vec3) =>
      (Math.acos(Math.min(Math.max(dot(normalize(a), normalize(b)), -1), 1)) * 180) / Math.PI;

    for (const iso of dates) {
      const dateLayout = sceneLayout(new Date(iso));
      const datePath = earthToSunPath(dateLayout);
      const moon = moonPosition(dateLayout);
      let totalTurnDeg = 0;
      let totalRollDeg = 0;
      let prevDir: Vec3 | null = null;
      let prevUp: Vec3 | null = null;

      for (let i = 0; i <= 120; i++) {
        const pose = datePath.moonToSunFlightPose(i / 120);
        const dir = normalize(sub(pose.target, pose.position));
        if (prevDir && prevUp) {
          totalTurnDeg += angleDeg(prevDir, dir);
          totalRollDeg += angleDeg(prevUp, pose.up);
        }
        prevDir = dir;
        prevUp = pose.up;
      }

      const startPose = datePath.moonToSunFlightPose(0);
      const endPose = datePath.moonToSunFlightPose(1);
      const netDeg = angleDeg(
        sub(startPose.target, startPose.position),
        sub(endPose.target, endPose.position),
      );
      // Total turning stays close to the direct geodesic angle (no 300°+ Moon-tracking whips)
      // and camera roll stays level with the ecliptic.
      expect(totalTurnDeg).toBeLessThan(netDeg + 45);
      expect(totalTurnDeg).toBeLessThan(205);
      expect(totalRollDeg).toBeLessThan(50);

      // Moon stays clearly framed on screen during closest approach (t = 0.38).
      const moonPx = projectToPixels(moon, datePath.moonToSunFlightPose(0.38), 1440, 900);
      expect(moonPx.z).toBeLessThan(1);
      expect(moonPx.x).toBeGreaterThan(250);
      expect(moonPx.x).toBeLessThan(1190);
      expect(moonPx.y).toBeGreaterThan(150);
      expect(moonPx.y).toBeLessThan(750);
    }
  });
});

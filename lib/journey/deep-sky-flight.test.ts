import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { deepSkyPosition, sceneLayout } from "@/lib/sky/layout";
import { findNearbyStar } from "@/lib/sky/stars";
import { length, normalize, sub, type Vec3 } from "@/lib/sky/vector";
import type { CameraPose } from "./progress";
import { astrophotoContentLayout } from "./anchors";
import { orthogonalUp } from "./earth-to-sun";
import { deepSkyFlightPath, deepSkyFlightVisibility } from "./deep-sky-flight";
import { starFlightPath } from "./star-flight";
import { buildTimeline, sampleTimeline } from "./timeline";

const layout = sceneLayout(new Date("2026-12-10T14:00:00Z"));
const stars = ["Sirius", "Ross 154"].map((name) => findNearbyStar(name)!);
// M42, M31 and M45 (J2000), with their distances in light-years.
const targets = [
  { ra: 83.8187, dec: -5.3897, distance: 1350 },
  { ra: 10.6848, dec: 41.2691, distance: 2_560_000 },
  { ra: 56.8692, dec: 24.1053, distance: 444 },
];
const timeline = buildTimeline({ projectCount: stars.length, astrophotoCount: targets.length });
const departure = starFlightPath(layout, stars, { narrow: false }).exitPose;

/** Where `point` lands on a `width` x `height` screen, in CSS pixels from the top left. */
function onScreen(point: Vec3, pose: CameraPose, width: number, height: number) {
  const camera = new PerspectiveCamera(60, width / height, 0.1, 60_000);
  camera.position.set(...pose.position);
  camera.up.set(...pose.up);
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  const projected = new Vector3(...point).project(camera);
  return {
    x: ((projected.x + 1) / 2) * width,
    y: ((1 - projected.y) / 2) * height,
    inFront: projected.z < 1,
  };
}

/** Compares where the camera is and how it is turned: position, view direction and screen up. */
function expectPoseClose(actual: CameraPose, expected: CameraPose) {
  for (let i = 0; i < 3; i++) expect(actual.position[i]).toBeCloseTo(expected.position[i], 3);
  const dirA = normalize(sub(actual.target, actual.position));
  const dirE = normalize(sub(expected.target, expected.position));
  for (let i = 0; i < 3; i++) expect(dirA[i]).toBeCloseTo(dirE[i], 4);
  const upA = orthogonalUp(dirA, actual.up);
  const upE = orthogonalUp(dirE, expected.up);
  for (let i = 0; i < 3; i++) expect(upA[i]).toBeCloseTo(upE[i], 4);
}

describe("deepSkyFlightPath", () => {
  const desktop = deepSkyFlightPath(layout, departure, targets, { narrow: false });
  const phone = deepSkyFlightPath(layout, departure, targets, { narrow: true });
  const at = (path: typeof desktop, screens: number) => path.poseAt(sampleTimeline(timeline, screens))!;

  it("leaves from exactly where the last Project Hold ends", () => {
    const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;
    expectPoseClose(at(desktop, toDeepSky.start), departure);
  });

  it("has no pose before the last Project Hold ends", () => {
    expect(desktop.poseAt(sampleTimeline(timeline, timeline.holdOf("projects", 1)!.start + 0.5))).toBeNull();
  });

  it("looks from Earth at each object in its true direction, in the middle of a wide screen", () => {
    targets.forEach((target, index) => {
      const hold = timeline.holdOf("astrophotos", index)!;
      const object = deepSkyPosition(layout, target);
      for (const t of [0, 0.5, 0.99]) {
        const pose = at(desktop, hold.start + t * hold.length);
        // The camera stays near Earth, so the direction to the object is its true direction from Earth.
        expect(length(pose.position)).toBeLessThan(0.05 * length(object));
        const seen = onScreen(object, pose, 1440, 900);
        expect(seen.inFront).toBe(true);
        expect(Math.abs(seen.x - 720)).toBeLessThan(40);
        expect(Math.abs(seen.y - 450)).toBeLessThan(80);
      }
    });
  });

  it("puts the object in the upper middle of a phone screen, above the bottom caption", () => {
    const hold = timeline.holdOf("astrophotos", 1)!;
    const seen = onScreen(deepSkyPosition(layout, targets[1]), at(phone, hold.start), 390, 844);
    expect(Math.abs(seen.x - 195)).toBeLessThan(30);
    expect(seen.y).toBeGreaterThan(180);
    expect(seen.y).toBeLessThan(380);
  });

  it("turns the camera from one object to the next on a short Flight, without leaving Earth", () => {
    const turn = timeline.flightBetween("astrophotos", "astrophotos")!;
    for (let t = 0; t <= 1; t += 0.1) {
      const pose = at(desktop, turn.start + t * turn.length);
      expect(length(pose.position)).toBeLessThan(100);
    }
  });

  it("joins each Hold and Flight without a jump", () => {
    const eps = 1e-6;
    const from = timeline.flightBetween("projects", "astrophotos")!.start;
    const to = timeline.holdOf("astrophotos", targets.length - 1)!.end;
    for (const span of timeline.spans) {
      if (span.start <= from || span.start >= to) continue;
      expectPoseClose(at(desktop, span.start - eps), at(desktop, span.start + eps));
    }
  });

  it("keeps the last Hold's final pose for the hand-off to Contact", () => {
    const last = timeline.holdOf("astrophotos", targets.length - 1)!;
    expectPoseClose(desktop.exitPose, at(desktop, last.end - 1e-9));
  });

  it("flies from the last Project star straight to the Milky Way when there are no Astrophotos", () => {
    const noPhotos = buildTimeline({ projectCount: stars.length, astrophotoCount: 0 });
    const path = deepSkyFlightPath(layout, departure, [], { narrow: false });
    const toGalaxy = noPhotos.flightBetween("projects", "contact")!;
    const poseAt = (t: number) => path.poseAt({ span: toGalaxy, t, scrollScreens: toGalaxy.start + t * toGalaxy.length })!;

    expectPoseClose(poseAt(0), departure);
    expectPoseClose(poseAt(1), layout.poses.contact);
    expectPoseClose(path.exitPose, layout.poses.contact);
  });
});

describe("astrophotoContentLayout", () => {
  it("hangs each Plate over its object and the 3D name above it, facing a wide screen at its Hold", () => {
    const content = astrophotoContentLayout(layout, targets);
    const desktop = deepSkyFlightPath(layout, departure, targets, { narrow: false });
    targets.forEach((target, index) => {
      const hold = timeline.holdOf("astrophotos", index)!;
      const pose = desktop.poseAt(sampleTimeline(timeline, hold.start))!;
      const object = deepSkyPosition(layout, target);
      const { plateAnchor, headingDesktopPosition, plateHoldDistance, mobileLeaderAnchor } = content[index];
      const plate = onScreen(plateAnchor, pose, 1440, 900);
      const objectSeen = onScreen(object, pose, 1440, 900);
      const heading = onScreen(headingDesktopPosition, pose, 1440, 900);

      expect(Math.abs(plate.x - objectSeen.x)).toBeLessThan(2);
      expect(Math.abs(plate.y - objectSeen.y)).toBeLessThan(2);
      expect(heading.y).toBeLessThan(plate.y - 220);
      expect(heading.y).toBeGreaterThan(60);
      expect(Math.abs(heading.x - plate.x)).toBeLessThan(5);
      expect(plateHoldDistance).toBeCloseTo(length(sub(object, pose.position)), 0);
      expect(mobileLeaderAnchor).toEqual(object);
    });
  });
});

describe("deepSkyFlightVisibility", () => {
  const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;
  const sample = (t: number) => sampleTimeline(timeline, toDeepSky.start + t * toDeepSky.length);

  it("lets the nearby stars go and brings the deep-sky objects in on the Flight out", () => {
    expect(deepSkyFlightVisibility("nearbyStars", sample(0))).toBe(1);
    expect(deepSkyFlightVisibility("deepSky", sample(0))).toBe(0);
    expect(deepSkyFlightVisibility("nearbyStars", sample(1))).toBe(0);
    expect(deepSkyFlightVisibility("deepSky", sample(1))).toBe(1);
  });

  it("shows the objects against the real stars at every Astrophoto Hold", () => {
    const hold = sampleTimeline(timeline, timeline.holdOf("astrophotos", 2)!.start + 0.5);
    expect(deepSkyFlightVisibility("deepSky", hold)).toBe(1);
    expect(deepSkyFlightVisibility("stars", hold)).toBeCloseTo(0.8, 5);
    expect(deepSkyFlightVisibility("earthGlobe", hold)).toBe(0);
  });

  it("fades from the nearby stars to the Milky Way when there are no Astrophotos", () => {
    const noPhotos = buildTimeline({ projectCount: 2, astrophotoCount: 0 });
    const toGalaxy = noPhotos.flightBetween("projects", "contact")!;
    const at = (t: number) => ({ span: toGalaxy, t, scrollScreens: toGalaxy.start + t * toGalaxy.length });
    expect(deepSkyFlightVisibility("nearbyStars", at(0))).toBe(1);
    expect(deepSkyFlightVisibility("milkyWay", at(1))).toBe(1);
    expect(deepSkyFlightVisibility("stars", at(1))).toBe(0);
  });

  it("knows nothing before the last Project Hold ends", () => {
    expect(deepSkyFlightVisibility("stars", sampleTimeline(timeline, 6.5))).toBeNull();
  });
});

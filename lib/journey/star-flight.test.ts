import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { nearbyStarPosition, sceneLayout } from "@/lib/sky/layout";
import { findNearbyStar } from "@/lib/sky/stars";
import { length, sub, type Vec3 } from "@/lib/sky/vector";
import type { CameraPose } from "./progress";
import { earthToSunPath } from "./earth-to-sun";
import { projectContentLayout } from "./anchors";
import { starFlightPath, starFlightVisibility } from "./star-flight";
import { buildTimeline, sampleTimeline } from "./timeline";

const layout = sceneLayout(new Date("2026-12-10T14:00:00Z"));
const stars = ["Proxima Centauri", "Rigil Kentaurus", "Barnard's Star", "Sirius"].map(
  (name) => findNearbyStar(name)!,
);
const timeline = buildTimeline({ projectCount: stars.length, astrophotoCount: 0 });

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

function expectPoseClose(actual: CameraPose, expected: CameraPose) {
  for (const key of ["position", "up"] as const) {
    for (let i = 0; i < 3; i++) expect(actual[key][i]).toBeCloseTo(expected[key][i], 4);
  }
  const dirA = sub(actual.target, actual.position);
  const dirE = sub(expected.target, expected.position);
  for (let i = 0; i < 3; i++) {
    expect(dirA[i] / length(dirA)).toBeCloseTo(dirE[i] / length(dirE), 4);
  }
}

describe("starFlightPath", () => {
  const desktop = starFlightPath(layout, stars, { narrow: false });
  const phone = starFlightPath(layout, stars, { narrow: true });
  const at = (path: typeof desktop, screens: number) => path.poseAt(sampleTimeline(timeline, screens))!;

  it("leaves from exactly where the Skill Constellation Hold ends", () => {
    const toStars = timeline.flightById("flight-about-to-projects")!;
    expectPoseClose(at(desktop, toStars.start), earthToSunPath(layout).skillsHoldPose(1));
  });

  it("has no pose outside the Projects", () => {
    expect(desktop.poseAt(sampleTimeline(timeline, 6.5))).toBeNull();
  });

  it("holds near each Project star, with the star on the right of a wide screen", () => {
    stars.forEach((star, index) => {
      const hold = timeline.holdOf("projects", index)!;
      const starPos = nearbyStarPosition(layout, star);
      for (const t of [0, 0.5, 0.99]) {
        const pose = at(desktop, hold.start + t * hold.length);
        expect(length(sub(starPos, pose.position))).toBeLessThan(90);
        const seen = onScreen(starPos, pose, 1440, 900);
        expect(seen.inFront).toBe(true);
        expect(seen.x).toBeGreaterThan(900);
        expect(seen.x).toBeLessThan(1200);
        expect(seen.y).toBeGreaterThan(300);
        expect(seen.y).toBeLessThan(600);
      }
    });
  });

  it("puts the star in the upper middle of a phone screen, above the bottom caption", () => {
    const hold = timeline.holdOf("projects", 2)!;
    const seen = onScreen(nearbyStarPosition(layout, stars[2]), at(phone, hold.start), 390, 844);
    expect(seen.x).toBeGreaterThan(150);
    expect(seen.x).toBeLessThan(240);
    expect(seen.y).toBeGreaterThan(180);
    expect(seen.y).toBeLessThan(420);
  });

  it("joins each Hold and Flight without a jump", () => {
    const eps = 1e-6;
    for (const span of timeline.spans) {
      const inside = span.start >= 7 && span.end <= timeline.holdOf("projects", stars.length - 1)!.end;
      if (!inside || span.start <= 7) continue;
      expectPoseClose(at(desktop, span.start - eps), at(desktop, span.start + eps));
    }
  });

  it("never brushes past a star on a short Flight, even between close neighbours", () => {
    // Proxima Centauri and Rigil Kentaurus are only about 30 scene units apart.
    const starPositions = stars.map((star) => nearbyStarPosition(layout, star));
    for (const span of timeline.spans) {
      if (span.kind !== "flight" || span.from !== "projects" || span.to !== "projects") continue;
      for (let t = 0; t <= 1; t += 0.05) {
        const pose = at(desktop, span.start + t * span.length);
        for (const star of starPositions) {
          expect(length(sub(star, pose.position))).toBeGreaterThan(45);
        }
      }
    }
  });

  it("keeps the last Hold's final pose after the Projects, for the hand-off to the next Waypoint", () => {
    const last = timeline.holdOf("projects", stars.length - 1)!;
    expectPoseClose(desktop.exitPose, at(desktop, last.end - 1e-9));
  });
});

describe("projectContentLayout", () => {
  const content = projectContentLayout(layout, stars);

  it("places each Plate left of the star and the 3D title above the Plate, facing a wide screen at its Hold", () => {
    const desktop = starFlightPath(layout, stars, { narrow: false });
    stars.forEach((star, index) => {
      const hold = timeline.holdOf("projects", index)!;
      const pose = desktop.poseAt(sampleTimeline(timeline, hold.start))!;
      const { plateAnchor, headingDesktopPosition, plateHoldDistance } = content[index];
      const plate = onScreen(plateAnchor, pose, 1440, 900);
      const heading = onScreen(headingDesktopPosition, pose, 1440, 900);
      const starSeen = onScreen(nearbyStarPosition(layout, star), pose, 1440, 900);

      expect(plate.x).toBeGreaterThan(300);
      expect(plate.x).toBeLessThan(starSeen.x - 400);
      expect(heading.y).toBeLessThan(plate.y - 200);
      expect(heading.y).toBeGreaterThan(120);
      expect(Math.abs(heading.x - plate.x)).toBeLessThan(5);
      expect(plateHoldDistance).toBeGreaterThan(0);
      expect(content[index].mobileLeaderAnchor).toEqual(nearbyStarPosition(layout, star));
    });
  });
});

describe("starFlightVisibility", () => {
  it("brings the nearby stars in and lets the Skill Constellation go on the Flight from the Sun", () => {
    const toStars = timeline.flightById("flight-about-to-projects")!;
    const sample = (t: number) => sampleTimeline(timeline, toStars.start + t * toStars.length);
    expect(starFlightVisibility("nearbyStars", sample(0))).toBeCloseTo(0.15, 5);
    expect(starFlightVisibility("skillConstellation", sample(0))).toBe(1);
    expect(starFlightVisibility("skillConstellation", sample(0.5))).toBe(0);
    expect(starFlightVisibility("nearbyStars", sample(1))).toBe(1);
  });

  it("shows the nearby stars fully at every Project Hold and leaves the Earth out", () => {
    const hold = timeline.holdOf("projects", 1)!;
    const sample = sampleTimeline(timeline, hold.start + 0.5);
    expect(starFlightVisibility("nearbyStars", sample)).toBe(1);
    expect(starFlightVisibility("earthGlobe", sample)).toBe(0);
  });

  it("knows nothing outside the Projects", () => {
    expect(starFlightVisibility("stars", sampleTimeline(timeline, 6.5))).toBeNull();
    // The Flight that leaves the last Project star belongs to what comes next.
    const leaving = timeline.flightBetween("projects", "contact")!;
    expect(starFlightVisibility("stars", sampleTimeline(timeline, leaving.start + 0.1))).toBeNull();
  });
});

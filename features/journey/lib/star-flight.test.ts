import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { nearbyStarPosition, sceneLayout } from "@/features/sky/lib/layout";
import { findNearbyStar } from "@/features/sky/lib/stars";
import { length, sub, type Vec3 } from "@/features/sky/lib/vector";
import type { CameraPose } from "./progress";
import { earthToSunPath } from "./earth-to-sun";
import { projectContentLayout, projectsIntroAnchors } from "./anchors";
import {
  ENTRY_FLIGHT_MS,
  sampleEntryView,
  startOpenEntry,
  startCloseEntry,
  startSwitchEntry,
} from "./entry-view";
import { starFlightPath, starFlightVisibility } from "./star-flight";
import { buildTimeline, sampleTimeline } from "./timeline";
import { nearbyStarLabels, type ProjectStar } from "@/components/organisms/scene/nearby-stars";
import { LABEL_PRIORITY } from "./label-overlap";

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
    for (let i = 0; i < 3; i++) expect(actual[key][i]).toBeCloseTo(expected[key][i], 3);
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

  it("leaves from exactly where the Skill Constellation Hold ends and arrives at the Projects Intro overview", () => {
    const toStars = timeline.flightById("flight-about-to-projects")!;
    expectPoseClose(at(desktop, toStars.start), earthToSunPath(layout).skillsHoldPose(1));

    const hold = timeline.holdOf("projects")!;
    expectPoseClose(at(desktop, toStars.end - 1e-6), at(desktop, hold.start + 1e-6));

    // At the Projects Intro overview, the Sun sits right of center beside the Intro Plate.
    const sunSeen = onScreen([0, 0, 0], at(desktop, hold.start), 1440, 900);
    expect(sunSeen.inFront).toBe(true);
    expect(sunSeen.x).toBeGreaterThan(800);
    expect(sunSeen.x).toBeLessThan(1200);
  });

  it("has no vertical pose outside the Projects Intro Flight and Hold", () => {
    expect(desktop.poseAt(sampleTimeline(timeline, 6.5))).toBeNull();
  });

  it("holds near each Project star on an Entry view, with the star on the right of a wide screen", () => {
    stars.forEach((star, index) => {
      const starPos = nearbyStarPosition(layout, star);
      const settled = sampleEntryView(startOpenEntry("projects", index, 0), 2000);
      const pose = desktop.entryViewPose(settled)!;
      expect(length(sub(starPos, pose.position))).toBeLessThan(90);
      const seen = onScreen(starPos, pose, 1440, 900);
      expect(seen.inFront).toBe(true);
      expect(seen.x).toBeGreaterThan(900);
      expect(seen.x).toBeLessThan(1200);
      expect(seen.y).toBeGreaterThan(300);
      expect(seen.y).toBeLessThan(600);
    });
  });

  it("puts the star in the upper middle of a phone screen in a Project Entry", () => {
    const settled = sampleEntryView(startOpenEntry("projects", 2, 0), 2000);
    const seen = onScreen(nearbyStarPosition(layout, stars[2]), phone.entryViewPose(settled)!, 390, 844);
    expect(seen.x).toBeGreaterThan(150);
    expect(seen.x).toBeLessThan(240);
    expect(seen.y).toBeGreaterThan(180);
    expect(seen.y).toBeLessThan(420);
  });

  it("never brushes past a star when switching between close neighbouring Projects", () => {
    // Proxima Centauri and Rigil Kentaurus are only about 30 scene units apart.
    const starPositions = stars.map((star) => nearbyStarPosition(layout, star));
    const switching = startSwitchEntry("projects", 0, 1, 0);
    for (let u = 0; u <= 1; u += 0.05) {
      const sample = sampleEntryView(switching, u * ENTRY_FLIGHT_MS.switch);
      const pose = desktop.entryViewPose(sample)!;
      for (const star of starPositions) {
        expect(length(sub(star, pose.position))).toBeGreaterThan(45);
      }
    }
  });

  it("exits smoothly back to the Projects Intro overview", () => {
    const hold = timeline.holdOf("projects")!;
    const introPose = at(desktop, hold.start);
    const exiting = startCloseEntry("projects", 1, 0);
    const endPose = desktop.entryViewPose(sampleEntryView(exiting, ENTRY_FLIGHT_MS.exit - 0.01))!;
    expectPoseClose(endPose, introPose);
  });

  it("keeps the Intro Hold's final pose for the hand-off to the next Waypoint", () => {
    const hold = timeline.holdOf("projects")!;
    expectPoseClose(desktop.exitPose, at(desktop, hold.end - 1e-9));
  });
});

describe("projectsIntroAnchors and projectContentLayout", () => {
  it("places the Projects Intro Plate left of the Sun and its 3D heading above", () => {
    const desktop = starFlightPath(layout, stars, { narrow: false });
    const hold = timeline.holdOf("projects")!;
    const pose = desktop.poseAt(sampleTimeline(timeline, hold.start))!;
    const intro = projectsIntroAnchors(layout);
    const plate = onScreen(intro.plateAnchor, pose, 1440, 900);
    const heading = onScreen(intro.headingDesktopPosition, pose, 1440, 900);
    const sunSeen = onScreen([0, 0, 0], pose, 1440, 900);

    expect(plate.x).toBeGreaterThan(250);
    expect(plate.x).toBeLessThan(sunSeen.x - 300);
    // The anchor is the Plate's top edge: just under the heading, in the top third of the screen.
    expect(heading.y).toBeLessThan(plate.y - 40);
    expect(plate.y).toBeLessThan(300);
    expect(heading.y).toBeGreaterThan(80);
  });

  it("places each Project Plate left of its star and the 3D title above the Plate", () => {
    const content = projectContentLayout(layout, stars);
    const desktop = starFlightPath(layout, stars, { narrow: false });
    stars.forEach((star, index) => {
      const pose = desktop.entryPose(index, 0)!;
      const { plateAnchor, headingDesktopPosition, plateHoldDistance } = content[index];
      const plate = onScreen(plateAnchor, pose, 1440, 900);
      const heading = onScreen(headingDesktopPosition, pose, 1440, 900);
      const starSeen = onScreen(nearbyStarPosition(layout, star), pose, 1440, 900);

      expect(plate.x).toBeGreaterThan(300);
      expect(plate.x).toBeLessThan(starSeen.x - 400);
      // The anchor is the Plate's top edge: just under the title, in the top third of the screen.
      expect(heading.y).toBeLessThan(plate.y - 40);
      expect(plate.y).toBeLessThan(300);
      expect(heading.y).toBeGreaterThan(120);
      expect(Math.abs(heading.x - plate.x)).toBeLessThan(5);
      expect(plateHoldDistance).toBeGreaterThan(0);
      expect(content[index].mobileLeaderAnchor).toEqual(nearbyStarPosition(layout, star));
    });
  });
});

describe("nearbyStarLabels Local Stellar Neighborhood landmark", () => {
  const projectStars: ProjectStar[] = stars.map((star) => ({ slug: star.name, title: star.name, star }));
  const landmark = (activeProject: number | null = null, hoveredProject: number | null = null) =>
    nearbyStarLabels(layout, projectStars, activeProject, hoveredProject).find(
      (label) => label.id === "landmark-local-stellar-neighborhood",
    );

  it("places the landmark label below the Sun at the Projects Intro Hold on wide and narrow screens", () => {
    const hold = timeline.holdOf("projects")!;
    for (const [narrow, width, height] of [
      [false, 1440, 900],
      [true, 390, 844],
    ] as const) {
      const path = starFlightPath(layout, stars, { narrow });
      const pose = path.poseAt(sampleTimeline(timeline, hold.start))!;
      const sunSeen = onScreen([0, 0, 0], pose, width, height);
      const seen = onScreen(landmark()!.position, pose, width, height);
      expect(seen.inFront).toBe(true);
      expect(Math.abs(seen.x - sunSeen.x)).toBeLessThan(60);
      expect(seen.y).toBeGreaterThan(sunSeen.y + 120);
    }
  });

  it("steps aside while a Project is open and ranks below Project stars on overlap", () => {
    expect(landmark(0)).toBeUndefined();
    expect(landmark()!.text).toBe("Local Stellar Neighborhood");
    // Set apart from the star names, which carry no variant.
    expect(landmark()!.variant).toBe("landmark");
    expect(nearbyStarLabels(layout, projectStars).every((label) => label.variant === undefined || label.id.startsWith("landmark"))).toBe(true);
    expect(landmark()!.priority).toBeGreaterThan(LABEL_PRIORITY.nearbyStar);
    expect(landmark()!.priority).toBeLessThan(LABEL_PRIORITY.projectStar);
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

  it("shows the nearby stars fully at the Projects Intro Hold and leaves Earth out", () => {
    const hold = timeline.holdOf("projects")!;
    const sample = sampleTimeline(timeline, hold.start + 0.5);
    expect(starFlightVisibility("nearbyStars", sample)).toBe(1);
    expect(starFlightVisibility("earthGlobe", sample)).toBe(0);
  });

  it("knows nothing outside the Projects", () => {
    expect(starFlightVisibility("stars", sampleTimeline(timeline, 6.5))).toBeNull();
    const leaving = timeline.flightBetween("projects", "contact")!;
    expect(starFlightVisibility("stars", sampleTimeline(timeline, leaving.start + 0.1))).toBeNull();
  });
});

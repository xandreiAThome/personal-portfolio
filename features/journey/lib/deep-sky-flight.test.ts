import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { CONTACT_CAMERA_LIGHT_YEARS, deepSkyPosition, nearbyStarPosition, PILLARS_OF_CREATION, SCALE, sceneLayout } from "@/features/sky/lib/layout";
import { findNearbyStar } from "@/features/sky/lib/stars";
import { add, dot, length, normalize, scale, sub, type Vec3 } from "@/features/sky/lib/vector";
import type { CameraPose } from "./progress";
import {
  astrophotoContentLayout,
  astrophotosIntroAnchors,
  contactAnchors,
  contactCaptionCenter,
  contactCardContentMaxHeight,
  contactCardTop,
  milkyWayContactShift,
} from "./anchors";
import { orthogonalUp } from "./earth-to-sun";
import {
  ENTRY_FLIGHT_MS,
  sampleEntryView,
  startOpenEntry,
  startSwitchEntry,
} from "./entry-view";
import { deepSkyFlightPath, deepSkyFlightVisibility, galaxyHoldFrame } from "./deep-sky-flight";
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

/** The angle between two directions, in degrees. */
function angleBetween(a: Vec3, b: Vec3) {
  return (Math.acos(Math.min(Math.max(dot(normalize(a), normalize(b)), -1), 1)) * 180) / Math.PI;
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

  it("leaves from exactly where the Projects Intro Hold ends and joins smoothly into the Astrophotos Intro Hold", () => {
    const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;
    const hold = timeline.holdOf("astrophotos")!;
    expectPoseClose(at(desktop, toDeepSky.start), departure);
    expectPoseClose(at(desktop, toDeepSky.end - 1e-6), at(desktop, hold.start + 1e-6));
  });

  it("has no vertical pose before the Projects Intro Hold ends", () => {
    expect(desktop.poseAt(sampleTimeline(timeline, timeline.holdOf("projects")!.start + 0.5))).toBeNull();
  });

  it("frames the Pillars of Creation (M16) at the Astrophotos Intro Hold with the Galactic Center off-screen", () => {
    const hold = timeline.holdOf("astrophotos")!;
    const pillars = deepSkyPosition(layout, PILLARS_OF_CREATION);
    const widePose = at(desktop, hold.start);
    const wideSeen = onScreen(pillars, widePose, 1440, 900);
    expect(wideSeen.inFront).toBe(true);
    // Right of center on desktop, clear of the Intro Plate on the left.
    expect(wideSeen.x).toBeGreaterThan(800);
    expect(wideSeen.x).toBeLessThan(1250);
    expect(Math.abs(wideSeen.y - 450)).toBeLessThan(80);
    // Orbited away from Sagittarius A* so the bright Galactic Center does not sit behind the Pillars.
    const galacticCore = onScreen(layout.galaxy.center, widePose, 1440, 900);
    expect(galacticCore.inFront).toBe(false);

    const phonePose = at(phone, hold.start);
    const phoneSeen = onScreen(pillars, phonePose, 390, 844);
    expect(phoneSeen.inFront).toBe(true);
    expect(Math.abs(phoneSeen.x - 195)).toBeLessThan(30);
    expect(phoneSeen.y).toBeGreaterThan(260);
    expect(phoneSeen.y).toBeLessThan(460);
  });

  it("holds on the line from Earth to each object during an Entry view, with the object in the middle of a wide screen", () => {
    const lastStar = nearbyStarPosition(layout, stars[stars.length - 1]);
    targets.forEach((target, index) => {
      const object = deepSkyPosition(layout, target);
      const settled = sampleEntryView(startOpenEntry("astrophotos", index, 0), 2000);
      const pose = desktop.entryViewPose(settled)!;
      // On the ray from Earth, so the object shows in its true direction from Earth.
      expect(angleBetween(pose.position, object)).toBeLessThan(0.5);
      expect(length(pose.position)).toBeGreaterThan(length(lastStar));
      expect(length(pose.position)).toBeLessThan(length(object));
      const seen = onScreen(object, pose, 1440, 900);
      expect(seen.inFront).toBe(true);
      expect(Math.abs(seen.x - 720)).toBeLessThan(40);
      expect(Math.abs(seen.y - 450)).toBeLessThan(80);
    });
  });

  it("puts the object in the upper middle of a phone screen in an Astrophoto Entry", () => {
    const settled = sampleEntryView(startOpenEntry("astrophotos", 1, 0), 2000);
    const seen = onScreen(deepSkyPosition(layout, targets[1]), phone.entryViewPose(settled)!, 390, 844);
    expect(Math.abs(seen.x - 195)).toBeLessThan(30);
    expect(seen.y).toBeGreaterThan(180);
    expect(seen.y).toBeLessThan(380);
  });

  it("never flies back toward Earth when switching between two deep-sky objects", () => {
    const switching = startSwitchEntry("astrophotos", 0, 1, 0);
    const from = length(desktop.entryPose(0, 0)!.position);
    const to = length(desktop.entryPose(1, 0)!.position);
    for (let u = 0; u <= 1; u += 0.05) {
      const pose = desktop.entryViewPose(sampleEntryView(switching, u * ENTRY_FLIGHT_MS.switch))!;
      const distance = length(pose.position);
      expect(distance).toBeGreaterThanOrEqual(Math.min(from, to) - 1e-6);
      expect(distance).toBeLessThanOrEqual(Math.max(from, to) + 1e-6);
    }
  });

  it("keeps the Astrophotos Intro Hold's final pose for the hand-off to Contact", () => {
    const hold = timeline.holdOf("astrophotos")!;
    expectPoseClose(desktop.exitPose, at(desktop, hold.end - 1e-9));
  });

  it("flies out of the galaxy from the Astrophotos Intro Hold and joins smoothly into the Contact Hold", () => {
    const outOfGalaxy = timeline.flightBetween("astrophotos", "contact")!;
    const contactHold = timeline.holdOf("contact")!;
    expectPoseClose(at(desktop, outOfGalaxy.start + 1e-9), desktop.exitPose);
    expectPoseClose(at(desktop, outOfGalaxy.end - 1e-9), at(desktop, contactHold.start));

    // The camera climbs away from the Sun the whole way out.
    let previous = 0;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const distance = length(at(desktop, outOfGalaxy.start + Math.min(t, 1) * outOfGalaxy.length).position);
      expect(distance).toBeGreaterThanOrEqual(previous - 1e-6);
      previous = distance;
    }
    expect(previous).toBeGreaterThan(10_000);
  });

  it("sees the whole Milky Way from outside at the Contact Hold, the Sun left of the galactic center", () => {
    const { center, towardCenter } = layout.galaxy;
    const rimRadius = 50_000 * 0.2; // The disk radius, in scene units.
    const contactHold = timeline.holdOf("contact")!;
    const cases = [
      { path: desktop, width: 1440, height: 900 },
      { path: phone, width: 390, height: 844 },
    ];
    for (const { path, width, height } of cases) {
      for (const t of [0, 1]) {
        const pose = at(path, contactHold.start + t * (contactHold.length - 1e-9));
        const sun = onScreen([0, 0, 0], pose, width, height);
        const core = onScreen(center, pose, width, height);
        const nearRim = onScreen(add(center, scale(towardCenter, -rimRadius)), pose, width, height);
        const farRim = onScreen(add(center, scale(towardCenter, rimRadius)), pose, width, height);
        for (const point of [sun, core, nearRim, farRim]) expect(point.inFront).toBe(true);
        // The galactic center is to the right of the Sun, at the same height.
        expect(core.x).toBeGreaterThan(sun.x + 40);
        expect(Math.abs(core.y - sun.y)).toBeLessThan(height * 0.05);
        // The disk fits the width of the screen.
        expect(nearRim.x).toBeGreaterThan(0);
        expect(farRim.x).toBeLessThan(width);
      }
    }

    const wide = onScreen([0, 0, 0], at(desktop, contactHold.start), 1440, 900);
    // On a wide screen the Sun sits left of the middle, beside the contact Plates.
    expect(wide.x).toBeGreaterThan(400);
    expect(wide.x).toBeLessThan(700);
    // On a phone the galaxy sits in the upper half, above the bottom caption.
    const narrow = onScreen(center, at(phone, contactHold.start), 390, 844);
    expect(narrow.y).toBeLessThan(844 * 0.4);
  });

  it("keeps CONTACT_CAMERA_LIGHT_YEARS matched to the wide Contact frame at the Hold start", () => {
    const frame = galaxyHoldFrame(layout, false);
    expect(CONTACT_CAMERA_LIGHT_YEARS).toBeCloseTo(length(frame.position) / SCALE.galaxyPerLightYear, 6);
  });

  it("flies from Projects Intro straight to the Milky Way when there are no Astrophotos", () => {
    const noPhotos = buildTimeline({ projectCount: stars.length, astrophotoCount: 0 });
    const path = deepSkyFlightPath(layout, departure, [], { narrow: false });
    const toGalaxy = noPhotos.flightBetween("projects", "contact")!;
    const poseAt = (t: number) => path.poseAt({ span: toGalaxy, t, scrollScreens: toGalaxy.start + t * toGalaxy.length })!;

    expectPoseClose(poseAt(0), departure);
    expectPoseClose(poseAt(1), path.poseAt(sampleTimeline(noPhotos, noPhotos.holdOf("contact")!.start))!);
  });
});

describe("astrophotosIntroAnchors and astrophotoContentLayout", () => {
  it("places the Astrophotos Intro Plate on the left with its 3D heading above", () => {
    const desktop = deepSkyFlightPath(layout, departure, targets, { narrow: false });
    const hold = timeline.holdOf("astrophotos")!;
    const pose = desktop.poseAt(sampleTimeline(timeline, hold.start))!;
    const intro = astrophotosIntroAnchors(layout);
    const plate = onScreen(intro.plateAnchor, pose, 1440, 900);
    const heading = onScreen(intro.headingDesktopPosition, pose, 1440, 900);

    expect(plate.inFront).toBe(true);
    expect(plate.x).toBeGreaterThan(250);
    expect(plate.x).toBeLessThan(650);
    // The anchor is the Plate's top edge: just under the heading, in the top third of the screen.
    expect(heading.y).toBeLessThan(plate.y - 40);
    expect(plate.y).toBeLessThan(300);
  });

  it("hangs each Astrophoto Plate over its object and the 3D name above it", () => {
    const content = astrophotoContentLayout(layout, targets);
    const desktop = deepSkyFlightPath(layout, departure, targets, { narrow: false });
    targets.forEach((target, index) => {
      const pose = desktop.entryPose(index, 0)!;
      const object = deepSkyPosition(layout, target);
      const { plateAnchor, headingDesktopPosition, plateHoldDistance, mobileLeaderAnchor } = content[index];
      const plate = onScreen(plateAnchor, pose, 1440, 900);
      const objectSeen = onScreen(object, pose, 1440, 900);
      const heading = onScreen(headingDesktopPosition, pose, 1440, 900);

      // The Plate hangs from its top edge, centered over the object and covering it.
      expect(Math.abs(plate.x - objectSeen.x)).toBeLessThan(2);
      expect(plate.y).toBeLessThan(objectSeen.y - 150);
      expect(heading.y).toBeLessThan(plate.y - 40);
      expect(heading.y).toBeGreaterThan(60);
      expect(Math.abs(heading.x - plate.x)).toBeLessThan(5);
      expect(plateHoldDistance).toBeCloseTo(length(sub(object, pose.position)), 0);
      expect(mobileLeaderAnchor).toEqual(object);
    });
  });
});

describe("contactAnchors", () => {
  const contactHold = timeline.holdOf("contact")!;
  const anchors = contactAnchors(layout);

  it("hangs the contact card under the 3D heading, left of the 'you are here' marker", () => {
    const pose = deepSkyFlightPath(layout, departure, targets, { narrow: false }).poseAt(
      sampleTimeline(timeline, contactHold.start),
    )!;
    for (const [width, height] of [
      [1874, 886],
      [1440, 900],
      [1920, 1080],
      [1280, 720],
    ]) {
      const sun = onScreen(anchors.leaderAnchor, pose, width, height);
      const card = onScreen(anchors.card.anchor, pose, width, height);
      const heading = onScreen(anchors.headingDesktopPosition, pose, width, height);
      // The 420 px card fits left of the marker, inside the screen.
      expect(card.x - 210).toBeGreaterThan(40);
      expect(card.x + 210).toBeLessThan(sun.x);
      expect(Math.abs(heading.x - card.x)).toBeLessThan(5);
      // The heading is about 6 % of the screen height tall: the card's top
      // edge leaves a gap of at least 16 px under it.
      expect(card.y - (heading.y + 0.031 * height)).toBeGreaterThan(16);
      expect(heading.y).toBeGreaterThan(70);
      // The card's top edge and the caption's center are where
      // `contactCardTop` and `contactCaptionCenter` say, so the card's CSS can
      // stop the card above the caption.
      const credits = onScreen(anchors.credits.anchor, pose, width, height);
      expect(Math.abs(card.y / height - contactCardTop)).toBeLessThan(0.01);
      expect(Math.abs(credits.y / height - contactCaptionCenter)).toBeLessThan(0.01);
    }
    // On a 720 px tall screen, the card's 420 px of content fit above the caption.
    expect(contactCardContentMaxHeight(720)).toBeGreaterThanOrEqual(420);
    expect(contactCardContentMaxHeight(640)).toBeLessThan(420);
    // Each Plate shows at 1:1 CSS pixels at its depth in front of the camera.
    const forward = normalize(sub(pose.target, pose.position));
    for (const plate of [anchors.card, anchors.credits]) {
      expect(plate.holdDistance).toBeCloseTo(dot(sub(plate.anchor, pose.position), forward), -1);
    }
  });

  it("puts the credits caption under the galaxy, like the caption on an atlas plate", () => {
    const pose = deepSkyFlightPath(layout, departure, targets, { narrow: false }).poseAt(
      sampleTimeline(timeline, contactHold.start),
    )!;
    const core = onScreen(layout.galaxy.center, pose, 1440, 900);
    const credits = onScreen(anchors.credits.anchor, pose, 1440, 900);
    expect(Math.abs(credits.x - core.x)).toBeLessThan(60);
    expect(credits.y).toBeGreaterThan(780);
    expect(credits.y).toBeLessThan(880);
  });

  it("joins the phone caption to the Sun and the desktop card to the shifted marker", () => {
    // Phones: no shift — the caption's leader line ends at the true Sun.
    expect(contactAnchors(layout, true).leaderAnchor).toEqual([0, 0, 0]);
    // Wide screens: the marker (and its leader line) shift right with the galaxy.
    expect(milkyWayContactShift(layout, true)).toEqual([0, 0, 0]);
    expect(anchors.leaderAnchor).toEqual(milkyWayContactShift(layout, false));
    expect(length(anchors.leaderAnchor)).toBeGreaterThan(0);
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

  it("shows the objects against the real stars at the Astrophotos Intro Hold", () => {
    const hold = sampleTimeline(timeline, timeline.holdOf("astrophotos")!.start + 0.5);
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

  it("lets the deep sky and the stars go and brings in the whole Milky Way on the Flight out of the galaxy", () => {
    const outOfGalaxy = timeline.flightBetween("astrophotos", "contact")!;
    const at = (t: number) => sampleTimeline(timeline, outOfGalaxy.start + t * outOfGalaxy.length);
    expect(deepSkyFlightVisibility("deepSky", at(0))).toBe(1);
    expect(deepSkyFlightVisibility("stars", at(0))).toBeCloseTo(0.8, 5);
    expect(deepSkyFlightVisibility("milkyWay", at(0))).toBeCloseTo(0.1, 5);
    expect(deepSkyFlightVisibility("deepSky", at(1 - 1e-9))).toBe(0);
    expect(deepSkyFlightVisibility("stars", at(1 - 1e-9))).toBe(0);
    expect(deepSkyFlightVisibility("milkyWay", at(1 - 1e-9))).toBe(1);

    const contactHold = sampleTimeline(timeline, timeline.holdOf("contact")!.start + 0.5);
    expect(deepSkyFlightVisibility("milkyWay", contactHold)).toBe(1);
    for (const part of ["stars", "deepSky", "nearbyStars", "solarSystem", "homeSky"] as const) {
      expect(deepSkyFlightVisibility(part, contactHold)).toBe(0);
    }
  });

  it("knows nothing before the Projects Intro Hold ends", () => {
    expect(deepSkyFlightVisibility("stars", sampleTimeline(timeline, 6.5))).toBeNull();
  });
});

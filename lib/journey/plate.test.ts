import { describe, expect, it } from "vitest";
import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { buildTimeline, sampleTimeline } from "./timeline";
import {
  aboutPlateState,
  cameraCssMatrix,
  heroPlateState,
  isInFrontOfCamera,
  objectCssMatrix,
  plateBasis,
  plateWorldScale,
  itemPlateState,
} from "./plate";

describe("plateWorldScale", () => {
  it("maps 1 CSS pixel to exact world size at the Plate's Hold distance", () => {
    // fov = 60 deg -> 2 * tan(30 deg) * 100 = 115.470 world units across 900px height.
    const worldPerPx = plateWorldScale(100, 60, 900);
    expect(worldPerPx * 900).toBeCloseTo(2 * 100 * Math.tan(Math.PI / 6), 5);
  });
});

describe("isInFrontOfCamera", () => {
  it("returns true for points ahead of the camera and false behind it", () => {
    expect(isInFrontOfCamera([0, 0, -10], [0, 0, 0], [0, 0, -1])).toBe(true);
    expect(isInFrontOfCamera([0, 0, 10], [0, 0, 0], [0, 0, -1])).toBe(false);
    expect(isInFrontOfCamera([0, 0, -0.05], [0, 0, 0], [0, 0, -1], 0.2)).toBe(false);
  });
});

describe("plateBasis", () => {
  it("uses the resting scene orientation when faceWeight is 0 and turns to face the camera at faceWeight 1", () => {
    const restQuat = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 3);
    const camQuat = new Quaternion(); // Identity: camera looking along -Z, facing +Z.

    const resting = plateBasis(restQuat, camQuat, 0);
    const facing = plateBasis(restQuat, camQuat, 1);

    expect(resting.angleTo(restQuat)).toBeCloseTo(0, 5);
    expect(facing.angleTo(camQuat)).toBeCloseTo(0, 5);
  });
});

describe("CSS3D matrices", () => {
  it("formats camera and object CSS matrix3d strings with finite numbers", () => {
    const camera = new PerspectiveCamera(60, 1440 / 900, 0.5, 60_000);
    camera.position.set(0, 10, 50);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    const camCss = cameraCssMatrix(camera.matrixWorldInverse);
    const objMat = new Matrix4().makeTranslation(0, 0, 0);
    const objCss = objectCssMatrix(objMat, 0.1);

    expect(camCss.startsWith("matrix3d(")).toBe(true);
    expect(objCss.startsWith("translate(-50%,-50%) matrix3d(")).toBe(true);
    expect(camCss).not.toContain("NaN");
    expect(objCss).not.toContain("NaN");
  });
});

describe("Plate Hold and Flight motion states", () => {
  const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });
  const orbitFlight = timeline.flightById("flight-home-to-about")!;
  const aboutHold = timeline.holdOf("about")!;
  const moonFlight = timeline.flightById("flight-about-to-skills")!;
  const skillsHold = timeline.holdById("hold-skills")!;

  it("faces the visitor during the Hero Hold and tilts away as the orbit Flight lifts off", () => {
    expect(heroPlateState(sampleTimeline(timeline, 0.5))).toEqual({ opacity: 1, faceWeight: 1 });

    const liftoff = heroPlateState(
      sampleTimeline(timeline, orbitFlight.start + 0.08 * orbitFlight.length),
    );
    expect(liftoff.opacity).toBeGreaterThan(0);
    expect(liftoff.opacity).toBeLessThan(1);
    expect(liftoff.faceWeight).toBeGreaterThan(0);
    expect(liftoff.faceWeight).toBeLessThan(1);

    expect(heroPlateState(sampleTimeline(timeline, aboutHold.start + 0.2))).toEqual({
      opacity: 0,
      faceWeight: 0,
    });
  });

  it("arrives at the end of flight-home-to-about, faces the visitor throughout hold-about, tilts away leaving Earth orbit, and stays hidden in hold-skills", () => {
    // Arrival at end of flight-home-to-about: tilting in and fading up.
    const arriving = aboutPlateState(
      sampleTimeline(timeline, orbitFlight.start + 0.88 * orbitFlight.length),
    );
    expect(arriving.opacity).toBeGreaterThan(0);
    expect(arriving.opacity).toBeLessThan(1);
    expect(arriving.faceWeight).toBeGreaterThan(0);
    expect(arriving.faceWeight).toBeLessThan(1);

    // Throughout the entire Earth-orbit About Hold: squarely facing the visitor at full opacity.
    expect(aboutPlateState(sampleTimeline(timeline, aboutHold.start + 0.05))).toEqual({
      opacity: 1,
      faceWeight: 1,
    });
    expect(aboutPlateState(sampleTimeline(timeline, aboutHold.start + 0.5))).toEqual({
      opacity: 1,
      faceWeight: 1,
    });
    expect(aboutPlateState(sampleTimeline(timeline, aboutHold.start + 0.95))).toEqual({
      opacity: 1,
      faceWeight: 1,
    });

    // Departure from Earth orbit (start of flight-about-to-skills): tilts back and fades out.
    const departing = aboutPlateState(
      sampleTimeline(timeline, moonFlight.start + 0.07 * moonFlight.length),
    );
    expect(departing.opacity).toBeGreaterThan(0);
    expect(departing.opacity).toBeLessThan(1);
    expect(departing.faceWeight).toBeGreaterThan(0);
    expect(departing.faceWeight).toBeLessThan(0.7);

    // Fully gone by mid-flight and throughout Skill Constellation Hold.
    expect(
      aboutPlateState(sampleTimeline(timeline, moonFlight.start + 0.25 * moonFlight.length)),
    ).toEqual({ opacity: 0, faceWeight: 0 });
    expect(aboutPlateState(sampleTimeline(timeline, skillsHold.start + 0.5))).toEqual({
      opacity: 0,
      faceWeight: 0,
    });
  });
});

describe("Project Plate motion states", () => {
  const timeline = buildTimeline({ projectCount: 3, astrophotoCount: 0 });
  const toStars = timeline.flightById("flight-about-to-projects")!;
  const between = timeline.flightById("flight-projects-0-to-projects-1")!;
  const leaving = timeline.flightById("flight-projects-to-contact")!;
  const at = (screens: number, index: number) => itemPlateState(sampleTimeline(timeline, screens), "projects", index);

  it("faces the visitor at full opacity throughout its own Hold only", () => {
    const hold1 = timeline.holdOf("projects", 1)!;
    for (const t of [0, 0.5, 0.95]) {
      expect(at(hold1.start + t, 1)).toEqual({ opacity: 1, faceWeight: 1 });
      expect(at(hold1.start + t, 0)).toEqual({ opacity: 0, faceWeight: 0 });
      expect(at(hold1.start + t, 2)).toEqual({ opacity: 0, faceWeight: 0 });
    }
  });

  it("arrives at the end of the Flight from the Sun and stays hidden at the Skill Constellation", () => {
    expect(at(6.5, 0)).toEqual({ opacity: 0, faceWeight: 0 });
    expect(at(toStars.start + 0.3 * toStars.length, 0)).toEqual({ opacity: 0, faceWeight: 0 });
    const arriving = at(toStars.start + 0.85 * toStars.length, 0);
    expect(arriving.opacity).toBeGreaterThan(0);
    expect(arriving.opacity).toBeLessThan(1);
    expect(arriving.faceWeight).toBeLessThan(1);
  });

  it("passes the visitor on a short Flight: the old Plate tilts away while the next one turns in", () => {
    const early = between.start + 0.15 * between.length;
    expect(at(early, 0).opacity).toBeGreaterThan(0);
    expect(at(early, 0).faceWeight).toBeLessThan(1);
    expect(at(early, 1)).toEqual({ opacity: 0, faceWeight: 0 });

    const late = between.start + 0.85 * between.length;
    expect(at(late, 0)).toEqual({ opacity: 0, faceWeight: 0 });
    expect(at(late, 1).opacity).toBeGreaterThan(0);
  });

  it("fades the last Plate out as the Journey leaves the nearby stars", () => {
    expect(at(leaving.start + 0.05 * leaving.length, 2).opacity).toBeGreaterThan(0);
    expect(at(leaving.start + 0.5 * leaving.length, 2)).toEqual({ opacity: 0, faceWeight: 0 });
  });
});

describe("Astrophoto Plate motion states", () => {
  const timeline = buildTimeline({ projectCount: 2, astrophotoCount: 3 });
  const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;
  const between = timeline.flightById("flight-astrophotos-0-to-astrophotos-1")!;
  const at = (screens: number, index: number) => itemPlateState(sampleTimeline(timeline, screens), "astrophotos", index);

  it("faces the visitor at full opacity throughout its own Hold only", () => {
    const hold = timeline.holdOf("astrophotos", 1)!;
    for (const t of [0, 0.5, 0.95]) {
      expect(at(hold.start + t, 1)).toEqual({ opacity: 1, faceWeight: 1 });
      expect(at(hold.start + t, 0)).toEqual({ opacity: 0, faceWeight: 0 });
    }
  });

  it("arrives after the deep-sky Flight caption has gone, and stays hidden among the nearby stars", () => {
    expect(at(timeline.holdOf("projects", 1)!.start + 0.5, 0)).toEqual({ opacity: 0, faceWeight: 0 });
    expect(at(toDeepSky.start + 0.7 * toDeepSky.length, 0)).toEqual({ opacity: 0, faceWeight: 0 });
    expect(at(toDeepSky.start + 0.9 * toDeepSky.length, 0).opacity).toBeGreaterThan(0);
  });

  it("hands over on a short Flight between two objects: the old Plate tilts away while the next one turns in", () => {
    expect(at(between.start + 0.15 * between.length, 0).opacity).toBeGreaterThan(0);
    expect(at(between.start + 0.15 * between.length, 1)).toEqual({ opacity: 0, faceWeight: 0 });
    expect(at(between.start + 0.85 * between.length, 0)).toEqual({ opacity: 0, faceWeight: 0 });
    expect(at(between.start + 0.85 * between.length, 1).opacity).toBeGreaterThan(0);
  });
});

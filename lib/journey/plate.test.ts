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
  const flight1 = timeline.flightBetween("home", "about")!;
  const aboutHold = timeline.holdOf("about")!;

  it("faces the visitor during the Hero Hold and tilts away as Flight 1 lifts off", () => {
    expect(heroPlateState(sampleTimeline(timeline, 0.5))).toEqual({ opacity: 1, faceWeight: 1 });

    const liftoff = heroPlateState(sampleTimeline(timeline, flight1.start + 0.05 * flight1.length));
    expect(liftoff.opacity).toBeGreaterThan(0);
    expect(liftoff.opacity).toBeLessThan(1);
    expect(liftoff.faceWeight).toBeGreaterThan(0);
    expect(liftoff.faceWeight).toBeLessThan(1);

    expect(heroPlateState(sampleTimeline(timeline, aboutHold.start + 0.2))).toEqual({
      opacity: 0,
      faceWeight: 0,
    });
  });

  it("turns to face the visitor on arrival at About, stays flat while reading, and tilts away as it departs toward the Skill Constellation", () => {
    // Arrival at end of Flight 1: tilting in and fading up.
    const arriving = aboutPlateState(sampleTimeline(timeline, flight1.start + 0.92 * flight1.length));
    expect(arriving.opacity).toBeGreaterThan(0);
    expect(arriving.opacity).toBeLessThan(1);
    expect(arriving.faceWeight).toBeGreaterThan(0);
    expect(arriving.faceWeight).toBeLessThan(1);

    // Reading portion of About Hold: squarely facing the visitor.
    expect(aboutPlateState(sampleTimeline(timeline, aboutHold.start + 0.3 * aboutHold.length)))
      .toEqual({ opacity: 1, faceWeight: 1 });

    // Departure toward the Skill Constellation: relaxes faceWeight toward 0 while fading out.
    const departing = aboutPlateState(sampleTimeline(timeline, aboutHold.start + 0.78 * aboutHold.length));
    expect(departing.opacity).toBeGreaterThan(0);
    expect(departing.opacity).toBeLessThan(1);
    expect(departing.faceWeight).toBeGreaterThan(0);
    expect(departing.faceWeight).toBeLessThan(0.6);

    // End of About Hold: fully gone and resting.
    expect(aboutPlateState(sampleTimeline(timeline, aboutHold.start + 0.95 * aboutHold.length)))
      .toEqual({ opacity: 0, faceWeight: 0 });
  });
});

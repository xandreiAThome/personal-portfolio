import { describe, expect, it } from "vitest";
import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { buildTimeline, sampleTimeline } from "./timeline";
import {
  aboutPlateState,
  cameraCssMatrix,
  contactPlateState,
  heroPlateState,
  isInFrontOfCamera,
  objectCssMatrix,
  PLATE_TRANSFORM_ORIGIN,
  plateBasis,
  plateFitScale,
  plateWorldScale,
} from "./plate";

describe("plateWorldScale", () => {
  it("maps 1 CSS pixel to exact world size at the Plate's Hold distance", () => {
    const worldPerPx = plateWorldScale(100, 60, 900);
    expect(worldPerPx * 900).toBeCloseTo(2 * 100 * Math.tan(Math.PI / 6), 5);
  });
});

describe("plateFitScale", () => {
  it("keeps a Plate at full size on a screen at least `fitHeight` tall, or without a `fitHeight`", () => {
    expect(plateFitScale(900, 760)).toBe(1);
    expect(plateFitScale(760, 760)).toBe(1);
    expect(plateFitScale(600)).toBe(1);
  });

  it("shrinks a Plate with the screen height below `fitHeight`", () => {
    expect(plateFitScale(684, 760)).toBeCloseTo(0.9, 5);
    expect(plateFitScale(380, 760)).toBeCloseTo(0.5, 5);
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
    const camQuat = new Quaternion();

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

  it("hangs a top-aligned Plate from the middle of its top edge", () => {
    const objMat = new Matrix4().makeTranslation(0, 0, 0);
    expect(objectCssMatrix(objMat, 0.1, "top").startsWith("translate(-50%,0) matrix3d(")).toBe(true);
    // The transform turns the box about the same point that the anchor holds.
    expect(PLATE_TRANSFORM_ORIGIN.center).toBe("50% 50%");
    expect(PLATE_TRANSFORM_ORIGIN.top).toBe("50% 0");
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
    const arriving = aboutPlateState(
      sampleTimeline(timeline, orbitFlight.start + 0.88 * orbitFlight.length),
    );
    expect(arriving.opacity).toBeGreaterThan(0);
    expect(arriving.opacity).toBeLessThan(1);
    expect(arriving.faceWeight).toBeGreaterThan(0);
    expect(arriving.faceWeight).toBeLessThan(1);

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

    const departing = aboutPlateState(
      sampleTimeline(timeline, moonFlight.start + 0.07 * moonFlight.length),
    );
    expect(departing.opacity).toBeGreaterThan(0);
    expect(departing.opacity).toBeLessThan(1);
    expect(departing.faceWeight).toBeGreaterThan(0);
    expect(departing.faceWeight).toBeLessThan(0.7);

    expect(
      aboutPlateState(sampleTimeline(timeline, moonFlight.start + 0.25 * moonFlight.length)),
    ).toEqual({ opacity: 0, faceWeight: 0 });
    expect(aboutPlateState(sampleTimeline(timeline, skillsHold.start + 0.5))).toEqual({
      opacity: 0,
      faceWeight: 0,
    });
  });

  it("turns the Contact Plates to face the visitor as the Flight out of the galaxy arrives, and keeps them through the Contact Hold", () => {
    for (const astrophotoCount of [3, 0]) {
      const journey = buildTimeline({ projectCount: 7, astrophotoCount });
      const contactHold = journey.holdOf("contact")!;
      const inbound = journey.flightBetween(astrophotoCount > 0 ? "astrophotos" : "projects", "contact")!;
      const flightAt = (t: number) => contactPlateState(sampleTimeline(journey, inbound.start + t * inbound.length));

      expect(flightAt(0.5)).toEqual({ opacity: 0, faceWeight: 0 });
      const arriving = flightAt(0.9);
      expect(arriving.opacity).toBeGreaterThan(0);
      expect(arriving.opacity).toBeLessThan(1);
      expect(arriving.faceWeight).toBeGreaterThan(0);
      expect(arriving.faceWeight).toBeLessThan(1);
      for (const t of [0, 0.5, 1]) {
        expect(contactPlateState(sampleTimeline(journey, contactHold.start + t * contactHold.length))).toEqual({
          opacity: 1,
          faceWeight: 1,
        });
      }
      expect(contactPlateState(sampleTimeline(journey, journey.holdOf("projects")!.start + 0.5))).toEqual({
        opacity: 0,
        faceWeight: 0,
      });
    }
  });
});

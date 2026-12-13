// Math classes from three's source modules, not from "three": this module
// loads with the page, before the scene, and "three" would bring the whole
// renderer into the first-load bundle.
import type { Matrix4 } from "three/src/math/Matrix4.js";
import { Quaternion } from "three/src/math/Quaternion.js";
import { dot, sub, type Vec3 } from "@/features/sky/lib/vector";
import {
  flightAt,
  isAboutHold,
  isAboutToSkillsFlight,
  isHoldAt,
  isHomeToAboutFlight,
  ramp,
  type TimelineSample,
} from "./timeline";

const DEG = Math.PI / 180;

/**
 * Turns a point projected by `Vector3.project` (normalized device
 * coordinates, -1 to 1) into CSS pixels from the top left of the canvas.
 */
export function canvasPixels(
  projected: { x: number; y: number },
  size: { width: number; height: number },
) {
  return {
    x: ((projected.x + 1) / 2) * size.width,
    y: ((1 - projected.y) / 2) * size.height,
  };
}

/**
 * World units per CSS pixel at `distance` from a perspective camera with
 * vertical field of view `fovDeg` and `viewportHeight` in CSS pixels.
 * Sizing a 3D Plate with this factor makes it render at crisp 1:1 CSS pixels
 * at its Hold distance, while shrinking naturally with distance during Flights.
 */
export function plateWorldScale(distance: number, fovDeg: number, viewportHeight: number): number {
  const visibleWorldHeight = 2 * distance * Math.tan((fovDeg * DEG) / 2);
  return visibleWorldHeight / Math.max(viewportHeight, 1);
}

/**
 * How much a Plate shrinks on a screen shorter than `fitHeight` CSS pixels:
 * `viewportHeight / fitHeight` there, and `1` (no change) on a taller screen
 * or without a `fitHeight`. The 3D scene shrinks with the screen height, so a
 * Plate that shrinks with it keeps its place next to its 3D heading.
 */
export function plateFitScale(viewportHeight: number, fitHeight?: number): number {
  if (fitHeight === undefined || viewportHeight >= fitHeight) return 1;
  return Math.max(viewportHeight, 1) / fitHeight;
}

/** True when `point` lies at least `minDistance` ahead of the camera along `cameraForward`. */
export function isInFrontOfCamera(
  point: Vec3,
  cameraPos: Vec3,
  cameraForward: Vec3,
  minDistance = 0.05,
): boolean {
  return dot(sub(point, cameraPos), cameraForward) > minDistance;
}

/**
 * Blends a Plate's quaternion from its resting orientation in the scene
 * (`faceWeight = 0`, during a Flight) to facing the camera (`faceWeight = 1`,
 * at its Hold).
 */
export function plateBasis(
  restQuaternion: Quaternion,
  cameraQuaternion: Quaternion,
  faceWeight: number,
  out = new Quaternion(),
): Quaternion {
  const clamped = Math.min(Math.max(faceWeight, 0), 1);
  return out.copy(restQuaternion).slerp(cameraQuaternion, clamped);
}

const epsilon = (value: number) => (Math.abs(value) < 1e-10 ? 0 : value);

/** Formats Three.js `camera.matrixWorldInverse` as a CSS3D `matrix3d(...)` transform. */
export function cameraCssMatrix(matrixWorldInverse: Matrix4): string {
  const e = matrixWorldInverse.elements;
  return (
    "matrix3d(" +
    `${epsilon(e[0])},${epsilon(-e[1])},${epsilon(e[2])},${epsilon(e[3])},` +
    `${epsilon(e[4])},${epsilon(-e[5])},${epsilon(e[6])},${epsilon(e[7])},` +
    `${epsilon(e[8])},${epsilon(-e[9])},${epsilon(e[10])},${epsilon(e[11])},` +
    `${epsilon(e[12])},${epsilon(-e[13])},${epsilon(e[14])},${epsilon(e[15])})`
  );
}

/**
 * Which point of a Plate sits on its anchor: its center, or the middle of its
 * top edge, so a Plate of any height hangs down from the anchor.
 */
export type PlateAlign = "center" | "top";

/** The CSS `transform-origin` that goes with each `PlateAlign`: the box turns about its anchored point. */
export const PLATE_TRANSFORM_ORIGIN: Record<PlateAlign, string> = {
  center: "50% 50%",
  top: "50% 0",
};

/** The CSS translation that moves each `PlateAlign`'s anchored point to the box's own origin. */
export const PLATE_ALIGN_TRANSLATE: Record<PlateAlign, string> = {
  center: "translate(-50%,-50%)",
  top: "translate(-50%,0)",
};

/**
 * Formats an object's world matrix (rotation + translation, unit scale) as a
 * CSS3D transform where each CSS pixel measures `worldPerPx` scene units. Use
 * it with `PLATE_TRANSFORM_ORIGIN[align]` as the box's transform origin.
 */
export function objectCssMatrix(worldMatrix: Matrix4, worldPerPx: number, align: PlateAlign = "center"): string {
  const e = worldMatrix.elements;
  const s = worldPerPx;
  return (
    `${PLATE_ALIGN_TRANSLATE[align]} matrix3d(` +
    `${epsilon(e[0] * s)},${epsilon(e[1] * s)},${epsilon(e[2] * s)},${epsilon(e[3])},` +
    `${epsilon(-e[4] * s)},${epsilon(-e[5] * s)},${epsilon(-e[6] * s)},${epsilon(e[7])},` +
    `${epsilon(e[8] * s)},${epsilon(e[9] * s)},${epsilon(e[10] * s)},${epsilon(e[11])},` +
    `${epsilon(e[12])},${epsilon(e[13])},${epsilon(e[14])},${epsilon(e[15])})`
  );
}

export interface PlateMotionState {
  opacity: number;
  faceWeight: number;
}

/**
 * Live opacity and face-camera weight for the Hero Plate across Hero Hold and
 * the Manila-to-Earth-orbit liftoff.
 */
export function heroPlateState(sample: TimelineSample): PlateMotionState {
  if (isHoldAt(sample, "home")) {
    return { opacity: 1, faceWeight: 1 };
  }
  if (isHomeToAboutFlight(sample)) {
    return {
      opacity: 1 - ramp(sample.t, 0.02, 0.22),
      faceWeight: 1 - ramp(sample.t, 0, 0.14),
    };
  }
  return { opacity: 0, faceWeight: 0 };
}

/**
 * Live opacity and face-camera weight for the About Plate in Earth orbit:
 * arrives at the end of `flight-home-to-about`, stays flat throughout
 * `hold-about`, and tilts back into 3D space as `flight-about-to-skills`
 * departs Earth orbit toward the Moon and Solar System.
 */
export function aboutPlateState(sample: TimelineSample): PlateMotionState {
  if (isHomeToAboutFlight(sample)) {
    return {
      opacity: ramp(sample.t, 0.76, 0.96),
      faceWeight: ramp(sample.t, 0.8, 1.0),
    };
  }
  if (isAboutHold(sample)) {
    return { opacity: 1, faceWeight: 1 };
  }
  if (isAboutToSkillsFlight(sample)) {
    return {
      opacity: 1 - ramp(sample.t, 0.02, 0.16),
      faceWeight: 1 - ramp(sample.t, 0, 0.12),
    };
  }
  return { opacity: 0, faceWeight: 0 };
}

/**
 * Live opacity and face-camera weight for the Contact Plates (the contact
 * form, the social links and the credits caption) at the Milky Way: they
 * arrive at the end of the Flight out of the galaxy and face the visitor
 * throughout the Contact Hold, the last span of the Journey.
 */
export function contactPlateState(sample: TimelineSample): PlateMotionState {
  if (isHoldAt(sample, "contact")) {
    return { opacity: 1, faceWeight: 1 };
  }
  const flight = flightAt(sample);
  if (flight?.kind === "astrophotos-to-contact" || flight?.kind === "projects-to-contact") {
    return {
      opacity: ramp(flight.t, 0.82, 0.97),
      faceWeight: ramp(flight.t, 0.86, 1.0),
    };
  }
  return { opacity: 0, faceWeight: 0 };
}

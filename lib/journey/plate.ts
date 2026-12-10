import type { Matrix4 } from "three";
import { Quaternion } from "three";
import { dot, sub, type Vec3 } from "@/lib/sky/vector";
import {
  isEarthToSunFlight,
  isHoldAt,
  ramp,
  type TimelineSample,
} from "./timeline";

const DEG = Math.PI / 180;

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
 * Formats an object's world matrix (rotation + translation, unit scale) as a
 * CSS3D transform where each CSS pixel measures `worldPerPx` scene units.
 */
export function objectCssMatrix(worldMatrix: Matrix4, worldPerPx: number): string {
  const e = worldMatrix.elements;
  const s = worldPerPx;
  return (
    "translate(-50%,-50%) matrix3d(" +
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
 * Flight 1 liftoff.
 */
export function heroPlateState(sample: TimelineSample): PlateMotionState {
  if (isHoldAt(sample, "home")) {
    return { opacity: 1, faceWeight: 1 };
  }
  if (isEarthToSunFlight(sample)) {
    return {
      opacity: 1 - ramp(sample.t, 0.01, 0.13),
      faceWeight: 1 - ramp(sample.t, 0, 0.08),
    };
  }
  return { opacity: 0, faceWeight: 0 };
}

/**
 * Live opacity and face-camera weight for the About Plate: turns to face the
 * visitor on arrival, stays flat while reading, then tilts back into 3D space
 * and fades out as the camera pans away toward the Skill Constellation.
 */
export function aboutPlateState(sample: TimelineSample): PlateMotionState {
  if (isEarthToSunFlight(sample)) {
    return {
      opacity: ramp(sample.t, 0.84, 0.98),
      faceWeight: ramp(sample.t, 0.88, 1.0),
    };
  }
  if (isHoldAt(sample, "about")) {
    return {
      opacity: 1 - ramp(sample.t, 0.68, 0.92),
      faceWeight: 1 - ramp(sample.t, 0.62, 0.88),
    };
  }
  return { opacity: 0, faceWeight: 0 };
}

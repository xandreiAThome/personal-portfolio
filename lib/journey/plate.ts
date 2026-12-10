import type { Matrix4 } from "three";
import { Quaternion } from "three";
import { dot, sub, type Vec3 } from "@/lib/sky/vector";
import {
  astrophotoHoldIndex,
  isAboutHold,
  isAboutToSkillsFlight,
  isHoldAt,
  isHomeToAboutFlight,
  projectHoldIndex,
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
 * Live opacity and face-camera weight for the Plate of the Project with
 * `index` in `order`: it turns in at the end of the Flight that arrives at
 * its star, faces the visitor throughout its Hold, and tilts away at the
 * start of the Flight that leaves its star.
 */
export function projectPlateState(sample: TimelineSample, index: number): PlateMotionState {
  if (projectHoldIndex(sample) === index) {
    return { opacity: 1, faceWeight: 1 };
  }
  const { span, t } = sample;
  if (span.kind !== "flight") return { opacity: 0, faceWeight: 0 };

  const arriving = span.to === "projects" && (span.toItemIndex ?? 0) === index;
  if (arriving) {
    // The long Flight from the Sun takes 2.5 screens, a short Flight only 0.5.
    // Each Plate (and each phone caption) waits until the Flight caption has gone.
    const [fadeFrom, turnFrom] = span.from === "projects" ? [0.7, 0.72] : [0.82, 0.84];
    return { opacity: ramp(t, fadeFrom, 0.96), faceWeight: ramp(t, turnFrom, 1) };
  }

  const leaving = span.from === "projects" && span.fromItemIndex === index;
  if (leaving) {
    const fadeTo = 0.3;
    return { opacity: 1 - ramp(t, 0.02, fadeTo), faceWeight: 1 - ramp(t, 0, fadeTo * 0.8) };
  }

  return { opacity: 0, faceWeight: 0 };
}

/**
 * Live opacity and face-camera weight for the framed Plate of the Astrophoto
 * with `index` in `order`: it turns in at the end of the Flight (or the
 * turn) that arrives at its object, faces the visitor throughout its Hold,
 * and tilts away as the camera turns to the next object.
 */
export function astrophotoPlateState(sample: TimelineSample, index: number): PlateMotionState {
  if (astrophotoHoldIndex(sample) === index) {
    return { opacity: 1, faceWeight: 1 };
  }
  const { span, t } = sample;
  if (span.kind !== "flight") return { opacity: 0, faceWeight: 0 };

  const arriving = span.to === "astrophotos" && (span.toItemIndex ?? 0) === index;
  if (arriving) {
    // The long Flight from the nearby stars waits until its Flight caption has gone.
    const [fadeFrom, turnFrom] = span.from === "astrophotos" ? [0.7, 0.72] : [0.82, 0.84];
    return { opacity: ramp(t, fadeFrom, 0.96), faceWeight: ramp(t, turnFrom, 1) };
  }

  const leaving = span.from === "astrophotos" && span.fromItemIndex === index;
  if (leaving) {
    const fadeTo = 0.3;
    return { opacity: 1 - ramp(t, 0.02, fadeTo), faceWeight: 1 - ramp(t, 0, fadeTo * 0.8) };
  }

  return { opacity: 0, faceWeight: 0 };
}

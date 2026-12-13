import type { CameraPose } from "./progress";
import { orthogonalUp } from "./earth-to-sun";
import { add, cross, normalize, scale, sub, type Vec3 } from "@/features/sky/lib/vector";

/** The scene camera's vertical field of view, in degrees. */
export const CAMERA_FOV_DEG = 60;

/** Where an object sits on the screen at its Hold, as tangent offsets from the screen center, per unit of depth. */
export interface ScreenOffset {
  right: number;
  up: number;
}

/** The camera frame at the start of a Hold. */
export interface HoldFrame {
  /** The object (star, deep-sky object, or overview focal center) in scene coordinates. */
  object: Vec3;
  /** The camera position at the start of the Hold. */
  position: Vec3;
  /** Unit vectors of the camera: forward (into the screen), right and up on the screen. */
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  /** The object's depth in front of the camera, in scene units. */
  depth: number;
}

/**
 * The camera frame of a Hold looking along unit vector `toward` at `object`
 * from `depth` scene units away, placing `object` at `offset` on the screen
 * with `north` up.
 */
export function orientedHoldFrame(
  object: Vec3,
  toward: Vec3,
  offset: ScreenOffset,
  north: Vec3,
  depth: number,
): HoldFrame {
  const dir = normalize(toward);
  const roughUp = orthogonalUp(dir, north);
  const roughRight = normalize(cross(dir, roughUp));
  const forward = normalize(sub(sub(dir, scale(roughRight, offset.right)), scale(roughUp, offset.up)));
  const up = orthogonalUp(forward, north);
  const right = normalize(cross(forward, up));
  const toObject = add(add(forward, scale(right, offset.right)), scale(up, offset.up));
  const position = sub(object, scale(toObject, depth));
  return { object, position, forward, right, up, depth };
}

/**
 * The camera frame of a Hold at `object`: the camera sits `depth` in front of
 * the object, on the line from Earth to it, so the object shows against its
 * true background sky (ADR 0002: move the camera, never the object). The
 * object lands at `offset` on the screen, with `north` up.
 */
export function holdFrame(object: Vec3, offset: ScreenOffset, north: Vec3, depth: number): HoldFrame {
  return orientedHoldFrame(object, normalize(object), offset, north, depth);
}

/** A point in front of a Hold camera: `x` right and `y` up, as tangent offsets per unit of depth. */
export function pointInFrame(frame: HoldFrame, x: number, y: number): Vec3 {
  const { position, forward, right, up, depth } = frame;
  return add(position, scale(add(add(forward, scale(right, x)), scale(up, y)), depth));
}

/**
 * The camera pose at `t` (0 to 1) through a Hold: the camera drifts slowly
 * forward and right, by `drift` per unit of depth over the whole Hold.
 */
export function holdPose(frame: HoldFrame, t: number, drift: { forward: number; right: number }): CameraPose {
  const clamped = Math.min(Math.max(t, 0), 1);
  const position = add(
    add(frame.position, scale(frame.forward, drift.forward * frame.depth * clamped)),
    scale(frame.right, drift.right * frame.depth * clamped),
  );
  return { position, target: add(position, scale(frame.forward, frame.depth)), up: frame.up };
}

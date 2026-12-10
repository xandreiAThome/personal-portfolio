import type { CameraPose } from "./progress";
import {
  interpolateKeys,
  orthogonalUp,
  prepareKeys,
  type PoseKey,
  type PreparedKeys,
  type ScenePart,
} from "./earth-to-sun";
import {
  astrophotoHoldIndex,
  isAstrophotoToAstrophotoFlight,
  isProjectsToAstrophotosFlight,
  isProjectsToContactFlight,
  piecewiseStops,
  type TimelineSample,
} from "./timeline";
import { deepSkyPosition, type SceneLayout } from "@/lib/sky/layout";
import type { SkyPosition } from "@/lib/sky/coordinates";
import { add, cross, length, normalize, scale, sub, type Vec3 } from "@/lib/sky/vector";

/** An Astrophoto's object: a sky position and its distance from Earth in light-years, if known. */
export type DeepSkyObjectPosition = SkyPosition & { distance?: number };

/**
 * Where the object sits on the screen at its Hold, as tangent offsets from
 * the screen center (right and up, per unit of depth). On a wide screen the
 * object sits in the middle, under its Plate. On a phone it sits in the
 * upper middle, above the bottom caption.
 */
const OBJECT_ON_SCREEN = {
  wide: { right: 0, up: -0.04 },
  narrow: { right: 0, up: 0.14 },
} as const;

/** How far the camera drifts toward the object during a Hold, per unit of depth. */
const HOLD_DRIFT = 0.012;

/** The camera frame at the start of one Astrophoto Hold. */
export interface DeepSkyHoldFrame {
  /** The object, in scene coordinates. */
  object: Vec3;
  /** The camera position at the start of the Hold: Earth. */
  position: Vec3;
  /** Unit vectors of the camera: forward (into the screen), right and up on the screen. */
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  /** The object's depth in front of the camera, in scene units. */
  depth: number;
}

/**
 * The camera frame at an Astrophoto's Hold. The camera looks from Earth, so
 * the object shows in its true direction against its true background sky,
 * with celestial north up, as in the owner's photograph (ADR 0002: the
 * camera turns, the objects never move).
 */
export function deepSkyHoldFrame(
  layout: SceneLayout,
  target: DeepSkyObjectPosition,
  narrow: boolean,
): DeepSkyHoldFrame {
  const object = deepSkyPosition(layout, target);
  const toward = normalize(object);
  const north = layout.celestialNorth;
  const offset = narrow ? OBJECT_ON_SCREEN.narrow : OBJECT_ON_SCREEN.wide;

  const roughUp = orthogonalUp(toward, north);
  const roughRight = normalize(cross(toward, roughUp));
  const forward = normalize(
    sub(sub(toward, scale(roughRight, offset.right)), scale(roughUp, offset.up)),
  );
  const up = orthogonalUp(forward, north);
  const right = normalize(cross(forward, up));
  const position: Vec3 = [0, 0, 0];
  const depth = length(object);
  return { object, position, forward, right, up, depth };
}

/** A point in front of a Hold camera: `x` right and `y` up, as tangent offsets per unit of `depth`. */
export function pointInDeepSkyFrame(frame: DeepSkyHoldFrame, x: number, y: number): Vec3 {
  const { position, forward, right, up, depth } = frame;
  return add(position, scale(add(add(forward, scale(right, x)), scale(up, y)), depth));
}

function holdPoseOf(frame: DeepSkyHoldFrame, t: number): CameraPose {
  const clamped = Math.min(Math.max(t, 0), 1);
  const position = add(frame.position, scale(frame.forward, HOLD_DRIFT * frame.depth * clamped));
  return { position, target: add(position, scale(frame.forward, frame.depth)), up: frame.up };
}

function poseKey(t: number, pose: CameraPose): PoseKey {
  return { t, position: pose.position, target: pose.target, up: pose.up };
}

/**
 * The long Flight away from the last Project star: the camera turns toward
 * where it is going, then flies there.
 */
function longFlightKeys(departure: CameraPose, arrival: CameraPose): PreparedKeys {
  const heading = normalize(sub(arrival.target, arrival.position));
  const travel = sub(arrival.position, departure.position);
  return prepareKeys([
    poseKey(0, departure),
    {
      t: 0.3,
      position: add(departure.position, scale(travel, 0.04)),
      target: add(departure.position, scale(heading, 1000)),
      up: arrival.up,
    },
    {
      t: 0.7,
      position: add(departure.position, scale(travel, 0.7)),
      target: add(departure.position, scale(heading, 1000 + length(travel))),
      up: arrival.up,
    },
    poseKey(1, arrival),
  ]);
}

export interface DeepSkyFlightPath {
  /**
   * The camera pose for a sample on the Flight from the last Project star, at
   * an Astrophoto Hold or on a short Flight between objects. Without
   * Astrophotos, on the Flight from the last Project star straight to the
   * Milky Way. `null` elsewhere.
   */
  poseAt: (sample: TimelineSample) => CameraPose | null;
  /** The pose where the anchored stretch ends and Contact takes over. */
  exitPose: CameraPose;
  /** The camera frame at the start of each Astrophoto Hold, in `order`. */
  frames: readonly DeepSkyHoldFrame[];
}

/**
 * The camera path beyond the nearby stars: the long Flight from the last
 * Project star to the first deep-sky object, a Hold at each Astrophoto in
 * `order`, and a short turn from each object to the next. With no
 * Astrophotos, the long Flight goes straight to the Milky Way instead.
 */
export function deepSkyFlightPath(
  layout: SceneLayout,
  departure: CameraPose,
  targets: readonly DeepSkyObjectPosition[],
  { narrow }: { narrow: boolean },
): DeepSkyFlightPath {
  const frames = targets.map((target) => deepSkyHoldFrame(layout, target, narrow));
  const contact = layout.poses.contact;
  const firstArrival = frames.length ? holdPoseOf(frames[0], 0) : contact;
  const longFlight = longFlightKeys(departure, firstArrival);

  const turns: PreparedKeys[] = frames
    .slice(1)
    .map((next, i) => prepareKeys([poseKey(0, holdPoseOf(frames[i], 1)), poseKey(1, holdPoseOf(next, 0))]));

  const exitPose = frames.length ? holdPoseOf(frames[frames.length - 1], 1) : contact;

  const poseAt = (sample: TimelineSample): CameraPose | null => {
    const hold = astrophotoHoldIndex(sample);
    if (hold !== null) return frames[hold] ? holdPoseOf(frames[hold], sample.t) : null;
    if (isProjectsToAstrophotosFlight(sample)) return frames.length ? interpolateKeys(longFlight, sample.t) : null;
    if (isProjectsToContactFlight(sample)) return frames.length ? null : interpolateKeys(longFlight, sample.t);
    if (isAstrophotoToAstrophotoFlight(sample) && sample.span.kind === "flight") {
      const keys = turns[sample.span.fromItemIndex ?? 0];
      return keys ? interpolateKeys(keys, sample.t) : null;
    }
    return null;
  };

  return { poseAt, exitPose, frames };
}

/** How visible each part of the scene is at the Astrophoto Holds: the real stars frame each object. */
export const ASTROPHOTOS_VISIBILITY: Partial<Record<ScenePart, number>> = {
  stars: 0.8,
  deepSky: 1,
  milkyWay: 0.1,
};

/**
 * How visible each part of the scene is beyond the nearby stars, from 0 to
 * 1, or `null` before the last Project Hold ends. At the Astrophoto Holds it
 * matches `VISIBILITY.astrophotos` in `fade.tsx`, where Contact takes over.
 */
export function deepSkyFlightVisibility(part: ScenePart, sample: TimelineSample): number | null {
  const { t } = sample;
  if (isProjectsToAstrophotosFlight(sample)) {
    switch (part) {
      case "stars":
        return 0.8;
      case "nearbyStars":
        return piecewiseStops(t, [[0, 1], [0.45, 0]]);
      case "solarSystem":
        return piecewiseStops(t, [[0, 0.25], [0.3, 0]]);
      case "deepSky":
        return piecewiseStops(t, [[0.4, 0], [0.85, 1]]);
      case "milkyWay":
        return piecewiseStops(t, [[0.5, 0], [1, 0.1]]);
      default:
        return 0;
    }
  }
  if (isProjectsToContactFlight(sample)) {
    switch (part) {
      case "stars":
        return piecewiseStops(t, [[0, 0.8], [0.75, 0]]);
      case "nearbyStars":
        return piecewiseStops(t, [[0, 1], [0.4, 0]]);
      case "solarSystem":
        return piecewiseStops(t, [[0, 0.25], [0.3, 0]]);
      case "milkyWay":
        return piecewiseStops(t, [[0.3, 0], [0.9, 1]]);
      default:
        return 0;
    }
  }
  if (astrophotoHoldIndex(sample) !== null || isAstrophotoToAstrophotoFlight(sample)) {
    return ASTROPHOTOS_VISIBILITY[part] ?? 0;
  }
  return null;
}

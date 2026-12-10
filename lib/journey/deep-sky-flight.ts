import type { CameraPose } from "./progress";
import { holdFrame, holdPose, type HoldFrame } from "./hold-frame";
import {
  interpolateKeys,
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
import { add, length, normalize, scale, sub, turnToward, type Vec3 } from "@/lib/sky/vector";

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

/**
 * How far in front of the camera a deep-sky object sits at its Hold, in scene
 * units. The nearest object the Journey shows (the Pleiades, 1,650 units out)
 * keeps its Hold camera beyond the Project stars, which end near 1,200 units.
 */
export const DEEP_SKY_HOLD_DEPTH = 360;

/** How far the camera drifts toward the object during a Hold, per unit of depth. */
const HOLD_DRIFT = { forward: 0.04, right: 0 } as const;

/**
 * The camera frame at an Astrophoto's Hold. The camera sits on the line from
 * Earth to the object, out beyond the nearby stars, so the object shows in
 * its true direction from Earth against its true background sky, with
 * celestial north up, as in the owner's photograph (ADR 0002: the camera
 * moves, the objects never move).
 */
export function deepSkyHoldFrame(layout: SceneLayout, target: DeepSkyObjectPosition, narrow: boolean): HoldFrame {
  const offset = narrow ? OBJECT_ON_SCREEN.narrow : OBJECT_ON_SCREEN.wide;
  return holdFrame(deepSkyPosition(layout, target), offset, layout.celestialNorth, DEEP_SKY_HOLD_DEPTH);
}

function holdPoseOf(frame: HoldFrame, t: number): CameraPose {
  return holdPose(frame, t, HOLD_DRIFT);
}

function poseKey(t: number, pose: CameraPose): PoseKey {
  return { t, position: pose.position, target: pose.target, up: pose.up };
}

function smoothstep(x: number): number {
  const c = Math.min(Math.max(x, 0), 1);
  return c * c * (3 - 2 * c);
}

/**
 * A path around Earth from `from` to `to` whose distance from Earth never
 * goes back: the direction from Earth turns along the great circle by
 * `sweep(u)` while the distance moves by `climb(u)`, both from 0 to 1 and
 * never decreasing.
 */
function outwardPath(from: Vec3, to: Vec3, sweep: (u: number) => number, climb: (u: number) => number) {
  const fromDistance = length(from);
  const toDistance = length(to);
  const fromDirection = normalize(from);
  const toDirection = normalize(to);
  return (u: number): Vec3 =>
    scale(
      turnToward(fromDirection, toDirection, sweep(u)),
      fromDistance + (toDistance - fromDistance) * climb(u),
    );
}

/**
 * The long Flight away from the last Project star to the first object. The
 * first object can lie on the far side of the sky, so the camera never cuts
 * back past Earth: it first flies on past the star, then curves around
 * Earth while it climbs, looking where it goes, and last flies straight out
 * toward the object, which is then ahead.
 */
function longFlightPose(departure: CameraPose, arrival: CameraPose): (t: number) => CameraPose {
  const position = outwardPath(
    departure.position,
    arrival.position,
    (u) => smoothstep((u - 0.15) / 0.6),
    (u) => 0.25 * smoothstep(u / 0.3) + 0.45 * smoothstep((u - 0.15) / 0.6) + 0.3 * smoothstep((u - 0.7) / 0.3),
  );
  const heading = (u: number) => normalize(sub(position(u + 1e-3), position(u - 1e-3)));
  const travel = (u: number): PoseKey => {
    const at = position(u);
    return { t: u, position: at, target: add(at, heading(u)), up: arrival.up };
  };
  const look = prepareKeys([poseKey(0, departure), travel(0.35), travel(0.5), travel(0.62), poseKey(1, arrival)]);
  return (t) => {
    const at = position(t);
    const turned = interpolateKeys(look, t);
    return { position: at, target: add(at, sub(turned.target, turned.position)), up: turned.up };
  };
}

/**
 * A short Flight from one object to the next: the camera turns from the old
 * object to the new one while it moves around Earth, never back toward it.
 */
function shortFlightPose(departure: CameraPose, arrival: CameraPose): (t: number) => CameraPose {
  const position = outwardPath(departure.position, arrival.position, smoothstep, smoothstep);
  const look = prepareKeys([poseKey(0, departure), poseKey(1, arrival)]);
  return (t) => {
    const at = position(t);
    const turned = interpolateKeys(look, t);
    return { position: at, target: add(at, sub(turned.target, turned.position)), up: turned.up };
  };
}

/**
 * The long Flight away from the last Project star straight to the Milky Way,
 * when there are no Astrophotos: the camera turns toward where it is going,
 * then flies there.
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
}

/**
 * The camera path beyond the nearby stars: the long Flight from the last
 * Project star out to the first deep-sky object, a Hold at each Astrophoto
 * in `order`, and a short Flight from each object to the next. With no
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
  const toFirstObject = frames.length ? longFlightPose(departure, holdPoseOf(frames[0], 0)) : null;
  const toGalaxy = longFlightKeys(departure, contact);
  const shortFlights = frames
    .slice(1)
    .map((next, i) => shortFlightPose(holdPoseOf(frames[i], 1), holdPoseOf(next, 0)));

  const exitPose = frames.length ? holdPoseOf(frames[frames.length - 1], 1) : contact;

  const poseAt = (sample: TimelineSample): CameraPose | null => {
    const hold = astrophotoHoldIndex(sample);
    if (hold !== null) return frames[hold] ? holdPoseOf(frames[hold], sample.t) : null;
    if (isProjectsToAstrophotosFlight(sample)) return toFirstObject ? toFirstObject(sample.t) : null;
    if (isProjectsToContactFlight(sample)) return frames.length ? null : interpolateKeys(toGalaxy, sample.t);
    if (isAstrophotoToAstrophotoFlight(sample) && sample.span.kind === "flight") {
      const flight = shortFlights[sample.span.fromItemIndex ?? 0];
      return flight ? flight(sample.t) : null;
    }
    return null;
  };

  return { poseAt, exitPose };
}

/** How visible each part of the scene is at the Astrophoto Holds: the real stars frame each object, and the nearby stars are behind the camera. */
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

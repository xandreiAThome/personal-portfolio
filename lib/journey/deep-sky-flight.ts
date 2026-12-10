import type { CameraPose } from "./progress";
import { holdFrame, holdPose, orientedHoldFrame, type HoldFrame } from "./hold-frame";
import {
  interpolateKeys,
  prepareKeys,
  type PoseKey,
  type PreparedKeys,
  type ScenePart,
} from "./earth-to-sun";
import { blendCameraPoses, type InspectSample } from "./entry-inspect";
import { flightAt, isHoldAt, piecewiseStops, type TimelineSample } from "./timeline";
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

/** Where the deep-sky cluster center sits on screen at the Astrophotos Intro overview. */
const INTRO_CLUSTER_ON_SCREEN = {
  wide: { right: 0.2, up: 0.02 },
  narrow: { right: 0, up: 0.14 },
} as const;

/**
 * How far in front of the camera a deep-sky object sits at its Hold, in scene
 * units. The nearest object the Journey shows (the Pleiades, 1,650 units out)
 * keeps its Hold camera beyond the Project stars, which end near 1,200 units.
 */
export const DEEP_SKY_HOLD_DEPTH = 360;

/** Distance from the focal point along the deep-sky average direction for the Intro overview. */
const ASTROPHOTOS_INTRO_FOCAL_DISTANCE = 2200;
const ASTROPHOTOS_INTRO_DEPTH = 2900;

/** How far the camera drifts toward the object during a Hold, per unit of depth. */
const HOLD_DRIFT = { forward: 0.04, right: 0 } as const;
const INTRO_DRIFT = { forward: 0.015, right: 0.008 } as const;

/**
 * Computes the average sky direction of `targets` so the Astrophotos Intro
 * frames the owner's glowing deep-sky objects. Falls back to the first target
 * (or galactic center) when directions cancel out or there are no targets.
 */
export function astrophotosIntroDirection(
  layout: SceneLayout,
  targets: readonly DeepSkyObjectPosition[],
): Vec3 {
  if (targets.length === 0) return layout.galaxy.towardCenter;
  let sum: Vec3 = [0, 0, 0];
  for (const target of targets) {
    sum = add(sum, layout.direction(target));
  }
  if (length(sum) > 0.05) return normalize(sum);
  return layout.direction(targets[0]);
}

/**
 * The wide deep-sky overview camera frame at the Astrophotos Intro Hold: aimed
 * along the average direction of the deep-sky targets with celestial north up,
 * leaving room on the left for the Intro Plate on wide screens and below on phones.
 */
export function astrophotosIntroFrame(
  layout: SceneLayout,
  targets: readonly DeepSkyObjectPosition[],
  narrow: boolean,
): HoldFrame {
  const dir = astrophotosIntroDirection(layout, targets);
  const focalPoint = scale(dir, ASTROPHOTOS_INTRO_FOCAL_DISTANCE);
  const offset = narrow ? INTRO_CLUSTER_ON_SCREEN.narrow : INTRO_CLUSTER_ON_SCREEN.wide;
  return orientedHoldFrame(focalPoint, dir, offset, layout.celestialNorth, ASTROPHOTOS_INTRO_DEPTH);
}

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

function introPoseOf(frame: HoldFrame, t: number): CameraPose {
  return holdPose(frame, t, INTRO_DRIFT);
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
 * A short Flight from one deep-sky object to the next: the camera turns from
 * the old object to the new one while it moves around Earth, never back toward it.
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
 * The long Flight away from the nearby stars to the deep-sky overview or the
 * Milky Way: turns toward the destination, then glides smoothly into place.
 */
function longFlightKeys(departure: CameraPose, arrival: CameraPose): PreparedKeys {
  const heading = normalize(sub(arrival.target, arrival.position));
  const travel = sub(arrival.position, departure.position);
  return prepareKeys([
    poseKey(0, departure),
    {
      t: 0.3,
      position: add(departure.position, scale(travel, 0.14)),
      target: add(departure.position, scale(heading, 1500)),
      up: arrival.up,
    },
    {
      t: 0.72,
      position: add(departure.position, scale(travel, 0.76)),
      target: add(departure.position, scale(heading, 1500 + length(travel))),
      up: arrival.up,
    },
    poseKey(1, arrival),
  ]);
}

export interface DeepSkyFlightPath {
  /**
   * The vertical camera pose for a sample on the Flight from Projects to
   * Astrophotos Intro, at the Astrophotos Intro Hold, or (without Astrophotos)
   * on the Flight from Projects straight to the Milky Way. `null` elsewhere.
   */
  poseAt: (sample: TimelineSample) => CameraPose | null;
  /**
   * The cross-axis camera pose while entering, inspecting, switching, or
   * exiting an Astrophoto entry. `null` when not inspecting Astrophotos.
   */
  inspectPose: (inspect: InspectSample) => CameraPose | null;
  /** The camera pose at Astrophoto `index` (`t` in `[0, 1]`). */
  entryPose: (index: number, t?: number) => CameraPose | null;
  /** The pose where the anchored stretch ends and Contact takes over. */
  exitPose: CameraPose;
}

/**
 * The camera path beyond the nearby stars:
 * - Vertical Journey: long Flight from Projects Intro out to the Astrophotos
 *   Intro overview (and its Hold), or straight to the Milky Way when there are
 *   no Astrophotos.
 * - Cross-axis opt-in inspection: smooth flights from the overview out to each
 *   deep-sky object in its true direction, great-circle flights between objects,
 *   and back to the overview.
 */
export function deepSkyFlightPath(
  layout: SceneLayout,
  departure: CameraPose,
  targets: readonly DeepSkyObjectPosition[],
  { narrow }: { narrow: boolean },
): DeepSkyFlightPath {
  const intro = astrophotosIntroFrame(layout, targets, narrow);
  const introArrival = introPoseOf(intro, 0);
  const frames = targets.map((target) => deepSkyHoldFrame(layout, target, narrow));
  const contact = layout.poses.contact;

  const toIntro = targets.length ? longFlightKeys(departure, introArrival) : null;
  const toGalaxy = longFlightKeys(departure, contact);

  const exitPose = targets.length ? introPoseOf(intro, 1) : contact;

  const poseAt = (sample: TimelineSample): CameraPose | null => {
    if (targets.length && isHoldAt(sample, "astrophotos")) {
      return introPoseOf(intro, sample.t);
    }
    const flight = flightAt(sample);
    switch (flight?.kind) {
      case "projects-to-astrophotos":
        return toIntro ? interpolateKeys(toIntro, flight.t) : null;
      case "projects-to-contact":
        return targets.length ? null : interpolateKeys(toGalaxy, flight.t);
      default:
        return null;
    }
  };

  const entryPose = (index: number, t = 0): CameraPose | null =>
    frames[index] ? holdPoseOf(frames[index], t) : null;

  const inspectPose = (inspect: InspectSample): CameraPose | null => {
    if (inspect.section !== "astrophotos" || frames.length === 0) return null;
    if (!inspect.transition) {
      return inspect.settledIndex !== null ? entryPose(inspect.settledIndex, 0) : null;
    }

    const { kind, fromIndex, toIndex, t, fromPose } = inspect.transition;
    if (kind === "depart") return null;

    if (kind === "enter" && toIndex !== null && frames[toIndex]) {
      const start = fromPose ?? introArrival;
      const arrival = holdPoseOf(frames[toIndex], 0);
      return blendCameraPoses(start, arrival, t);
    }

    if (kind === "switch" && toIndex !== null && frames[toIndex]) {
      const start =
        fromPose ?? (fromIndex !== null && frames[fromIndex] ? holdPoseOf(frames[fromIndex], 0) : introArrival);
      const arrival = holdPoseOf(frames[toIndex], 0);
      return shortFlightPose(start, arrival)(t);
    }

    if (kind === "exit") {
      const start =
        fromPose ?? (fromIndex !== null && frames[fromIndex] ? holdPoseOf(frames[fromIndex], 0) : introArrival);
      return blendCameraPoses(start, introArrival, t);
    }

    return null;
  };

  return { poseAt, inspectPose, entryPose, exitPose };
}

/** How visible each part of the scene is at the Astrophotos Intro Hold and Astrophoto entries. */
export const ASTROPHOTOS_VISIBILITY: Partial<Record<ScenePart, number>> = {
  stars: 0.8,
  deepSky: 1,
  milkyWay: 0.1,
};

/**
 * How visible each part of the scene is beyond the nearby stars, from 0 to
 * 1, or `null` before the Projects Intro Hold ends.
 */
export function deepSkyFlightVisibility(part: ScenePart, sample: TimelineSample): number | null {
  const { t } = sample;
  const flight = flightAt(sample);
  if (flight?.kind === "projects-to-astrophotos") {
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
  if (flight?.kind === "projects-to-contact") {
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
  if (isHoldAt(sample, "astrophotos")) {
    return ASTROPHOTOS_VISIBILITY[part] ?? 0;
  }
  return null;
}

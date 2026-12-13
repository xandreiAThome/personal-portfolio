import type { CameraPose } from "./progress";
import { holdFrame, holdPose, orientedHoldFrame, type HoldFrame } from "./hold-frame";
import {
  interpolateKeys,
  orthogonalUp,
  prepareKeys,
  type PoseKey,
  type PreparedKeys,
  type ScenePart,
} from "./earth-to-sun";
import type { EntryViewSample } from "./entry-view";
import { flightAt, isHoldAt, piecewiseStops, type TimelineSample } from "./timeline";
import { deepSkyPosition, PILLARS_OF_CREATION, type SceneLayout } from "@/features/sky/lib/layout";
import type { SkyPosition } from "@/features/sky/lib/coordinates";
import { add, cross, length, normalize, scale, sub, turnToward, type Vec3 } from "@/features/sky/lib/vector";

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

/** Where the Pillars of Creation (M16) sit on screen at the Astrophotos Intro Hold. */
const INTRO_PILLARS_ON_SCREEN = {
  wide: { right: 0.28, up: -0.02 },
  narrow: { right: 0, up: 0.06 },
} as const;

/**
 * How far in front of the camera a deep-sky object sits at its Hold, in scene
 * units. The nearest object the Journey shows (the Pleiades, 1,650 units out)
 * keeps its Hold camera beyond the Project stars, which end near 1,200 units.
 */
export const DEEP_SKY_HOLD_DEPTH = 360;

/**
 * Telephoto distance from the Pillars of Creation (M16) at the Astrophotos
 * Intro Hold so the four depth-separated pillars stay cohesive as a single
 * reaching-hand silhouette instead of splaying in wide-angle perspective.
 */
export const ASTROPHOTOS_INTRO_DEPTH = {
  wide: 800,
  narrow: 1750,
} as const;

/** How far the camera drifts toward the object during a Hold, per unit of depth. */
const HOLD_DRIFT = { forward: 0.04, right: 0 } as const;
const INTRO_DRIFT = { forward: 0.02, right: 0.03 } as const;
const GALAXY_DRIFT = { forward: 0.02, right: 0.006 } as const;

/**
 * How the camera sees the whole Milky Way at the Contact Hold: from above the
 * disk at `elevationDeg`, `depth` scene units from the Sun, with the Sun ("you
 * are here") at `sun` on the screen, as tangent offsets per unit of depth.
 * The galactic center is to the right of the Sun. On a wide screen the Sun
 * sits left of the middle, beside the contact Plates, and the galaxy fills
 * the right. On a phone the whole galaxy fits the width, above the bottom
 * caption.
 */
const GALAXY_VIEW = {
  wide: { elevationDeg: 60, depth: 20_000, sun: { right: -0.16, up: 0.12 } },
  narrow: { elevationDeg: 62, depth: 40_000, sun: { right: -0.12, up: 0.27 } },
} as const;

/**
 * The camera frame at the Contact Hold: the whole Milky Way seen from outside,
 * looking down on its true galactic plane, with the Sun (at the scene origin)
 * placed beside the contact Plates and the galactic center level to its right.
 */
export function galaxyHoldFrame(layout: SceneLayout, narrow: boolean): HoldFrame {
  const view = narrow ? GALAXY_VIEW.narrow : GALAXY_VIEW.wide;
  const { towardCenter, north } = layout.galaxy;
  const elevation = (view.elevationDeg * Math.PI) / 180;
  // Looking down on the disk from the side where the galactic center shows to the right.
  const side = cross(towardCenter, north);
  const toward = normalize(
    add(scale(north, -Math.sin(elevation)), scale(side, -Math.cos(elevation))),
  );
  const roughUp = orthogonalUp(toward, north);
  const roughRight = normalize(cross(toward, roughUp));
  const forward = normalize(
    sub(sub(toward, scale(roughRight, view.sun.right)), scale(roughUp, view.sun.up)),
  );
  // Screen up is square to the line from the Sun to the galactic center, so that line stays level.
  const up = normalize(cross(towardCenter, forward));
  const right = normalize(cross(forward, up));
  const object: Vec3 = [0, 0, 0];
  const toObject = add(add(forward, scale(right, view.sun.right)), scale(up, view.sun.up));
  const position = sub(object, scale(toObject, view.depth));
  return { object, position, forward, right, up, depth: view.depth };
}

/**
 * The viewing direction at the Astrophotos Intro Hold: orbited around M16 ~45°
 * out of the galactic plane and away from Sagittarius A* so the Pillars of
 * Creation stand against a calm deep-space starfield instead of the bright
 * Galactic Center (ADR 0002: move the camera, not the object).
 */
export function astrophotosIntroDirection(layout: SceneLayout): Vec3 {
  const { towardCenter, north } = layout.galaxy;
  const side = cross(towardCenter, north);
  return normalize(
    add(add(scale(north, 0.64), scale(towardCenter, -0.74)), scale(side, 0.20)),
  );
}

/**
 * The camera frame at the Astrophotos Intro Hold: anchored on M16 (the Pillars
 * of Creation) at its true sky coordinates while looking away from the
 * galactic plane and Galactic Center, placing the nebula on the right beside
 * the Intro Plate on wide screens and in the upper middle on phones.
 */
export function astrophotosIntroFrame(layout: SceneLayout, narrow: boolean): HoldFrame {
  const pillars = deepSkyPosition(layout, PILLARS_OF_CREATION);
  const toward = astrophotosIntroDirection(layout);
  const offset = narrow ? INTRO_PILLARS_ON_SCREEN.narrow : INTRO_PILLARS_ON_SCREEN.wide;
  const depth = narrow ? ASTROPHOTOS_INTRO_DEPTH.narrow : ASTROPHOTOS_INTRO_DEPTH.wide;
  return orientedHoldFrame(pillars, toward, offset, layout.celestialNorth, depth);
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

function galaxyPoseOf(frame: HoldFrame, t: number): CameraPose {
  return holdPose(frame, t, GALAXY_DRIFT);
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
 * The climb out of the galaxy to the Milky Way Contact Hold: sweeps smoothly
 * around Earth while rising monotonically away from the Sun so the camera never
 * dips back inward, turning smoothly to frame the whole galactic disk.
 */
function climbToGalaxyPose(departure: CameraPose, arrival: CameraPose): (t: number) => CameraPose {
  const position = outwardPath(
    departure.position,
    arrival.position,
    smoothstep,
    (u) => Math.pow(smoothstep(u), 1.35),
  );
  const look = prepareKeys([poseKey(0, departure), poseKey(1, arrival)]);
  return (t) => {
    const at = position(t);
    const turned = interpolateKeys(look, t);
    return { position: at, target: add(at, sub(turned.target, turned.position)), up: turned.up };
  };
}

export interface DeepSkyFlightPath {
  /**
   * The vertical camera pose for a sample on the Flight from Projects to
   * Astrophotos Intro, at the Astrophotos Intro Hold, on the Flight out of the
   * galaxy to the Milky Way (from the Astrophotos Intro, or without
   * Astrophotos from the Projects Intro), and at the Contact Hold. `null`
   * elsewhere.
   */
  poseAt: (sample: TimelineSample) => CameraPose | null;
  /**
   * The cross-axis camera pose while opening, showing, switching, or
   * exiting an Astrophoto entry. `null` when no Astrophoto Entry is open.
   */
  entryViewPose: (entryView: EntryViewSample) => CameraPose | null;
  /** The camera pose at Astrophoto `index` (`t` in `[0, 1]`). */
  entryPose: (index: number, t?: number) => CameraPose | null;
  /** The pose where the Flight out of the galaxy to the Milky Way starts. */
  exitPose: CameraPose;
}

/**
 * The camera path beyond the nearby stars:
 * - Vertical Journey: long Flight from Projects Intro out to the Astrophotos
 *   Intro overview (and its Hold), then out of the galaxy to the whole Milky
 *   Way and the Contact Hold. Without Astrophotos, the Flight goes from the
 *   Projects Intro straight to the Milky Way.
 * - Opt-in Entry views: smooth flights from the overview out to each
 *   deep-sky object in its true direction, great-circle flights between objects,
 *   and back to the overview.
 */
/**
 * The long Flight away from the nearby stars to the deep-sky Intro Hold: turns
 * toward the Pillars of Creation (M16), then glides smoothly into place.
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

export function deepSkyFlightPath(
  layout: SceneLayout,
  departure: CameraPose,
  targets: readonly DeepSkyObjectPosition[],
  { narrow }: { narrow: boolean },
): DeepSkyFlightPath {
  const intro = astrophotosIntroFrame(layout, narrow);
  const introArrival = introPoseOf(intro, 0);
  const frames = targets.map((target) => deepSkyHoldFrame(layout, target, narrow));
  const galaxy = galaxyHoldFrame(layout, narrow);

  const toIntro = targets.length ? longFlightKeys(departure, introArrival) : null;
  const exitPose = targets.length ? introPoseOf(intro, 1) : departure;
  const toGalaxy = climbToGalaxyPose(exitPose, galaxyPoseOf(galaxy, 0));

  const poseAt = (sample: TimelineSample): CameraPose | null => {
    if (isHoldAt(sample, "contact")) return galaxyPoseOf(galaxy, sample.t);
    if (targets.length && isHoldAt(sample, "astrophotos")) {
      return introPoseOf(intro, sample.t);
    }
    const flight = flightAt(sample);
    switch (flight?.kind) {
      case "projects-to-astrophotos":
        return toIntro ? interpolateKeys(toIntro, flight.t) : null;
      case "astrophotos-to-contact":
        return targets.length ? toGalaxy(flight.t) : null;
      case "projects-to-contact":
        return targets.length ? null : toGalaxy(flight.t);
      default:
        return null;
    }
  };

  const entryPose = (index: number, t = 0): CameraPose | null =>
    frames[index] ? holdPoseOf(frames[index], t) : null;

  const entryViewPose = (entryView: EntryViewSample): CameraPose | null => {
    if (entryView.section !== "astrophotos" || frames.length === 0) return null;
    if (!entryView.flight) {
      return entryView.settledIndex !== null ? entryPose(entryView.settledIndex, 0) : null;
    }

    const { kind, fromIndex, toIndex, t, fromPose } = entryView.flight;
    if (kind === "depart") return null;

    if (kind === "enter" && toIndex !== null && frames[toIndex]) {
      const start = fromPose ?? introArrival;
      const arrival = holdPoseOf(frames[toIndex], 0);
      return shortFlightPose(start, arrival)(t);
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
      return shortFlightPose(start, introArrival)(t);
    }

    return null;
  };

  return { poseAt, entryViewPose, entryPose, exitPose };
}

/** How visible each part of the scene is at the Astrophotos Intro Hold and Astrophoto entries. */
export const ASTROPHOTOS_VISIBILITY: Partial<Record<ScenePart, number>> = {
  stars: 0.8,
  deepSky: 1,
  milkyWay: 0.1,
};

/** How visible each part of the scene is at the Contact Hold: only the whole Milky Way. */
export const CONTACT_VISIBILITY: Partial<Record<ScenePart, number>> = {
  milkyWay: 1,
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
  if (flight?.kind === "astrophotos-to-contact") {
    switch (part) {
      case "stars":
        return piecewiseStops(t, [[0, 0.8], [0.7, 0]]);
      case "deepSky":
        return piecewiseStops(t, [[0.05, 1], [0.4, 0]]);
      case "milkyWay":
        return piecewiseStops(t, [[0.25, 0.1], [0.9, 1]]);
      default:
        return 0;
    }
  }
  if (isHoldAt(sample, "astrophotos")) {
    return ASTROPHOTOS_VISIBILITY[part] ?? 0;
  }
  if (isHoldAt(sample, "contact")) {
    return CONTACT_VISIBILITY[part] ?? 0;
  }
  return null;
}

import type { CameraPose } from "./progress";
import {
  earthToSunPath,
  interpolateKeys,
  prepareKeys,
  type PoseKey,
  type PreparedKeys,
  type ScenePart,
} from "./earth-to-sun";
import { blendCameraPoses, type EntryViewSample } from "./entry-view";
import { flightAt, isHoldAt, piecewiseStops, type TimelineSample } from "./timeline";
import { nearbyStarPosition, type SceneLayout } from "@/features/sky/lib/layout";
import type { SkyPosition } from "@/features/sky/lib/coordinates";
import { add, length, normalize, scale, sub } from "@/features/sky/lib/vector";
import { holdFrame, holdPose, orientedHoldFrame, type HoldFrame } from "./hold-frame";

/** A Project's star: a sky position and its distance from Earth in light-years. */
export type ProjectStarPosition = SkyPosition & { distance: number };

/** How far in front of the camera a Project star sits at its Hold, in scene units. */
export const STAR_HOLD_DEPTH = 60;

/** How far from the Sun the Projects Intro overview camera sits, in scene units. */
export const PROJECTS_INTRO_DEPTH = 2600;

/**
 * Where the Project star sits on the screen at its Hold, as tangent offsets
 * from the screen center (right and up, per unit of depth). On a wide screen
 * the star sits right of center and its Plate fills the left. On a phone the
 * star sits in the upper middle, above the bottom caption.
 */
const STAR_ON_SCREEN = {
  wide: { right: 0.35, up: 0.02 },
  narrow: { right: 0, up: 0.1 },
} as const;

/** Where the Sun / nearby-stars center sits on screen at the Projects Intro overview. */
const INTRO_CENTER_ON_SCREEN = {
  wide: { right: 0.24, up: 0.02 },
  narrow: { right: 0, up: 0.14 },
} as const;

/** How far the camera drifts toward and past the star during a Hold, per unit of depth. */
const HOLD_DRIFT = { forward: 0.04, right: 0.02 } as const;
const INTRO_DRIFT = { forward: 0.02, right: 0.01 } as const;

/**
 * The wide overview camera frame at the Projects Intro Hold: looks down on the
 * ecliptic from `PROJECTS_INTRO_DEPTH`, placing the Sun and surrounding shell
 * of nearby stars right of center on desktop (beside the Intro Plate) and in
 * the upper middle on phones.
 */
export function projectsIntroFrame(layout: SceneLayout, narrow: boolean): HoldFrame {
  const eclipticNorth = normalize(layout.poses.about.up);
  const toward = normalize(sub(layout.poses.projects.target, layout.poses.projects.position));
  const offset = narrow ? INTRO_CENTER_ON_SCREEN.narrow : INTRO_CENTER_ON_SCREEN.wide;
  return orientedHoldFrame([0, 0, 0], toward, offset, eclipticNorth, PROJECTS_INTRO_DEPTH);
}

/**
 * The camera frame at a Project star's Hold. The camera sits on the line
 * from Earth to the star, so the star shows against its true background sky
 * (ADR 0002: move the camera, never the star).
 */
export function starHoldFrame(layout: SceneLayout, star: ProjectStarPosition, narrow: boolean): HoldFrame {
  const eclipticNorth = normalize(layout.poses.about.up);
  const offset = narrow ? STAR_ON_SCREEN.narrow : STAR_ON_SCREEN.wide;
  return holdFrame(nearbyStarPosition(layout, star), offset, eclipticNorth, STAR_HOLD_DEPTH);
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

/**
 * Builds an arced flight between two stars (or from any pose to a star) that
 * bends back toward the Sun so the camera never brushes past a star along the way.
 */
function arcedStarFlight(
  from: CameraPose,
  toFrame: HoldFrame,
  eclipticNorth: readonly [number, number, number],
): PreparedKeys {
  const to = holdPoseOf(toFrame, 0);
  const middle = scale(add(from.position, to.position), 0.5);
  const separation = length(sub(to.position, from.position));
  const midLen = length(middle);
  const inward = midLen > 1e-3 ? scale(middle, 1 / midLen) : eclipticNorth;
  const arced = sub(middle, scale(inward, 0.2 * separation + 15));
  return prepareKeys([
    poseKey(0, from),
    { t: 0.5, position: arced, target: toFrame.object, up: eclipticNorth },
    poseKey(1, to),
  ]);
}

export interface StarFlightPath {
  /**
   * The vertical camera pose for a sample on the Flight from the Sun or at the
   * Projects Intro Hold. `null` elsewhere.
   */
  poseAt: (sample: TimelineSample) => CameraPose | null;
  /**
   * The cross-axis camera pose while opening, showing, switching, or
   * exiting a Project entry. `null` when no Project Entry is open.
   */
  entryViewPose: (entryView: EntryViewSample) => CameraPose | null;
  /** The camera pose at Project `index` (`t` in `[0, 1]`). */
  entryPose: (index: number, t?: number) => CameraPose | null;
  /** The pose at the end of the Projects Intro Hold, where the next Waypoint takes over. */
  exitPose: CameraPose;
}

/**
 * The camera path among the nearby stars:
 * - Vertical Journey: the long Flight out of the Solar System to the wide
 *   Projects Intro overview, and the Projects Intro Hold.
 * - Opt-in Entry views: smooth flights from the overview into any
 *   Project star, arced flights between Project stars, and back to the overview.
 */
export function starFlightPath(
  layout: SceneLayout,
  stars: readonly ProjectStarPosition[],
  { narrow }: { narrow: boolean },
): StarFlightPath {
  const intro = projectsIntroFrame(layout, narrow);
  const frames = stars.map((star) => starHoldFrame(layout, star, narrow));
  const departure = earthToSunPath(layout).skillsHoldPose(1);
  const eclipticNorth = normalize(layout.poses.about.up);

  const introArrival = introPoseOf(intro, 0);
  const outward = sub(introArrival.position, departure.position);
  const longFlight: PreparedKeys = prepareKeys([
    poseKey(0, departure),
    {
      t: 0.24,
      position: add(departure.position, scale(outward, 0.06)),
      target: [0, 0, 0],
      up: eclipticNorth,
    },
    {
      t: 0.65,
      position: add(departure.position, scale(outward, 0.64)),
      target: [0, 0, 0],
      up: eclipticNorth,
    },
    poseKey(1, introArrival),
  ]);

  const enterFlights: PreparedKeys[] = frames.map((targetFrame) => {
    const arrival = holdPoseOf(targetFrame, 0);
    const travel = sub(arrival.position, introArrival.position);
    return prepareKeys([
      poseKey(0, introArrival),
      {
        t: 0.35,
        position: add(introArrival.position, scale(travel, 0.3)),
        target: targetFrame.object,
        up: eclipticNorth,
      },
      {
        t: 0.72,
        position: add(introArrival.position, scale(travel, 0.78)),
        target: targetFrame.object,
        up: eclipticNorth,
      },
      poseKey(1, arrival),
    ]);
  });

  const exitPose = introPoseOf(intro, 1);

  const poseAt = (sample: TimelineSample): CameraPose | null => {
    if (isHoldAt(sample, "projects")) return introPoseOf(intro, sample.t);
    const flight = flightAt(sample);
    if (flight?.kind === "about-to-projects") return interpolateKeys(longFlight, flight.t);
    return null;
  };

  const entryPose = (index: number, t = 0): CameraPose | null =>
    frames[index] ? holdPoseOf(frames[index], t) : null;

  const entryViewPose = (entryView: EntryViewSample): CameraPose | null => {
    if (entryView.section !== "projects") return null;
    if (!entryView.flight) {
      return entryView.settledIndex !== null ? entryPose(entryView.settledIndex, 0) : null;
    }

    const { kind, fromIndex, toIndex, t, fromPose } = entryView.flight;
    if (kind === "depart") return null;

    if (kind === "enter" && toIndex !== null && frames[toIndex]) {
      if (fromPose) {
        return interpolateKeys(arcedStarFlight(fromPose, frames[toIndex], eclipticNorth), t);
      }
      return interpolateKeys(enterFlights[toIndex], t);
    }

    if (kind === "switch" && toIndex !== null && frames[toIndex]) {
      const startPose =
        fromPose ?? (fromIndex !== null && frames[fromIndex] ? holdPoseOf(frames[fromIndex], 0) : introArrival);
      return interpolateKeys(arcedStarFlight(startPose, frames[toIndex], eclipticNorth), t);
    }

    if (kind === "exit") {
      const startPose =
        fromPose ?? (fromIndex !== null && frames[fromIndex] ? holdPoseOf(frames[fromIndex], 0) : introArrival);
      return blendCameraPoses(startPose, introArrival, t);
    }

    return null;
  };

  return { poseAt, entryViewPose, entryPose, exitPose };
}

/**
 * How visible each part of the scene is among the nearby stars, from 0 to 1,
 * or `null` outside the Projects.
 */
export function starFlightVisibility(part: ScenePart, sample: TimelineSample): number | null {
  const flight = flightAt(sample);
  if (flight?.kind === "about-to-projects") {
    const { t } = flight;
    switch (part) {
      case "stars":
        return piecewiseStops(t, [[0, 0.55], [0.5, 0.8]]);
      case "solarSystem":
        return piecewiseStops(t, [[0, 1], [0.45, 0.25]]);
      case "skillConstellation":
        return piecewiseStops(t, [[0, 1], [0.18, 0]]);
      case "nearbyStars":
        return piecewiseStops(t, [[0, 0.15], [0.5, 0.7], [0.85, 1]]);
      default:
        return 0;
    }
  }
  if (isHoldAt(sample, "projects")) {
    return PROJECTS_VISIBILITY[part] ?? 0;
  }
  return null;
}

/** How visible each part of the scene is at the Projects Intro Hold and Project entries. */
export const PROJECTS_VISIBILITY: Partial<Record<ScenePart, number>> = {
  stars: 0.8,
  solarSystem: 0.25,
  nearbyStars: 1,
};

import type { CameraPose } from "./progress";
import {
  earthToSunPath,
  interpolateKeys,
  prepareKeys,
  type PoseKey,
  type PreparedKeys,
  type ScenePart,
} from "./earth-to-sun";
import { flightAt, itemHoldIndex, piecewiseStops, type TimelineSample } from "./timeline";
import { nearbyStarPosition, type SceneLayout } from "@/lib/sky/layout";
import type { SkyPosition } from "@/lib/sky/coordinates";
import { add, length, normalize, scale, sub } from "@/lib/sky/vector";
import { holdFrame, holdPose, type HoldFrame } from "./hold-frame";

/** A Project's star: a sky position and its distance from Earth in light-years. */
export type ProjectStarPosition = SkyPosition & { distance: number };

/** How far in front of the camera a Project star sits at its Hold, in scene units. */
export const STAR_HOLD_DEPTH = 60;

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

/** How far the camera drifts toward and past the star during a Hold, per unit of depth. */
const HOLD_DRIFT = { forward: 0.04, right: 0.02 } as const;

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

function poseKey(t: number, pose: CameraPose): PoseKey {
  return { t, position: pose.position, target: pose.target, up: pose.up };
}

export interface StarFlightPath {
  /**
   * The camera pose for a sample on the Flight from the Sun, at a Project
   * Hold or on a short Flight between Project stars. `null` elsewhere.
   */
  poseAt: (sample: TimelineSample) => CameraPose | null;
  /** The pose at the end of the last Project Hold, where the next Waypoint takes over. */
  exitPose: CameraPose;
}

/**
 * The camera path among the nearby stars: the long Flight out of the Solar
 * System to the first Project star, a Hold at each Project star in `order`,
 * and a short Flight from each star to the next.
 */
export function starFlightPath(
  layout: SceneLayout,
  stars: readonly ProjectStarPosition[],
  { narrow }: { narrow: boolean },
): StarFlightPath {
  const frames = stars.map((star) => starHoldFrame(layout, star, narrow));
  const departure = earthToSunPath(layout).skillsHoldPose(1);
  const eclipticNorth = normalize(layout.poses.about.up);

  const longFlight: PreparedKeys | null = frames.length
    ? (() => {
        const arrival = holdPoseOf(frames[0], 0);
        const outward = sub(arrival.position, departure.position);
        const firstStar = frames[0].object;
        return prepareKeys([
          poseKey(0, departure),
          {
            t: 0.22,
            position: add(departure.position, scale(outward, 0.04)),
            target: firstStar,
            up: eclipticNorth,
          },
          {
            t: 0.62,
            position: add(departure.position, scale(outward, 0.62)),
            target: firstStar,
            up: eclipticNorth,
          },
          poseKey(1, arrival),
        ]);
      })()
    : null;

  const shortFlights: PreparedKeys[] = frames.slice(1).map((next, i) => {
    const from = holdPoseOf(frames[i], 1);
    const to = holdPoseOf(next, 0);
    // Arc back toward the Sun, away from the shell of stars, so the camera
    // never brushes past a star on the way, even between close neighbours.
    const middle = scale(add(from.position, to.position), 0.5);
    const separation = length(sub(next.object, frames[i].object));
    const arced = sub(middle, scale(normalize(middle), 0.2 * separation + 15));
    return prepareKeys([
      poseKey(0, from),
      { t: 0.5, position: arced, target: next.object, up: eclipticNorth },
      poseKey(1, to),
    ]);
  });

  const exitPose = frames.length ? holdPoseOf(frames[frames.length - 1], 1) : departure;

  const poseAt = (sample: TimelineSample): CameraPose | null => {
    const hold = itemHoldIndex(sample, "projects");
    if (hold !== null) return frames[hold] ? holdPoseOf(frames[hold], sample.t) : null;
    const flight = flightAt(sample);
    if (flight?.kind === "about-to-projects") return longFlight ? interpolateKeys(longFlight, flight.t) : null;
    if (flight?.kind === "project-to-project") {
      const keys = shortFlights[flight.span.fromItemIndex ?? 0];
      return keys ? interpolateKeys(keys, flight.t) : null;
    }
    return null;
  };

  return { poseAt, exitPose };
}

/**
 * How visible each part of the scene is among the nearby stars, from 0 to 1,
 * or `null` outside the Projects. During a Project Hold it matches
 * `VISIBILITY.projects` in `fade.tsx`, where the next Waypoint takes over.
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
  if (itemHoldIndex(sample, "projects") !== null || flight?.kind === "project-to-project") {
    return PROJECTS_VISIBILITY[part] ?? 0;
  }
  return null;
}

/** How visible each part of the scene is at the Project Holds. */
export const PROJECTS_VISIBILITY: Partial<Record<ScenePart, number>> = {
  stars: 0.8,
  solarSystem: 0.25,
  nearbyStars: 1,
};

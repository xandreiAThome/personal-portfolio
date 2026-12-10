import type { CameraPose } from "./progress";
import {
  earthToSunPath,
  interpolateKeys,
  orthogonalUp,
  prepareKeys,
  type PoseKey,
  type PreparedKeys,
  type ScenePart,
} from "./earth-to-sun";
import {
  isAboutToProjectsFlight,
  isLeavingProjectsFlight,
  isProjectToProjectFlight,
  piecewiseStops,
  projectHoldIndex,
  type TimelineSample,
} from "./timeline";
import { nearbyStarPosition, type SceneLayout } from "@/lib/sky/layout";
import type { SkyPosition } from "@/lib/sky/coordinates";
import { add, cross, length, normalize, scale, sub, type Vec3 } from "@/lib/sky/vector";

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

/** The camera frame at the start of one Project Hold. */
export interface StarHoldFrame {
  /** The star, in scene coordinates. */
  star: Vec3;
  /** The camera position at the start of the Hold. */
  position: Vec3;
  /** Unit vectors of the camera: forward (into the screen), right and up on the screen. */
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  /** The star's depth in front of the camera, in scene units. */
  depth: number;
}

/**
 * The camera frame at a Project star's Hold. The camera sits on the line
 * from Earth to the star, so the star shows against its true background sky
 * (ADR 0002: move the camera, never the star).
 */
export function starHoldFrame(
  layout: SceneLayout,
  star: ProjectStarPosition,
  narrow: boolean,
): StarHoldFrame {
  const starPos = nearbyStarPosition(layout, star);
  const towardStar = normalize(starPos);
  const eclipticNorth = normalize(layout.poses.about.up);
  const offset = narrow ? STAR_ON_SCREEN.narrow : STAR_ON_SCREEN.wide;

  const roughUp = orthogonalUp(towardStar, eclipticNorth);
  const roughRight = normalize(cross(towardStar, roughUp));
  const forward = normalize(
    sub(sub(towardStar, scale(roughRight, offset.right)), scale(roughUp, offset.up)),
  );
  const up = orthogonalUp(forward, eclipticNorth);
  const right = normalize(cross(forward, up));
  const depth = STAR_HOLD_DEPTH;
  const toStar = add(add(forward, scale(right, offset.right)), scale(up, offset.up));
  const position = sub(starPos, scale(toStar, depth));
  return { star: starPos, position, forward, right, up, depth };
}

/** A point in front of a Hold camera: `x` right and `y` up, as tangent offsets per unit of `depth`. */
export function pointInFrame(frame: StarHoldFrame, x: number, y: number, depth = frame.depth): Vec3 {
  return add(
    add(add(frame.position, scale(frame.forward, depth)), scale(frame.right, x * depth)),
    scale(frame.up, y * depth),
  );
}

function holdPoseOf(frame: StarHoldFrame, t: number): CameraPose {
  const clamped = Math.min(Math.max(t, 0), 1);
  const position = add(
    add(frame.position, scale(frame.forward, HOLD_DRIFT.forward * frame.depth * clamped)),
    scale(frame.right, HOLD_DRIFT.right * frame.depth * clamped),
  );
  return { position, target: add(position, scale(frame.forward, frame.depth)), up: frame.up };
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
  /** The camera frame at the start of each Project Hold, in `order`. */
  frames: readonly StarHoldFrame[];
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
        const firstStar = frames[0].star;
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
    const separation = length(sub(next.star, frames[i].star));
    const arced = sub(middle, scale(normalize(middle), 0.2 * separation + 15));
    return prepareKeys([
      poseKey(0, from),
      { t: 0.5, position: arced, target: next.star, up: eclipticNorth },
      poseKey(1, to),
    ]);
  });

  const exitPose = frames.length ? holdPoseOf(frames[frames.length - 1], 1) : departure;

  const poseAt = (sample: TimelineSample): CameraPose | null => {
    const hold = projectHoldIndex(sample);
    if (hold !== null) return frames[hold] ? holdPoseOf(frames[hold], sample.t) : null;
    if (isAboutToProjectsFlight(sample)) {
      return longFlight ? interpolateKeys(longFlight, sample.t) : null;
    }
    if (isProjectToProjectFlight(sample) && sample.span.kind === "flight") {
      const keys = shortFlights[sample.span.fromItemIndex ?? 0];
      return keys ? interpolateKeys(keys, sample.t) : null;
    }
    return null;
  };

  return { poseAt, exitPose, frames };
}

/**
 * How visible each part of the scene is among the nearby stars, from 0 to 1,
 * or `null` outside the Projects. During a Project Hold it matches
 * `VISIBILITY.projects` in `fade.tsx`, where the next Waypoint takes over.
 */
export function starFlightVisibility(part: ScenePart, sample: TimelineSample): number | null {
  if (isAboutToProjectsFlight(sample)) {
    const { t } = sample;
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
  if (projectHoldIndex(sample) !== null || isProjectToProjectFlight(sample) || isLeavingProjectsFlight(sample)) {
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

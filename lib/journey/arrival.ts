import { add, cross, dot, length, normalize, reject, scale, sub } from "@/features/sky/lib/vector";
import { EARTH_RADIUS, orthogonalUp, type ScenePart } from "./earth-to-sun";
import type { CameraPose } from "./progress";
import { formatFlightDistance, type ReadoutText } from "./readout-text";
import { isHoldAt, piecewiseStops, ramp, sampleTimeline, type JourneyTimeline } from "./timeline";

/** The length of the Arrival, in milliseconds. */
export const ARRIVAL_MS = 2500;
/** The interface fades in over the last part of the Arrival, in milliseconds. */
export const ARRIVAL_LANDING_MS = 500;
/** The share of the Arrival after which the Hero title starts to gather. */
export const ARRIVAL_TITLE_AT = 0.75;
/**
 * How high above the Hero pose the Arrival starts, in scene units. This is
 * far more than a true 100 km, so the curve of the Earth reads at a glance
 * (ADR 0002). The readout shows the true height.
 */
export const ARRIVAL_START_ALTITUDE = 0.14;
/** How far the first view of the Arrival looks below the horizon, in degrees. */
export const ARRIVAL_START_PITCH_DEG = -35;
/** The height that the readout shows at the start, in km. */
export const ARRIVAL_START_KM = 100;
/** The wait before the Hero title gathers when there is no Arrival, in seconds. */
const GATHER_DELAY_WITHOUT_ARRIVAL_SEC = 0.45;
/** The share of the Arrival where the camera starts to tilt up to the Hero view. */
const TILT_FROM = 0.55;

/** The radius of the drawn Earth surface, in scene units. */
const SURFACE_RADIUS = EARTH_RADIUS * 1.005;
const RAD = Math.PI / 180;

/**
 * Where the Arrival is:
 * - `off`: it does not play on this load.
 * - `armed`: it will play. The scene loads and holds the first view.
 * - `playing`: it started at `startMs` (`performance.now()` time). It ends
 *   by itself `ARRIVAL_MS` later.
 * - `skipped`: the visitor jumped to the end at `atMs`.
 */
export type ArrivalState =
  | { status: "off" }
  | { status: "armed" }
  | { status: "playing"; startMs: number }
  | { status: "skipped"; atMs: number };

/** The phase of the interface over the scene: hidden, fading in, or shown. */
export type ArrivalChrome = "hidden" | "landing" | "shown";

export interface ArrivalSample {
  /** True while the Arrival owns the camera. */
  active: boolean;
  /** The share of the Arrival that played, from 0 to 1. */
  s: number;
  chrome: ArrivalChrome;
  /** The wait before the Hero title gathers, in seconds, or `null` while it must not start yet. */
  gatherDelaySec: number | null;
}

const ENDED: Omit<ArrivalSample, "chrome"> = { active: false, s: 1, gatherDelaySec: 0 };

/** The Arrival at the moment `nowMs`. */
export function sampleArrival(state: ArrivalState, nowMs: number): ArrivalSample {
  switch (state.status) {
    case "off":
      return { active: false, s: 1, chrome: "shown", gatherDelaySec: GATHER_DELAY_WITHOUT_ARRIVAL_SEC };
    case "armed":
      return { active: true, s: 0, chrome: "hidden", gatherDelaySec: null };
    case "skipped":
      return { ...ENDED, chrome: nowMs - state.atMs < ARRIVAL_LANDING_MS ? "landing" : "shown" };
    case "playing": {
      const elapsed = Math.max(nowMs - state.startMs, 0);
      if (elapsed >= ARRIVAL_MS) return { ...ENDED, chrome: "shown" };
      const s = elapsed / ARRIVAL_MS;
      return {
        active: true,
        s,
        chrome: elapsed < ARRIVAL_MS - ARRIVAL_LANDING_MS ? "hidden" : "landing",
        gatherDelaySec: s >= ARRIVAL_TITLE_AT ? 0 : null,
      };
    }
  }
}

/**
 * The Arrival, if it owns the camera at `nowMs`: it is active, and the live
 * page is at the Hero Hold. Otherwise `null`.
 */
export function activeArrival(
  state: ArrivalState,
  timeline: JourneyTimeline,
  frame: { inAnchoredStretch: boolean; scrollScreens: number },
  nowMs = performance.now(),
): ArrivalSample | null {
  if (state.status === "off" || !frame.inAnchoredStretch) return null;
  const sample = sampleArrival(state, nowMs);
  if (!sample.active) return null;
  return isHoldAt(sampleTimeline(timeline, frame.scrollScreens), "home") ? sample : null;
}

/** Starts an armed Arrival at `nowMs`. Any other state stays as it is. */
export function startArrival(state: ArrivalState, nowMs: number): ArrivalState {
  return state.status === "armed" ? { status: "playing", startMs: nowMs } : state;
}

/** Jumps an armed or playing Arrival to its end at `nowMs`. Any other state stays as it is. */
export function skipArrival(state: ArrivalState, nowMs: number): ArrivalState {
  if (state.status === "armed") return { status: "skipped", atMs: nowMs };
  if (state.status === "playing" && nowMs - state.startMs < ARRIVAL_MS) {
    return { status: "skipped", atMs: nowMs };
  }
  return state;
}

/** The share of the start height that the camera has come down, from 0 to 1. Fast at first, soft at the end. */
function descent(s: number): number {
  const c = Math.min(Math.max(s, 0), 1);
  return 1 - (1 - c) ** 3;
}

/** How far the horizon is below the level, in degrees, seen from `distance` from the center of the Earth. */
function horizonDip(distance: number): number {
  return Math.acos(Math.min(SURFACE_RADIUS / distance, 1)) / RAD;
}

function smoothstep(x: number): number {
  const c = Math.min(Math.max(x, 0), 1);
  return c * c * (3 - 2 * c);
}

/**
 * The camera pose at the share `s` of the Arrival. The camera falls straight
 * down onto `end`, the first pose of the Hero Hold. It looks along the
 * azimuth of `end`. First it follows the horizon as the horizon rises, then
 * it tilts up into `end`.
 */
export function arrivalPose(end: CameraPose, s: number): CameraPose {
  const localUp = normalize(end.position);
  const endForward = normalize(sub(end.target, end.position));
  const level = normalize(reject(endForward, localUp));
  const endPitch = Math.asin(Math.min(Math.max(dot(endForward, localUp), -1), 1)) / RAD;

  const height = ARRIVAL_START_ALTITUDE * (1 - descent(s));
  const position = add(end.position, scale(localUp, height));

  // Follow the horizon: the start pitch, scaled by how far the horizon dips now.
  const startDip = horizonDip(length(end.position) + ARRIVAL_START_ALTITUDE);
  const followPitch = ARRIVAL_START_PITCH_DEG * (horizonDip(length(position)) / startDip);
  const tilt = smoothstep(ramp(s, TILT_FROM, 1));
  const pitch = (followPitch + (endPitch - followPitch) * tilt) * RAD;

  const forward = normalize(add(scale(level, Math.cos(pitch)), scale(localUp, Math.sin(pitch))));
  // Keep the roll of `end` (none, for the Hero Hold).
  const endRight = normalize(cross(endForward, end.up));
  const up = orthogonalUp(forward, cross(endRight, forward));
  return { position, target: add(position, forward), up };
}

/** The distance readout during the Arrival: the true height, from 100 km down to 0 km. */
export function arrivalReadout(s: number): ReadoutText {
  const km = ARRIVAL_START_KM * (1 - descent(s));
  return { value: formatFlightDistance(km), detail: "Altitude" };
}

/** How visible each part of the scene is at the share `s` of the Arrival, from 0 to 1. */
export function arrivalVisibility(part: ScenePart, s: number): number {
  switch (part) {
    case "stars":
      return 1;
    case "earthGlobe":
      return piecewiseStops(s, [[0.75, 1], [0.93, 0]]);
    case "earthHalo":
      return piecewiseStops(s, [[0.5, 1], [0.88, 0]]);
    case "horizonHaze":
      return piecewiseStops(s, [[0.2, 0], [0.9, 1]]);
    case "homeSky":
    case "skyline":
      return piecewiseStops(s, [[0.7, 0], [0.94, 1]]);
    default:
      return 0;
  }
}

/** The input to `shouldPlayArrival`, read once the scene is about to load. */
export interface ArrivalConditions {
  /** `window.location.hash`, with its `#`, or `""`. */
  hash: string;
  /** The scroll position, in screen heights. */
  scrollScreens: number;
  /** Where the Hero Hold ends, in screen heights. */
  homeHoldEnd: number;
}

/**
 * True when the Arrival plays: the Journey starts at the Hero. A deep link
 * such as `#projects`, or a restored scroll position past the Hero Hold,
 * starts elsewhere. The system reduced-motion setting does not stop it, as it
 * does not stop the rest of the live Journey (see `sceneMode`). The accessible
 * mode does, because it replaces the live scene.
 */
export function shouldPlayArrival({ hash, scrollScreens, homeHoldEnd }: ArrivalConditions): boolean {
  if (hash !== "" && hash !== "#" && hash !== "#home") return false;
  return scrollScreens <= homeHoldEnd;
}

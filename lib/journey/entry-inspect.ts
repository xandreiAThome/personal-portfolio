// Math classes from three's source modules, not from "three": this module
// loads with the page, before the scene, and "three" would bring the whole
// renderer into the first-load bundle.
import { Matrix4 } from "three/src/math/Matrix4.js";
import { Quaternion } from "three/src/math/Quaternion.js";
import { Vector3 } from "three/src/math/Vector3.js";
import { add, normalize, scale, sub, type Vec3 } from "@/lib/sky/vector";
import { orthogonalUp } from "./earth-to-sun";
import type { PlateMotionState } from "./plate";
import type { CameraPose } from "./progress";
import { flightEasing } from "./step-scroll";
import { flightAt, isHoldAt, ramp, window4, type ItemWaypointId, type TimelineSample } from "./timeline";
import {
  deepSkyLightYears,
  lightYears,
} from "@/lib/sky/readout";
import {
  formatFlightDistance,
  KM_PER_LIGHT_YEAR,
  type FlightCaption,
  type FlightDistanceOptions,
  type ReadoutText,
} from "./readout-text";

/** Durations (in milliseconds) of the short cross-axis Flights between an Intro Hold and its entries. */
export const INSPECT_DURATIONS_MS = {
  /** Intro overview -> entry star/object. */
  enter: 1100,
  /** Entry -> neighbouring or jumped entry. */
  switch: 1050,
  /** Entry -> back to section Intro overview. */
  exit: 950,
  /** Seamless camera blend when leaving an entry directly into a vertical Flight. */
  depart: 700,
} as const;

export type InspectFlightKind = "enter" | "switch" | "exit" | "depart";

export interface InspectFlight {
  readonly kind: InspectFlightKind;
  readonly section: ItemWaypointId;
  /** Entry being left (`null` when entering from the Intro overview). */
  readonly fromIndex: number | null;
  /** Entry being arrived at (`null` when exiting to Intro or departing vertically). */
  readonly toIndex: number | null;
  readonly startedAtMs: number;
  readonly durationMs: number;
  /** Captured live camera pose at the instant the Flight started, for seamless mid-Flight handoff. */
  readonly fromPose?: CameraPose;
}

/** One Project or Astrophoto: its Section and its index in `order`. */
export interface EntryRef {
  readonly section: ItemWaypointId;
  readonly index: number;
}

export interface EntryInspectState {
  /** Section currently inspecting an entry (`null` when resting on the main vertical Journey). */
  readonly section: ItemWaypointId | null;
  /** Currently settled entry index, or destination entry index while entering/switching (`null` when idle or exiting). */
  readonly index: number | null;
  /** Active timed cross-axis Flight, or `null` when settled. */
  readonly flight: InspectFlight | null;
}

export interface InspectSample {
  /** Active section (`null` when completely idle on the main vertical Journey). */
  readonly section: ItemWaypointId | null;
  /** Settled entry index (`null` during Flights or when idle). */
  readonly settledIndex: number | null;
  /** Active Flight with eased progress `t` in `[0, 1]`, or `null` when settled/idle. */
  readonly flight: (InspectFlight & { readonly rawT: number; readonly t: number }) | null;
}

export function createIdleInspect(): EntryInspectState {
  return { section: null, index: null, flight: null };
}

/** Wraps an entry index by `delta` (+1 or -1) within `[0, count - 1]`. */
export function wrapEntryIndex(index: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + delta) % count) + count) % count;
}

/** Starts flying from a section's Intro overview into entry `index`. */
export function startEnterInspect(
  section: ItemWaypointId,
  index: number,
  nowMs: number,
  fromPose?: CameraPose,
): EntryInspectState {
  return {
    section,
    index,
    flight: {
      kind: "enter",
      section,
      fromIndex: null,
      toIndex: index,
      startedAtMs: nowMs,
      durationMs: INSPECT_DURATIONS_MS.enter,
      fromPose,
    },
  };
}

/** Starts flying from one entry to another inside the same section. */
export function startSwitchInspect(
  section: ItemWaypointId,
  fromIndex: number,
  toIndex: number,
  nowMs: number,
  fromPose?: CameraPose,
): EntryInspectState {
  return {
    section,
    index: toIndex,
    flight: {
      kind: "switch",
      section,
      fromIndex,
      toIndex,
      startedAtMs: nowMs,
      durationMs: INSPECT_DURATIONS_MS.switch,
      fromPose,
    },
  };
}

/** Starts flying back from an entry to its section's Intro overview. */
export function startExitInspect(
  section: ItemWaypointId,
  fromIndex: number,
  nowMs: number,
  fromPose?: CameraPose,
): EntryInspectState {
  return {
    section: null,
    index: null,
    flight: {
      kind: "exit",
      section,
      fromIndex,
      toIndex: null,
      startedAtMs: nowMs,
      durationMs: INSPECT_DURATIONS_MS.exit,
      fromPose,
    },
  };
}

/**
 * Starts a seamless departure blend when the visitor scrolls vertically (or
 * clicks another Waypoint) while inspecting an entry, so the camera lifts
 * straight off the star/object instead of snapping back to the Intro overview.
 */
export function startDepartInspect(
  section: ItemWaypointId,
  fromIndex: number,
  nowMs: number,
  fromPose: CameraPose,
  durationMs: number = INSPECT_DURATIONS_MS.depart,
): EntryInspectState {
  return {
    section: null,
    index: null,
    flight: {
      kind: "depart",
      section,
      fromIndex,
      toIndex: null,
      startedAtMs: nowMs,
      durationMs,
      fromPose,
    },
  };
}

/** Evaluates `state` at `nowMs`, auto-settling elapsed Flights without mutating `state`. */
export function sampleInspect(state: EntryInspectState, nowMs: number): InspectSample {
  const { flight } = state;
  if (!flight) {
    return {
      section: state.section,
      settledIndex: state.index,
      flight: null,
    };
  }

  const rawT =
    flight.durationMs > 0
      ? Math.min(Math.max((nowMs - flight.startedAtMs) / flight.durationMs, 0), 1)
      : 1;

  if (rawT >= 1) {
    if (flight.kind === "enter" || flight.kind === "switch") {
      return {
        section: flight.section,
        settledIndex: flight.toIndex,
        flight: null,
      };
    }
    return {
      section: null,
      settledIndex: null,
      flight: null,
    };
  }

  return {
    section: flight.section,
    settledIndex: null,
    flight: {
      ...flight,
      rawT,
      t: flightEasing(rawT),
    },
  };
}

/** Settles `state` if its active Flight has completed by `nowMs`. */
export function settleInspectIfElapsed(state: EntryInspectState, nowMs: number): EntryInspectState {
  const { flight } = state;
  if (!flight) return state;
  if (nowMs < flight.startedAtMs + flight.durationMs) return state;
  if (flight.kind === "enter" || flight.kind === "switch") {
    return { section: flight.section, index: flight.toIndex, flight: null };
  }
  return createIdleInspect();
}

/** Settles `ref.current` if its Flight has completed by `nowMs`, stores the result, and returns it. */
export function settleInspect(
  ref: { current: EntryInspectState },
  nowMs: number,
): EntryInspectState {
  ref.current = settleInspectIfElapsed(ref.current, nowMs);
  return ref.current;
}

/** True at an entry or during the Flight into it: the visitor inspects an entry. */
export function isInspecting(state: EntryInspectState): boolean {
  return state.section !== null && state.index !== null;
}

/** True during the Flight from an entry back to its Section's Intro. */
export function isExitingEntry(state: EntryInspectState): boolean {
  return state.flight?.kind === "exit";
}

/**
 * The entry the camera is at or flying to, or else the entry it is flying
 * away from. `null` when no entry is involved.
 */
export function currentEntry(state: EntryInspectState): EntryRef | null {
  const section = state.section ?? state.flight?.section ?? null;
  const index = state.index ?? state.flight?.toIndex ?? state.flight?.fromIndex ?? null;
  return section !== null && index !== null ? { section, index } : null;
}

/**
 * The Section whose Intro Hold the inspection keeps the camera at, or `null`.
 * A departure has already left for a vertical Flight, so it keeps none.
 */
export function sectionUnderInspection(state: EntryInspectState): ItemWaypointId | null {
  if (state.section !== null) return state.section;
  return state.flight && state.flight.kind !== "depart" ? state.flight.section : null;
}

/**
 * Live opacity and face-camera weight for an entry's Plate and 3D heading
 * (`waypoint`, `index`), driven by cross-axis entry inspection.
 */
export function entryPlateState(
  sample: InspectSample,
  waypoint: ItemWaypointId,
  index: number,
): PlateMotionState {
  if (sample.section !== waypoint) return { opacity: 0, faceWeight: 0 };

  if (!sample.flight) {
    return sample.settledIndex === index
      ? { opacity: 1, faceWeight: 1 }
      : { opacity: 0, faceWeight: 0 };
  }

  const { kind, fromIndex, toIndex, rawT } = sample.flight;
  if ((kind === "enter" || kind === "switch") && toIndex === index) {
    return {
      opacity: ramp(rawT, 0.68, 0.96),
      faceWeight: ramp(rawT, 0.72, 1),
    };
  }
  if ((kind === "switch" || kind === "exit" || kind === "depart") && fromIndex === index) {
    const fadeTo = kind === "depart" ? 0.25 : 0.3;
    return {
      opacity: 1 - ramp(rawT, 0.02, fadeTo),
      faceWeight: 1 - ramp(rawT, 0, fadeTo * 0.8),
    };
  }
  return { opacity: 0, faceWeight: 0 };
}

/**
 * Live opacity and face-camera weight for a Section Intro Plate and its 3D
 * heading (`projects` or `astrophotos`). Combines the vertical Journey
 * timeline with opt-in entry inspection: tilts away when entering an entry,
 * stays hidden while inspecting entries, and returns when exiting to overview.
 */
export function introPlateState(
  timelineSample: TimelineSample,
  inspectSample: InspectSample,
  waypoint: ItemWaypointId,
): PlateMotionState {
  // 1. Base vertical timeline state for this section's Intro Hold.
  let base: PlateMotionState = { opacity: 0, faceWeight: 0 };
  if (isHoldAt(timelineSample, waypoint)) {
    base = { opacity: 1, faceWeight: 1 };
  } else {
    const flight = flightAt(timelineSample);
    if (flight) {
      if (flight.span.to === waypoint) {
        base = {
          opacity: ramp(flight.t, 0.82, 0.96),
          faceWeight: ramp(flight.t, 0.84, 1),
        };
      } else if (flight.span.from === waypoint) {
        base = {
          opacity: 1 - ramp(flight.t, 0.02, 0.24),
          faceWeight: 1 - ramp(flight.t, 0, 0.2),
        };
      }
    }
  }

  if (base.opacity <= 0) return base;

  // 2. Modulate by cross-axis entry inspection inside this section.
  if (inspectSample.section !== waypoint) return base;

  if (!inspectSample.flight) {
    // Settled on an entry: intro stays hidden.
    return inspectSample.settledIndex !== null ? { opacity: 0, faceWeight: 0 } : base;
  }

  const { kind, rawT } = inspectSample.flight;
  if (kind === "enter") {
    return {
      opacity: base.opacity * (1 - ramp(rawT, 0.02, 0.26)),
      faceWeight: base.faceWeight * (1 - ramp(rawT, 0, 0.22)),
    };
  }
  if (kind === "exit") {
    return {
      opacity: base.opacity * ramp(rawT, 0.72, 0.96),
      faceWeight: base.faceWeight * ramp(rawT, 0.74, 1),
    };
  }
  // During "switch" or "depart", the Intro Plate stays hidden.
  return { opacity: 0, faceWeight: 0 };
}

/**
 * Smoothly blends two camera poses (position, look direction, and up vector)
 * at `t` in `[0, 1]` using quaternion slerp so even 180-degree turns stay
 * continuous without gimbal collapse or snaps.
 */
export function blendCameraPoses(from: CameraPose, to: CameraPose, t: number): CameraPose {
  const c = Math.min(Math.max(t, 0), 1);
  const position: Vec3 = [
    from.position[0] + (to.position[0] - from.position[0]) * c,
    from.position[1] + (to.position[1] - from.position[1]) * c,
    from.position[2] + (to.position[2] - from.position[2]) * c,
  ];

  const poseQuat = (pose: CameraPose) => {
    const fwd = normalize(sub(pose.target, pose.position));
    const up = orthogonalUp(fwd, pose.up);
    const m = new Matrix4().lookAt(
      new Vector3(...pose.position),
      new Vector3(...add(pose.position, fwd)),
      new Vector3(...up),
    );
    return new Quaternion().setFromRotationMatrix(m);
  };

  const q = poseQuat(from).slerp(poseQuat(to), c);
  const fwdVec = new Vector3(0, 0, -1).applyQuaternion(q);
  const upVec = new Vector3(0, 1, 0).applyQuaternion(q);
  const forward: Vec3 = [fwdVec.x, fwdVec.y, fwdVec.z];
  const up: Vec3 = [upVec.x, upVec.y, upVec.z];
  return {
    position,
    target: add(position, scale(forward, 100)),
    up: orthogonalUp(forward, up),
  };
}

/**
 * Live DistanceReadout override while inspecting (or flying into/between) an
 * entry. Returns `null` when idle on the main vertical Journey (letting the
 * vertical timeline readout take over).
 */
export function inspectReadout(
  sample: InspectSample,
  distances: FlightDistanceOptions,
): ReadoutText | null {
  if (!sample.section) return null;

  const projectStars = distances.projectStars ?? [];
  const astrophotoTargets = distances.astrophotoTargets ?? [];

  // Settled on an entry.
  if (!sample.flight) {
    if (sample.settledIndex === null) return null;
    if (sample.section === "projects") {
      const star = projectStars[sample.settledIndex];
      return star ? { value: lightYears(star.distance), detail: star.name } : null;
    }
    const target = astrophotoTargets[sample.settledIndex];
    if (!target) return null;
    return target.distance === undefined
      ? { value: target.objectName, detail: null }
      : { value: deepSkyLightYears(target.distance), detail: target.objectName };
  }

  const { kind, fromIndex, toIndex, t } = sample.flight;
  if (kind === "depart") return null;

  if (sample.section === "projects") {
    const toStar = toIndex !== null ? projectStars[toIndex] : undefined;
    const fromStar = fromIndex !== null ? projectStars[fromIndex] : undefined;
    if (kind === "switch" && fromStar && toStar) {
      const km = (fromStar.distance + (toStar.distance - fromStar.distance) * t) * KM_PER_LIGHT_YEAR;
      return { value: formatFlightDistance(km), detail: null };
    }
    if (kind === "enter" && toStar) {
      return { value: lightYears(toStar.distance), detail: toStar.name };
    }
    if (kind === "exit" && fromStar) {
      return { value: lightYears(fromStar.distance), detail: fromStar.name };
    }
    return null;
  }

  // Astrophotos Flights
  const toTarget = toIndex !== null ? astrophotoTargets[toIndex] : undefined;
  const fromTarget = fromIndex !== null ? astrophotoTargets[fromIndex] : undefined;
  if (kind === "switch" && fromTarget && toTarget) {
    if (fromTarget.distance !== undefined && toTarget.distance !== undefined) {
      const logFrom = Math.log10(fromTarget.distance * KM_PER_LIGHT_YEAR);
      const logTo = Math.log10(toTarget.distance * KM_PER_LIGHT_YEAR);
      return { value: formatFlightDistance(10 ** (logFrom + (logTo - logFrom) * t)), detail: null };
    }
    const named = t < 0.5 ? fromTarget : toTarget;
    return { value: named.objectName, detail: null };
  }
  const active = toTarget ?? fromTarget;
  if (!active) return null;
  return active.distance === undefined
    ? { value: active.objectName, detail: null }
    : { value: deepSkyLightYears(active.distance), detail: active.objectName };
}

/**
 * Mono Flight caption during cross-axis entry Flights (`enter` or `switch`),
 * naming the destination star or deep-sky object mid-flight. Hidden while
 * settled or exiting.
 */
export function inspectFlightCaption(
  sample: InspectSample,
  distances: FlightDistanceOptions,
): FlightCaption | null {
  const { flight } = sample;
  if (!flight || (flight.kind !== "enter" && flight.kind !== "switch")) return null;
  if (flight.toIndex === null) return null;

  const opacity = window4(flight.rawT, 0.22, 0.34, 0.58, 0.7);
  if (opacity <= 0.005) return null;

  if (flight.section === "projects") {
    const star = distances.projectStars?.[flight.toIndex];
    if (!star) return null;
    return { title: star.name, detail: lightYears(star.distance), opacity };
  }
  const target = distances.astrophotoTargets?.[flight.toIndex];
  if (!target) return null;
  return {
    title: target.objectName,
    detail: target.distance === undefined ? "" : deepSkyLightYears(target.distance),
    opacity,
  };
}

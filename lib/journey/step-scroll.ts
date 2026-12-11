import type { SceneMode } from "@/lib/scene-mode";
import {
  holdScrollPx,
  type ItemWaypointId,
  type JourneyTimeline,
} from "./timeline";
import type { WaypointId } from "./waypoints";

/** The id of one Project or Astrophoto entry: its Waypoint and its index in `order`, such as `projects-2`. */
export type ItemHoldId = `${ItemWaypointId}-${number}`;

/**
 * Ordered vertical stops owned by controlled step-scroll: Home, About, Skill
 * Constellation, Projects Intro, Astrophotos Intro (when there are
 * Astrophotos), and Contact.
 */
export type ControlledStopId = "home" | "about" | "skills" | "projects" | "astrophotos" | "contact";

/** Any stop, Waypoint, or opt-in entry along the Journey. */
export type JourneyStopId = ControlledStopId | ItemHoldId;

/** The id of the Project or Astrophoto with `index` in `order`. */
export function itemHoldId(waypoint: ItemWaypointId, index: number): ItemHoldId {
  return `${waypoint}-${index}`;
}

const ITEM_HOLD_ID = /^(projects|astrophotos)-(\d+)$/;

/** The Project or Astrophoto whose id `id` names, or `null` for any other id. */
export function parseItemHoldId(id: JourneyStopId): { waypoint: ItemWaypointId; index: number } | null {
  const match = ITEM_HOLD_ID.exec(id);
  return match ? { waypoint: match[1] as ItemWaypointId, index: Number(match[2]) } : null;
}

/** The index of the item of `waypoint` whose id `id` names, or `null` for any other id. */
export function itemIndexIn(id: JourneyStopId, waypoint: ItemWaypointId): number | null {
  const item = parseItemHoldId(id);
  return item?.waypoint === waypoint ? item.index : null;
}

/**
 * Where a vertical scroll Flight to a Journey stop lands: entry ids (`projects-2`,
 * `astrophotos-1`) map to their owning section's Intro stop.
 */
export function flightTargetOf(id: JourneyStopId): ControlledStopId {
  const item = parseItemHoldId(id);
  return item ? item.waypoint : (id as ControlledStopId);
}

export interface ControlledStop {
  readonly id: ControlledStopId;
  /** Target scroll position in CSS pixels. */
  readonly targetPx: number;
}

export interface ControlledStopsInput {
  timeline: JourneyTimeline;
  viewportHeight: number;
  maxScrollPx: number;
}

/**
 * Builds the ordered vertical controlled stops of the Journey: Hero, About,
 * Skill Constellation, Projects Intro, Astrophotos Intro (when there are
 * Astrophotos), and Contact. Contact is the last stop: below it, the rest of
 * the Contact Hold scrolls natively.
 */
export function buildControlledStops({
  timeline,
  viewportHeight,
  maxScrollPx,
}: ControlledStopsInput): readonly ControlledStop[] {
  const vh = Math.max(viewportHeight, 1);
  const clampPx = (px: number) => Math.min(Math.max(Math.round(px), 0), Math.max(maxScrollPx, 0));
  const aboutHold = timeline.holdOf("about");
  const skillsHold = timeline.holdById("hold-skills");
  const projectsHold = timeline.holdOf("projects");
  const astrophotosHold = timeline.holdOf("astrophotos");
  const contactHold = timeline.holdOf("contact");

  const stops: ControlledStop[] = [
    { id: "home", targetPx: 0 },
    { id: "about", targetPx: clampPx((aboutHold?.start ?? 2.5) * vh) },
    { id: "skills", targetPx: clampPx((skillsHold?.start ?? 6.0) * vh) },
  ];

  if (projectsHold) {
    stops.push({ id: "projects", targetPx: clampPx(holdScrollPx(projectsHold, vh)) });
  }
  if (astrophotosHold) {
    stops.push({ id: "astrophotos", targetPx: clampPx(holdScrollPx(astrophotosHold, vh)) });
  }
  if (contactHold) {
    stops.push({ id: "contact", targetPx: clampPx(holdScrollPx(contactHold, vh)) });
  }

  return stops;
}

const ADJACENT_DURATIONS: Record<string, number> = {
  "home->about": 1.6,
  "about->home": 1.6,
  "about->skills": 2.0,
  "skills->about": 2.0,
  "skills->projects": 1.8,
  "projects->skills": 1.8,
  "projects->astrophotos": 1.8,
  "astrophotos->projects": 1.8,
  "projects->contact": 2.0,
  "contact->projects": 2.0,
  "astrophotos->contact": 2.0,
  "contact->astrophotos": 2.0,
};

const REGION_ORDER: readonly WaypointId[] = ["home", "about", "projects", "astrophotos", "contact"];

/** Where a stop sits along the Journey, counting Skill Constellation in About's region. */
function regionRank(id: JourneyStopId): number {
  if (id === "skills") return 1.5;
  return REGION_ORDER.indexOf(parseItemHoldId(id)?.waypoint ?? (id as WaypointId));
}

/**
 * Flight duration in seconds between two vertical Journey stops.
 * Adjacent stops use tuned Flight durations; direct multi-stop jumps are
 * capped in `[1.6s, 2.6s]`.
 */
export function flightDurationSec(from: JourneyStopId, to: JourneyStopId): number {
  const a = flightTargetOf(from);
  const b = flightTargetOf(to);
  if (a === b) return 0;
  const pair = ADJACENT_DURATIONS[`${a}->${b}`];
  if (pair !== undefined) return pair;

  const span = Math.abs(regionRank(b) - regionRank(a));
  if (span <= 1) return 1.6;
  if (span <= 2) return 2.0;
  return 2.4;
}

/** Settle cooldown after a Flight arrives, preventing same-direction trackpad inertia from skipping stops. */
export const SETTLE_COOLDOWN_MS = 350;

/** Pixel tolerance around the last controlled stop (Contact, where native scrolling takes over) for intercepting upward scroll. */
export const HANDOFF_TOLERANCE_PX = 6;

export type ScrollDirection = 1 | -1;

export interface ActiveFlight {
  readonly fromId: JourneyStopId;
  readonly toId: ControlledStopId;
  readonly direction: ScrollDirection;
  readonly startedAtMs: number;
  readonly durationMs: number;
  readonly direct: boolean;
}

export interface StepScrollState {
  readonly stopIndex: number;
  readonly flight: ActiveFlight | null;
  readonly lastArrivalAtMs: number | null;
  readonly lastDirection: ScrollDirection | null;
}

export function createStepScrollState(initialStopIndex = 0): StepScrollState {
  return {
    stopIndex: initialStopIndex,
    flight: null,
    lastArrivalAtMs: null,
    lastDirection: null,
  };
}

/**
 * Relative time weight given to Hold spans (vs. `1.0` for Flight spans) during
 * timed vertical Flights. Each Hold is 1 full screen tall for comfortable
 * native scrollbar dragging, but the camera barely drifts inside it; weighting
 * Holds low keeps them C0-smooth while removing the ~0.6–1.2s wind-up delay
 * before a Flight lifts off (and the matching tail when flying upward).
 */
export const HOLD_FLIGHT_WEIGHT = 0.08;

/**
 * Smooth cruise-biased ease-in-out curve for timed Journey Flights.
 * Ramps up briskly over the first 8% for responsive takeoff, cruises at a
 * steady ~1.16x pace across the middle 72% (avoiding mid-flight speed bursts
 * past Earth and the Moon), and eases down smoothly over the final 20%.
 */
export function flightEasing(t: number): number {
  const clamped = Math.min(Math.max(t, 0), 1);
  const inRamp = 0.08;
  const outRamp = 0.2;
  const cruise = 1 / (1 - 0.5 * (inRamp + outRamp));
  if (clamped < inRamp) {
    return (0.5 * cruise * clamped * clamped) / inRamp;
  }
  if (clamped <= 1 - outRamp) {
    return 0.5 * cruise * inRamp + cruise * (clamped - inRamp);
  }
  const rem = 1 - clamped;
  return 1 - (0.5 * cruise * rem * rem) / outRamp;
}

interface EasingSegment {
  readonly uStart: number;
  readonly uEnd: number;
  readonly pStart: number;
  readonly pEnd: number;
}

/**
 * Builds a Lenis easing function for a timed vertical Flight from `fromScreens`
 * to `toScreens` along `timeline`. Applies `flightEasing` in weighted-timeline
 * space where Holds have weight `holdWeight` and Flights (plus free-scroll
 * travel outside the timeline) have weight `1`, eliminating dead wind-up time
 * spent crossing a starting Hold while keeping camera motion continuous.
 */
export function timelineFlightEasing(
  timeline: JourneyTimeline,
  fromScreens: number,
  toScreens: number,
  holdWeight = HOLD_FLIGHT_WEIGHT,
): (t: number) => number {
  const delta = toScreens - fromScreens;
  const totalDist = Math.abs(delta);
  if (totalDist < 1e-6) return flightEasing;

  const weight = Math.max(holdWeight, 1e-3);
  const forward = delta > 0;
  const rawSegments: { length: number; weighted: number }[] = [];

  const pushInterval = (start: number, end: number, spanWeight: number) => {
    const length = Math.abs(end - start);
    if (length <= 1e-9) return;
    rawSegments.push({ length, weighted: length * spanWeight });
  };

  if (forward) {
    if (fromScreens < 0) {
      pushInterval(fromScreens, Math.min(toScreens, 0), 1);
    }
    for (const span of timeline.spans) {
      if (span.end <= fromScreens) continue;
      if (span.start >= toScreens) break;
      pushInterval(
        Math.max(span.start, fromScreens),
        Math.min(span.end, toScreens),
        span.kind === "hold" ? weight : 1,
      );
    }
    if (toScreens > timeline.totalScreens) {
      pushInterval(Math.max(fromScreens, timeline.totalScreens), toScreens, 1);
    }
  } else {
    if (fromScreens > timeline.totalScreens) {
      pushInterval(fromScreens, Math.max(toScreens, timeline.totalScreens), 1);
    }
    for (let i = timeline.spans.length - 1; i >= 0; i--) {
      const span = timeline.spans[i];
      if (span.start >= fromScreens) continue;
      if (span.end <= toScreens) break;
      pushInterval(
        Math.min(span.end, fromScreens),
        Math.max(span.start, toScreens),
        span.kind === "hold" ? weight : 1,
      );
    }
    if (toScreens < 0) {
      pushInterval(Math.min(fromScreens, 0), toScreens, 1);
    }
  }

  if (rawSegments.length <= 1) return flightEasing;

  const totalWeighted = rawSegments.reduce((sum, seg) => sum + seg.weighted, 0);
  if (totalWeighted <= 1e-9) return flightEasing;

  const segments: EasingSegment[] = [];
  let accW = 0;
  let accL = 0;
  for (let i = 0; i < rawSegments.length; i++) {
    const seg = rawSegments[i];
    const isLast = i === rawSegments.length - 1;
    const nextW = accW + seg.weighted;
    const nextL = accL + seg.length;
    segments.push({
      uStart: accW / totalWeighted,
      uEnd: isLast ? 1 : nextW / totalWeighted,
      pStart: accL / totalDist,
      pEnd: isLast ? 1 : nextL / totalDist,
    });
    accW = nextW;
    accL = nextL;
  }

  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    const u = flightEasing(t);
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (u <= seg.uEnd || i === segments.length - 1) {
        const spanU = seg.uEnd - seg.uStart;
        const local = spanU > 1e-12 ? (u - seg.uStart) / spanU : 1;
        return seg.pStart + (seg.pEnd - seg.pStart) * local;
      }
    }
    return 1;
  };
}

export interface StepGestureInput {
  readonly direction: ScrollDirection;
  readonly scrollY: number;
  readonly nowMs: number;
}

export type StepTransition =
  | { readonly action: "pass-through"; readonly state: StepScrollState }
  | { readonly action: "ignore"; readonly state: StepScrollState }
  | {
      readonly action: "fly";
      readonly state: StepScrollState;
      readonly toId: ControlledStopId;
      readonly targetPx: number;
      readonly durationSec: number;
    };

function indexOfStop(stops: readonly ControlledStop[], id: JourneyStopId): number {
  const target = flightTargetOf(id);
  return stops.findIndex((stop) => stop.id === target);
}

/** Marks the currently active Flight as arrived and records the settle timestamp. */
export function completeFlight(
  state: StepScrollState,
  stops: readonly ControlledStop[],
  nowMs: number,
): StepScrollState {
  if (!state.flight) return state;
  const arrivedIndex = indexOfStop(stops, state.flight.toId);
  return {
    stopIndex: arrivedIndex >= 0 ? arrivedIndex : state.stopIndex,
    flight: null,
    lastArrivalAtMs: nowMs,
    lastDirection: state.flight.direction,
  };
}

/** Auto-settles a Flight whose scheduled duration has already elapsed by `nowMs`. */
function settleIfElapsed(
  state: StepScrollState,
  stops: readonly ControlledStop[],
  nowMs: number,
): StepScrollState {
  if (!state.flight) return state;
  const endMs = state.flight.startedAtMs + state.flight.durationMs;
  if (nowMs >= endMs) {
    return completeFlight(state, stops, endMs);
  }
  return state;
}

/**
 * Evaluates a discrete wheel, touch-swipe, or keyboard scroll gesture against
 * the controlled stops and returns whether to launch a Flight, ignore inertia,
 * or pass through to native free scrolling.
 */
export function handleStepGesture(
  rawState: StepScrollState,
  stops: readonly ControlledStop[],
  { direction, scrollY, nowMs }: StepGestureInput,
): StepTransition {
  if (stops.length === 0) {
    return { action: "pass-through", state: rawState };
  }

  const state = settleIfElapsed(rawState, stops, nowMs);
  const lastIdx = stops.length - 1;
  const boundaryStop = stops[lastIdx];

  // Past the last controlled stop (inside the Contact Hold): normal scrolling owns the page.
  if (!state.flight && scrollY > boundaryStop.targetPx + HANDOFF_TOLERANCE_PX) {
    return { action: "pass-through", state };
  }

  // Active flight: ignore same-direction inertia, or reverse cleanly back to origin on opposite direction.
  if (state.flight) {
    if (direction === state.flight.direction) {
      return { action: "ignore", state };
    }
    const originIdx = indexOfStop(stops, state.flight.fromId);
    const originStop = stops[originIdx >= 0 ? originIdx : lastIdx];
    const destIdx = indexOfStop(stops, state.flight.toId);
    const destStop = stops[destIdx >= 0 ? destIdx : 0];
    const baseDurationSec = flightDurationSec(destStop.id, originStop.id);
    const spanPx = Math.abs(destStop.targetPx - originStop.targetPx);
    const remainingRatio =
      spanPx > 1
        ? Math.abs(scrollY - originStop.targetPx) / spanPx
        : Math.max(nowMs - state.flight.startedAtMs, 0) / Math.max(state.flight.durationMs, 1);
    const clampedRatio = Math.min(Math.max(remainingRatio, 0.3), 1);
    const durationSec = Math.max(baseDurationSec * clampedRatio, 0.45);
    const nextState: StepScrollState = {
      stopIndex: destIdx >= 0 ? destIdx : state.stopIndex,
      flight: {
        fromId: destStop.id,
        toId: originStop.id,
        direction,
        startedAtMs: nowMs,
        durationMs: Math.round(durationSec * 1000),
        direct: false,
      },
      lastArrivalAtMs: state.lastArrivalAtMs,
      lastDirection: state.lastDirection,
    };
    return {
      action: "fly",
      state: nextState,
      toId: originStop.id,
      targetPx: originStop.targetPx,
      durationSec,
    };
  }

  // Post-arrival settle cooldown: ignore same-direction inertia so trackpad momentum never skips stops.
  if (
    !state.flight &&
    state.lastArrivalAtMs !== null &&
    state.lastDirection === direction &&
    nowMs - state.lastArrivalAtMs < SETTLE_COOLDOWN_MS
  ) {
    return { action: "ignore", state };
  }

  const currentIndex = Math.min(Math.max(state.stopIndex, 0), lastIdx);
  const nextIndex = currentIndex + direction;
  if (nextIndex < 0 || nextIndex > lastIdx) {
    return { action: "pass-through", state };
  }

  const fromStop = stops[currentIndex];
  const toStop = stops[nextIndex];
  const durationSec = flightDurationSec(fromStop.id, toStop.id);
  const nextState: StepScrollState = {
    stopIndex: currentIndex,
    flight: {
      fromId: fromStop.id,
      toId: toStop.id,
      direction,
      startedAtMs: nowMs,
      durationMs: Math.round(durationSec * 1000),
      direct: false,
    },
    lastArrivalAtMs: state.lastArrivalAtMs,
    lastDirection: state.lastDirection,
  };

  return {
    action: "fly",
    state: nextState,
    toId: toStop.id,
    targetPx: toStop.targetPx,
    durationSec,
  };
}

function nearestStopIndex(stops: readonly ControlledStop[], scrollY: number): number {
  const lastIdx = stops.length - 1;
  if (lastIdx <= 0) return 0;
  if (scrollY >= stops[lastIdx].targetPx - HANDOFF_TOLERANCE_PX) {
    return lastIdx;
  }
  let bestIndex = 0;
  let bestDist = Math.abs(scrollY - stops[0].targetPx);
  for (let i = 1; i < stops.length; i++) {
    const dist = Math.abs(scrollY - stops[i].targetPx);
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = i;
    }
  }
  return bestIndex;
}

export interface DirectFlightRequest {
  readonly targetId: ControlledStopId;
  readonly scrollY: number;
  readonly nowMs: number;
}

export interface DirectFlightPlan {
  readonly state: StepScrollState;
  readonly toId: ControlledStopId;
  readonly targetPx: number;
  readonly durationSec: number;
}

/**
 * Starts an immediate direct Flight from Nav, Side Rail, or "Explore Projects",
 * interrupting any active Flight or settle cooldown. Returns `null` if already
 * settled at the target stop.
 */
export function requestDirectFlight(
  rawState: StepScrollState,
  stops: readonly ControlledStop[],
  { targetId, scrollY, nowMs }: DirectFlightRequest,
): DirectFlightPlan | null {
  const targetIdx = indexOfStop(stops, targetId);
  if (targetIdx < 0) return null;

  const targetStop = stops[targetIdx];
  const state = settleIfElapsed(rawState, stops, nowMs);
  if (!state.flight && Math.abs(scrollY - targetStop.targetPx) <= 2) {
    return null;
  }

  const fromIdx = nearestStopIndex(stops, scrollY);
  const fromId: JourneyStopId = stops[fromIdx].id;
  const direction: ScrollDirection = targetStop.targetPx >= scrollY ? 1 : -1;
  const durationSec =
    fromId === targetStop.id ? 1.2 : flightDurationSec(fromId, targetStop.id);

  const nextState: StepScrollState = {
    stopIndex: fromIdx,
    flight: {
      fromId,
      toId: targetStop.id,
      direction,
      startedAtMs: nowMs,
      durationMs: Math.round(durationSec * 1000),
      direct: true,
    },
    lastArrivalAtMs: null,
    lastDirection: null,
  };

  return {
    state: nextState,
    toId: targetStop.id,
    targetPx: targetStop.targetPx,
    durationSec,
  };
}

/**
 * Keeps `stopIndex` synced when the visitor scrolls externally (for example by
 * dragging the native scrollbar), without ever disturbing an active Flight.
 */
export function syncStopFromScroll(
  rawState: StepScrollState,
  stops: readonly ControlledStop[],
  scrollY: number,
  nowMs: number,
): StepScrollState {
  if (stops.length === 0) return rawState;
  const state = settleIfElapsed(rawState, stops, nowMs);
  if (state.flight) return state;

  const nearest = nearestStopIndex(stops, scrollY);
  if (nearest === state.stopIndex) return state;
  return { ...state, stopIndex: nearest };
}

export interface ScrollableMetrics {
  readonly scrollTop: number;
  readonly scrollHeight: number;
  readonly clientHeight: number;
}

/**
 * True when an element has vertical overflow and can still scroll in
 * `direction` (`+1` down, `-1` up), so nested scrollable panes (such as the
 * mobile About or Intro caption) consume gestures before the Journey steps.
 */
export function canScrollInDirection(
  { scrollTop, scrollHeight, clientHeight }: ScrollableMetrics,
  direction: ScrollDirection,
): boolean {
  if (scrollHeight <= clientHeight + 1) return false;
  if (direction > 0) {
    return scrollTop + clientHeight < scrollHeight - 1;
  }
  return scrollTop > 1;
}

export interface BypassGuardInput {
  readonly sceneMode: SceneMode;
  readonly hasOpenDialog: boolean;
  readonly kind: "wheel" | "touch" | "keyboard";
  readonly key?: string;
  readonly hasModifierKey?: boolean;
  readonly targetTagName?: string | null;
  readonly targetRole?: string | null;
  readonly targetIsContentEditable?: boolean;
  readonly inOpenMenu?: boolean;
  readonly hasScrollableAncestor?: boolean;
}

const FORM_CONTROL_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const SPACE_ACTIVATE_TAGS = new Set(["BUTTON", "A", "SUMMARY"]);

/**
 * Pure pass-through guard: returns `true` when step-scroll must stand aside
 * and let the browser handle the gesture natively.
 */
export function shouldBypassStepScroll(input: BypassGuardInput): boolean {
  if (input.sceneMode !== "live") return true;
  if (input.hasOpenDialog) return true;
  if (input.inOpenMenu) return true;
  if (input.hasScrollableAncestor) return true;

  if (input.kind === "keyboard") {
    if (input.hasModifierKey) return true;
    const tag = input.targetTagName?.toUpperCase() ?? "";
    if (input.targetIsContentEditable || FORM_CONTROL_TAGS.has(tag)) {
      return true;
    }
    const isSpace = input.key === " " || input.key === "Spacebar";
    if (isSpace && (SPACE_ACTIVATE_TAGS.has(tag) || input.targetRole === "button")) {
      return true;
    }
  }

  return false;
}

/**
 * Resolves the active vertical stop id (`home`, `about`, `skills`, `projects`,
 * `astrophotos`, `contact`) from the current scroll position and active Waypoint.
 */
export function resolveActiveStop(
  timeline: JourneyTimeline,
  scrollScreens: number,
  currentWaypointId: WaypointId,
): ControlledStopId {
  if (currentWaypointId !== "about") {
    return currentWaypointId;
  }
  const moonFlight = timeline.flightById("flight-about-to-skills");
  if (moonFlight) {
    const skillsThreshold = moonFlight.start + moonFlight.length * 0.5;
    return scrollScreens >= skillsThreshold ? "skills" : "about";
  }
  const skillsHold = timeline.holdById("hold-skills");
  if (!skillsHold) return "about";
  return scrollScreens >= skillsHold.start ? "skills" : "about";
}

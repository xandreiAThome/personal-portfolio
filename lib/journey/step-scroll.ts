import type { SceneMode } from "@/lib/scene-mode";
import {
  astrophotoIndexAt,
  holdScrollPx,
  projectIndexAt,
  sampleTimeline,
  type JourneyTimeline,
} from "./timeline";
import type { WaypointId } from "./waypoints";

/** The stop at the Hold of the Project with index `i` in `order`. */
export type ProjectStopId = `projects-${number}`;

/** The stop at the Hold of the Astrophoto with index `i` in `order`. */
export type AstrophotoStopId = `astrophotos-${number}`;

/**
 * Ordered stops owned by controlled step-scroll in the anchored stretch.
 * `contact` is a stop only when there are no Astrophotos: then the Flight
 * from the nearby stars straight to the Milky Way ends there.
 */
export type ControlledStopId = "home" | "about" | "skills" | ProjectStopId | AstrophotoStopId | "contact";

/** Any stop or Waypoint along the Journey, including the free-scroll Contact Section. */
export type JourneyStopId = ControlledStopId | WaypointId;

/** The stop at the Hold of the Project with `index` in `order`. */
export function projectStopId(index: number): ProjectStopId {
  return `projects-${index}`;
}

/** The Project index of a Project stop, or `null` for any other stop. */
export function projectStopIndex(id: JourneyStopId): number | null {
  const match = /^projects-(\d+)$/.exec(id);
  return match ? Number(match[1]) : null;
}

/** The stop at the Hold of the Astrophoto with `index` in `order`. */
export function astrophotoStopId(index: number): AstrophotoStopId {
  return `astrophotos-${index}`;
}

/** The Astrophoto index of an Astrophoto stop, or `null` for any other stop. */
export function astrophotoStopIndex(id: JourneyStopId): number | null {
  const match = /^astrophotos-(\d+)$/.exec(id);
  return match ? Number(match[1]) : null;
}

/**
 * The controlled stop that a Journey stop flies to: the Projects and
 * Astrophotos Waypoints mean their first item. Whether the stop exists
 * depends on the stops built for the timeline (`contact` exists only when
 * there are no Astrophotos).
 */
export function controlledStopFor(id: JourneyStopId): ControlledStopId {
  if (id === "projects") return projectStopId(0);
  if (id === "astrophotos") return astrophotoStopId(0);
  return id;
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
 * Builds the ordered controlled stops of the anchored stretch: Hero, About,
 * Skill Constellation, one stop at each Project Hold, then one at each
 * Astrophoto Hold. Without Astrophotos, the last stop is where Contact
 * begins. The last stop is the handoff boundary to free scrolling below.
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
  const aboutStartScreens = aboutHold?.start ?? 2.5;
  const skillsStartScreens = skillsHold?.start ?? 6.0;
  const itemStops = timeline.spans.flatMap((span): ControlledStop[] => {
    if (span.kind !== "hold") return [];
    const targetPx = clampPx(holdScrollPx(span, vh));
    if (span.waypoint === "projects") return [{ id: projectStopId(span.itemIndex ?? 0), targetPx }];
    if (span.waypoint === "astrophotos") return [{ id: astrophotoStopId(span.itemIndex ?? 0), targetPx }];
    return [];
  });
  const hasAstrophotos = itemStops.some((stop) => astrophotoStopIndex(stop.id) !== null);
  const contactHold = timeline.holdOf("contact");
  const contactStop: ControlledStop[] =
    !hasAstrophotos && contactHold
      ? [{ id: "contact", targetPx: clampPx(holdScrollPx(contactHold, vh)) }]
      : [];

  return [
    { id: "home", targetPx: 0 },
    { id: "about", targetPx: clampPx(aboutStartScreens * vh) },
    { id: "skills", targetPx: clampPx(skillsStartScreens * vh) },
    ...itemStops,
    ...contactStop,
  ];
}

const ADJACENT_DURATIONS: Record<string, number> = {
  "home->about": 2.6,
  "about->home": 2.6,
  "about->skills": 3.6,
  "skills->about": 3.6,
  "skills->projects-0": 1.4,
  "projects-0->skills": 1.4,
};

/** The short Flight between two neighbouring Project stars, or a turn between two Astrophoto objects, in seconds. */
const NEIGHBOUR_ITEM_SEC = 1.2;
/** The long Flight between the last Project star and the first deep-sky object, in seconds. */
const STARS_TO_DEEP_SKY_SEC = 1.8;
/** The long Flight from the last Project star straight to the Milky Way, in seconds. */
const STARS_TO_GALAXY_SEC = 2.0;

const REGION_ORDER: readonly WaypointId[] = ["home", "about", "projects", "astrophotos", "contact"];

/** Where a stop sits along the Journey, counting Skill Constellation and each item stop in its Waypoint's region. */
function regionRank(id: JourneyStopId): number {
  if (id === "skills") return 1.5;
  if (projectStopIndex(id) !== null) return REGION_ORDER.indexOf("projects");
  if (astrophotoStopIndex(id) !== null) return REGION_ORDER.indexOf("astrophotos");
  return REGION_ORDER.indexOf(id as WaypointId);
}

/**
 * Flight duration in seconds between two Journey stops.
 * Adjacent stops use tuned Flight durations (a short Flight between two
 * neighbouring Project stars is 1.2 s); direct multi-stop jumps are capped in
 * `[1.6s, 2.6s]`.
 */
export function flightDurationSec(from: JourneyStopId, to: JourneyStopId): number {
  const a = controlledStopFor(from);
  const b = controlledStopFor(to);
  if (a === b) return 0;
  const pair = ADJACENT_DURATIONS[`${a}->${b}`];
  if (pair !== undefined) return pair;

  const fromProject = projectStopIndex(a);
  const toProject = projectStopIndex(b);
  if (fromProject !== null && toProject !== null) {
    return Math.abs(toProject - fromProject) === 1 ? NEIGHBOUR_ITEM_SEC : 1.6;
  }
  const fromAstrophoto = astrophotoStopIndex(a);
  const toAstrophoto = astrophotoStopIndex(b);
  if (fromAstrophoto !== null && toAstrophoto !== null) {
    return Math.abs(toAstrophoto - fromAstrophoto) === 1 ? NEIGHBOUR_ITEM_SEC : 1.6;
  }
  if ((fromProject !== null && toAstrophoto === 0) || (fromAstrophoto === 0 && toProject !== null)) {
    return STARS_TO_DEEP_SKY_SEC;
  }
  if ((fromProject !== null && b === "contact") || (a === "contact" && toProject !== null)) {
    return STARS_TO_GALAXY_SEC;
  }

  const span = Math.abs(regionRank(b) - regionRank(a));
  if (span <= 1) return 1.6;
  if (span <= 2) return 2.0;
  return 2.4;
}

/** Settle cooldown after a Flight arrives, preventing same-direction trackpad inertia from skipping stops. */
export const SETTLE_COOLDOWN_MS = 350;

/** Pixel tolerance around the last controlled stop (the free-scroll handoff) for intercepting upward scroll. */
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
 * Smooth cruise-biased ease-in-out curve for timed Journey Flights.
 * Gently ramps up over the first 20%, cruises at a steady 1.25x pace across the
 * middle 60% (avoiding mid-flight speed bursts past Earth and the Moon), and
 * eases down smoothly over the final 20%.
 */
export function flightEasing(t: number): number {
  const clamped = Math.min(Math.max(t, 0), 1);
  const ramp = 0.2;
  const cruise = 1 / (1 - ramp);
  if (clamped < ramp) {
    return (0.5 * cruise * clamped * clamped) / ramp;
  }
  if (clamped <= 1 - ramp) {
    return 0.5 * cruise * ramp + cruise * (clamped - ramp);
  }
  const rem = 1 - clamped;
  return 1 - (0.5 * cruise * rem * rem) / ramp;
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
  return stops.findIndex((stop) => stop.id === id);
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

  // Free-scroll zone past the last controlled stop: normal scrolling owns the page.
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
 * mobile About caption) consume gestures before the Journey steps.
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
 * Resolves the active stop id (`home`, `about`, `skills`, `projects-<i>`,
 * `astrophotos-<i>`, `contact`) from the current scroll position and active Waypoint.
 */
export function resolveActiveStop(
  timeline: JourneyTimeline,
  scrollScreens: number,
  currentWaypointId: WaypointId,
): JourneyStopId {
  if (currentWaypointId === "projects") {
    const index = projectIndexAt(sampleTimeline(timeline, scrollScreens));
    if (index !== null) return projectStopId(index);
    const first = timeline.holdOf("projects", 0);
    const projectHolds = timeline.spans.filter((s) => s.kind === "hold" && s.waypoint === "projects");
    return projectStopId(first && scrollScreens <= first.start ? 0 : Math.max(projectHolds.length - 1, 0));
  }
  if (currentWaypointId === "astrophotos") {
    const index = astrophotoIndexAt(sampleTimeline(timeline, scrollScreens));
    if (index !== null) return astrophotoStopId(index);
    const first = timeline.holdOf("astrophotos", 0);
    const holds = timeline.spans.filter((s) => s.kind === "hold" && s.waypoint === "astrophotos");
    return astrophotoStopId(first && scrollScreens <= first.start ? 0 : Math.max(holds.length - 1, 0));
  }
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

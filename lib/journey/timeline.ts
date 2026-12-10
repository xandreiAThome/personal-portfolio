import type { WaypointId } from "./waypoints";

/** Scroll lengths, in screen heights, from the Journey spec. */
export const TIMELINE_LENGTHS = {
  /** A Hold at a Waypoint or item: about 1 screen. */
  hold: 1,
  /** The initial climb from Manila ground into Earth orbit. */
  orbitFlight: 1.5,
  /** Each long Flight between major regions (Earth orbit -> Solar System, Sun -> stars, etc.). */
  longFlight: 2.5,
  /** A short Flight between two Projects or two Astrophotos: about 0.5 screens. */
  shortFlight: 0.5,
} as const;

export interface HoldSpan {
  kind: "hold";
  id: string;
  waypoint: WaypointId;
  /** Index of the Project or Astrophoto when the Waypoint has one Hold per item. */
  itemIndex?: number;
  start: number;
  end: number;
  length: number;
}

export interface FlightSpan {
  kind: "flight";
  id: string;
  from: WaypointId;
  to: WaypointId;
  fromItemIndex?: number;
  toItemIndex?: number;
  start: number;
  end: number;
  length: number;
}

export type TimelineSpan = HoldSpan | FlightSpan;

export interface JourneyTimeline {
  spans: readonly TimelineSpan[];
  /** Total scroll travel in screen heights. Page height is `totalScreens + 1` screens. */
  totalScreens: number;
  /** Finds the primary Hold span for a Waypoint (and optional item index). */
  holdOf: (waypoint: WaypointId, itemIndex?: number) => HoldSpan | undefined;
  /** Finds a Hold span by its explicit id (such as `"hold-skills"`). */
  holdById: (id: string) => HoldSpan | undefined;
  /** Finds a Flight span leaving a Waypoint to another Waypoint. */
  flightBetween: (from: WaypointId, to: WaypointId) => FlightSpan | undefined;
  /** Finds a Flight span by its explicit id (such as `"flight-about-to-skills"`). */
  flightById: (id: string) => FlightSpan | undefined;
}

export interface TimelineCounts {
  projectCount: number;
  astrophotoCount: number;
}

/**
 * Builds the full scroll timeline of alternating Holds and Flights, in screen
 * heights, for the current number of Projects and Astrophotos.
 */
export function buildTimeline({ projectCount, astrophotoCount }: TimelineCounts): JourneyTimeline {
  const spans: TimelineSpan[] = [];
  let cursor = 0;

  const pushHold = (waypoint: WaypointId, itemIndex?: number, explicitId?: string) => {
    const start = cursor;
    const length = TIMELINE_LENGTHS.hold;
    cursor += length;
    spans.push({
      kind: "hold",
      id: explicitId ?? (itemIndex === undefined ? `hold-${waypoint}` : `hold-${waypoint}-${itemIndex}`),
      waypoint,
      ...(itemIndex === undefined ? {} : { itemIndex }),
      start,
      end: cursor,
      length,
    });
  };

  const pushFlight = (
    from: WaypointId,
    to: WaypointId,
    length: number,
    fromItemIndex?: number,
    toItemIndex?: number,
    explicitId?: string,
  ) => {
    const start = cursor;
    cursor += length;
    const suffix =
      fromItemIndex !== undefined && toItemIndex !== undefined
        ? `${from}-${fromItemIndex}-to-${to}-${toItemIndex}`
        : `${from}-to-${to}`;
    spans.push({
      kind: "flight",
      id: explicitId ?? `flight-${suffix}`,
      from,
      to,
      ...(fromItemIndex === undefined ? {} : { fromItemIndex }),
      ...(toItemIndex === undefined ? {} : { toItemIndex }),
      start,
      end: cursor,
      length,
    });
  };

  // 1. Hero Hold (Manila) -> Earth-orbit climb -> About Hold (Earth orbit)
  //    -> Moon flyby to Solar System -> Skill Constellation Hold (Solar System)
  pushHold("home");
  pushFlight("home", "about", TIMELINE_LENGTHS.orbitFlight);
  pushHold("about");
  pushFlight("about", "about", TIMELINE_LENGTHS.longFlight, undefined, undefined, "flight-about-to-skills");
  pushHold("about", undefined, "hold-skills");

  // 2. Flight to nearby stars -> Project Holds & short Flights
  const projects = Math.max(projectCount, 1);
  pushFlight("about", "projects", TIMELINE_LENGTHS.longFlight, undefined, 0);
  for (let i = 0; i < projects; i++) {
    if (i > 0) pushFlight("projects", "projects", TIMELINE_LENGTHS.shortFlight, i - 1, i);
    pushHold("projects", i);
  }

  // 3. Optional Astrophotos Holds & short Flights
  if (astrophotoCount > 0) {
    pushFlight("projects", "astrophotos", TIMELINE_LENGTHS.longFlight, projects - 1);
    for (let i = 0; i < astrophotoCount; i++) {
      if (i > 0) pushFlight("astrophotos", "astrophotos", TIMELINE_LENGTHS.shortFlight, i - 1, i);
      pushHold("astrophotos", i);
    }
    pushFlight("astrophotos", "contact", TIMELINE_LENGTHS.longFlight, astrophotoCount - 1);
  } else {
    pushFlight("projects", "contact", TIMELINE_LENGTHS.longFlight, projects - 1);
  }

  // 4. Contact Hold
  pushHold("contact");

  return {
    spans,
    totalScreens: cursor,
    holdOf: (waypoint, itemIndex) =>
      spans.find(
        (s): s is HoldSpan =>
          s.kind === "hold" &&
          s.waypoint === waypoint &&
          (itemIndex === undefined ? s.itemIndex === undefined || s.itemIndex === 0 : s.itemIndex === itemIndex),
      ),
    holdById: (id) => spans.find((s): s is HoldSpan => s.kind === "hold" && s.id === id),
    flightBetween: (from, to) =>
      spans.find(
        (s): s is FlightSpan => s.kind === "flight" && s.from === from && s.to === to,
      ),
    flightById: (id) => spans.find((s): s is FlightSpan => s.kind === "flight" && s.id === id),
  };
}

/**
 * The scroll position, in CSS pixels, where the camera arrives at `hold`.
 * Rounded up, so the position is always inside the Hold and never in the
 * Flight before it.
 */
export function holdScrollPx(hold: HoldSpan, viewportHeight: number): number {
  return Math.ceil(hold.start * Math.max(viewportHeight, 1) - 1e-6);
}

/**
 * Where the anchored stretch ends, in screen heights: the end of the last
 * Astrophoto Hold. Without Astrophotos, the Flight from the nearby stars
 * straight to the Milky Way is anchored too, so the stretch ends where
 * Contact begins. Past it, Contact still scrolls freely until it moves onto
 * the timeline too.
 */
export function anchoredStretchEnd(timeline: JourneyTimeline): number {
  const lastAstrophotoHold = timeline.spans.findLast(
    (s) => s.kind === "hold" && s.waypoint === "astrophotos",
  );
  if (lastAstrophotoHold) return lastAstrophotoHold.end;
  const toContact = timeline.flightBetween("projects", "contact");
  return toContact?.end ?? timeline.holdById("hold-skills")?.end ?? 7.0;
}

export interface TimelineSample {
  span: TimelineSpan;
  /** Local progress within `span`, from 0 at `start` to 1 at `end`. */
  t: number;
  /** The clamped scroll position in screen heights. */
  scrollScreens: number;
}

/** True when `sample` is inside the primary Hold for `waypoint` (excludes `hold-skills`). */
export function isHoldAt(sample: TimelineSample, waypoint: WaypointId): boolean {
  if (sample.span.kind !== "hold" || sample.span.waypoint !== waypoint) return false;
  if (waypoint === "about") return sample.span.id === "hold-about";
  return true;
}

/** True when `sample` is inside the Earth-orbit About Hold (`hold-about`). */
export function isAboutHold(sample: TimelineSample): boolean {
  return sample.span.kind === "hold" && sample.span.id === "hold-about";
}

/** True when `sample` is inside the Solar System Skill Constellation Hold (`hold-skills`). */
export function isSkillsHold(sample: TimelineSample): boolean {
  return sample.span.kind === "hold" && sample.span.id === "hold-skills";
}

/** True when `sample` is inside the Manila-to-Earth-orbit Flight (`flight-home-to-about`). */
export function isHomeToAboutFlight(sample: TimelineSample): boolean {
  return sample.span.kind === "flight" && sample.span.id === "flight-home-to-about";
}

/** True when `sample` is inside the Earth-orbit-to-Solar-System Moon-flyby Flight (`flight-about-to-skills`). */
export function isAboutToSkillsFlight(sample: TimelineSample): boolean {
  return sample.span.kind === "flight" && sample.span.id === "flight-about-to-skills";
}

/** True when `sample` is inside either Flight of the anchored Earth-to-Solar-System stretch. */
export function isEarthToSunFlight(sample: TimelineSample): boolean {
  return isHomeToAboutFlight(sample) || isAboutToSkillsFlight(sample);
}

/** True when `sample` is inside the long Flight from the Sun to the first Project star (`flight-about-to-projects`). */
export function isAboutToProjectsFlight(sample: TimelineSample): boolean {
  return sample.span.kind === "flight" && sample.span.id === "flight-about-to-projects";
}

/** The index of the Project whose Hold holds `sample`, or `null` outside the Project Holds. */
export function projectHoldIndex(sample: TimelineSample): number | null {
  const { span } = sample;
  if (span.kind !== "hold" || span.waypoint !== "projects") return null;
  return span.itemIndex ?? 0;
}

/** True when `sample` is inside a short Flight between two Project stars. */
export function isProjectToProjectFlight(sample: TimelineSample): boolean {
  return sample.span.kind === "flight" && sample.span.from === "projects" && sample.span.to === "projects";
}

/** True when `sample` is inside the long Flight that leaves the last Project star. */
export function isLeavingProjectsFlight(sample: TimelineSample): boolean {
  return sample.span.kind === "flight" && sample.span.from === "projects" && sample.span.to !== "projects";
}

/**
 * The index of the Project in view at `sample`: the Project of the Hold, or
 * the nearer Project during a Flight to, between or away from the Project
 * stars. `null` when no Project is in view.
 */
export function projectIndexAt(sample: TimelineSample): number | null {
  const hold = projectHoldIndex(sample);
  if (hold !== null) return hold;
  const { span, t } = sample;
  if (span.kind !== "flight") return null;
  if (isAboutToProjectsFlight(sample)) return t >= 0.5 ? 0 : null;
  if (isProjectToProjectFlight(sample)) {
    return t < 0.5 ? (span.fromItemIndex ?? 0) : (span.toItemIndex ?? 0);
  }
  if (isLeavingProjectsFlight(sample)) {
    return t < 0.5 ? (span.fromItemIndex ?? 0) : null;
  }
  return null;
}

/** True when `sample` is inside the long Flight from the last Project star to the first deep-sky object. */
export function isProjectsToAstrophotosFlight(sample: TimelineSample): boolean {
  return sample.span.kind === "flight" && sample.span.from === "projects" && sample.span.to === "astrophotos";
}

/** True when `sample` is inside the long Flight from the last Project star straight to the Milky Way (no Astrophotos). */
export function isProjectsToContactFlight(sample: TimelineSample): boolean {
  return sample.span.kind === "flight" && sample.span.from === "projects" && sample.span.to === "contact";
}

/** The index of the Astrophoto whose Hold holds `sample`, or `null` outside the Astrophoto Holds. */
export function astrophotoHoldIndex(sample: TimelineSample): number | null {
  const { span } = sample;
  if (span.kind !== "hold" || span.waypoint !== "astrophotos") return null;
  return span.itemIndex ?? 0;
}

/** True when `sample` is inside a short Flight (a camera turn) between two Astrophoto objects. */
export function isAstrophotoToAstrophotoFlight(sample: TimelineSample): boolean {
  return sample.span.kind === "flight" && sample.span.from === "astrophotos" && sample.span.to === "astrophotos";
}

/**
 * The index of the Astrophoto in view at `sample`: the Astrophoto of the
 * Hold, or the nearer object during a Flight to, between or away from the
 * deep-sky objects. `null` when no Astrophoto is in view.
 */
export function astrophotoIndexAt(sample: TimelineSample): number | null {
  const hold = astrophotoHoldIndex(sample);
  if (hold !== null) return hold;
  const { span, t } = sample;
  if (span.kind !== "flight") return null;
  if (isProjectsToAstrophotosFlight(sample)) return t >= 0.5 ? 0 : null;
  if (isAstrophotoToAstrophotoFlight(sample)) {
    return t < 0.5 ? (span.fromItemIndex ?? 0) : (span.toItemIndex ?? 0);
  }
  if (span.from === "astrophotos") return t < 0.5 ? (span.fromItemIndex ?? null) : null;
  return null;
}

/** Evaluates which Hold or Flight is active at a scroll position in screen heights. */
export function sampleTimeline(timeline: JourneyTimeline, scrollScreens: number): TimelineSample {
  const clamped = Math.min(Math.max(scrollScreens, 0), timeline.totalScreens);
  const { spans } = timeline;
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i];
    const isLast = i === spans.length - 1;
    if (clamped < span.end || isLast) {
      const t = span.length > 0 ? Math.min(Math.max((clamped - span.start) / span.length, 0), 1) : 0;
      return { span, t, scrollScreens: clamped };
    }
  }
  return { span: spans[0], t: 0, scrollScreens: 0 };
}

/** Linear ramp: 0 before `a`, 1 after `b`. */
export function ramp(x: number, a: number, b: number) {
  return Math.min(Math.max((x - a) / (b - a), 0), 1);
}

/** 0 outside [a, d], 1 inside [b, c], linear ramps between. */
export function window4(x: number, a: number, b: number, c: number, d: number) {
  return Math.min(ramp(x, a, b), 1 - ramp(x, c, d));
}

/** Piecewise-linear interpolation across sorted `[x, value]` stops. */
export function piecewiseStops(x: number, table: readonly (readonly [number, number])[]) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, v1] = table[i];
    const [x0, v0] = table[i - 1];
    if (x <= x1) return v0 + (v1 - v0) * ((x - x0) / (x1 - x0 || 1));
  }
  return table[table.length - 1][1];
}

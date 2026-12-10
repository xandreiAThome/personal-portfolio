import type { WaypointId } from "./waypoints";

/** Scroll lengths, in screen heights, from the Journey spec. */
export const TIMELINE_LENGTHS = {
  /** A Hold at a Waypoint: about 1 screen. */
  hold: 1,
  /** The initial climb from Manila ground into Earth orbit. */
  orbitFlight: 1.5,
  /** Each long Flight between major regions (Earth orbit -> Solar System, Sun -> stars, etc.). */
  longFlight: 2.5,
} as const;

export interface HoldSpan {
  kind: "hold";
  id: string;
  waypoint: WaypointId;
  start: number;
  end: number;
  length: number;
}

export interface FlightSpan {
  kind: "flight";
  id: string;
  from: WaypointId;
  to: WaypointId;
  start: number;
  end: number;
  length: number;
}

export type TimelineSpan = HoldSpan | FlightSpan;

export interface JourneyTimeline {
  spans: readonly TimelineSpan[];
  /** Total scroll travel in screen heights. Page height is `totalScreens + 1` screens. */
  totalScreens: number;
  /** Finds the primary Hold span for a Waypoint. */
  holdOf: (waypoint: WaypointId) => HoldSpan | undefined;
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
 * Builds the vertical scroll timeline of section-level Holds and Flights, in
 * screen heights. Individual Projects and Astrophotos are explored opt-in from
 * their section Intro Holds, so vertical scroll stays compact regardless of how
 * many entries exist.
 */
export function buildTimeline({ astrophotoCount }: TimelineCounts): JourneyTimeline {
  const spans: TimelineSpan[] = [];
  let cursor = 0;

  const pushHold = (waypoint: WaypointId, explicitId?: string) => {
    const start = cursor;
    const length = TIMELINE_LENGTHS.hold;
    cursor += length;
    spans.push({
      kind: "hold",
      id: explicitId ?? `hold-${waypoint}`,
      waypoint,
      start,
      end: cursor,
      length,
    });
  };

  const pushFlight = (
    from: WaypointId,
    to: WaypointId,
    length: number,
    explicitId?: string,
  ) => {
    const start = cursor;
    cursor += length;
    spans.push({
      kind: "flight",
      id: explicitId ?? `flight-${from}-to-${to}`,
      from,
      to,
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
  pushFlight("about", "about", TIMELINE_LENGTHS.longFlight, "flight-about-to-skills");
  pushHold("about", "hold-skills");

  // 2. Flight to nearby stars -> Projects Intro Hold
  pushFlight("about", "projects", TIMELINE_LENGTHS.longFlight);
  pushHold("projects");

  // 3. Optional Astrophotos Intro Hold
  if (astrophotoCount > 0) {
    pushFlight("projects", "astrophotos", TIMELINE_LENGTHS.longFlight);
    pushHold("astrophotos");
    pushFlight("astrophotos", "contact", TIMELINE_LENGTHS.longFlight);
  } else {
    pushFlight("projects", "contact", TIMELINE_LENGTHS.longFlight);
  }

  // 4. Contact Hold
  pushHold("contact");

  return {
    spans,
    totalScreens: cursor,
    holdOf: (waypoint) =>
      spans.find(
        (s): s is HoldSpan =>
          s.kind === "hold" &&
          s.waypoint === waypoint &&
          (waypoint !== "about" || s.id === "hold-about"),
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
 * Where the anchored stretch ends, in screen heights: the end of the
 * Astrophotos Intro Hold. Without Astrophotos, the Flight from the nearby
 * stars straight to the Milky Way is anchored too, so the stretch ends where
 * Contact begins. Past it, Contact scrolls freely.
 */
export function anchoredStretchEnd(timeline: JourneyTimeline): number {
  const astrophotosHold = timeline.holdOf("astrophotos");
  if (astrophotosHold) return astrophotosHold.end;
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

/** A Waypoint whose entries are explored opt-in from its Intro Hold: Projects or Astrophotos. */
export type ItemWaypointId = "projects" | "astrophotos";

/**
 * Which vertical Flight a Flight span is, for the camera, the readout and the
 * Flight captions:
 *
 * - `home-to-about`: Manila to Earth orbit.
 * - `about-to-skills`: Earth orbit past the Moon to the Solar System.
 * - `about-to-projects`: the Sun out to the nearby stars overview.
 * - `projects-to-astrophotos`: the nearby stars out to the deep sky overview.
 * - `projects-to-contact`: the nearby stars straight to the Milky Way, without Astrophotos.
 * - `astrophotos-to-contact`: the deep sky out to the Milky Way.
 */
export type FlightKind =
  | "home-to-about"
  | "about-to-skills"
  | "about-to-projects"
  | "projects-to-astrophotos"
  | "projects-to-contact"
  | "astrophotos-to-contact";

/** The Flight at a sample: which Flight it is, its span, and the progress `t` along it. */
export interface FlightAt {
  kind: FlightKind;
  span: FlightSpan;
  t: number;
}

const FLIGHT_KINDS: Record<string, FlightKind> = {
  "home->about": "home-to-about",
  "about->projects": "about-to-projects",
  "projects->astrophotos": "projects-to-astrophotos",
  "projects->contact": "projects-to-contact",
  "astrophotos->contact": "astrophotos-to-contact",
};

/** Tells which Flight holds `sample`, or `null` during a Hold. */
export function flightAt(sample: TimelineSample): FlightAt | null {
  const { span, t } = sample;
  if (span.kind !== "flight") return null;
  const kind = span.id === "flight-about-to-skills" ? "about-to-skills" : FLIGHT_KINDS[`${span.from}->${span.to}`];
  return kind ? { kind, span, t } : null;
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

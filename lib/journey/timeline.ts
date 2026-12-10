import { AU_KM } from "@/lib/sky/layout";
import { lightYears } from "@/lib/sky/readout";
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
    pushFlight("astrophotos", "contact", TIMELINE_LENGTHS.longFlight);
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
 * Project Hold. Past it, the Astrophotos and Contact Sections still scroll
 * freely until they move onto the timeline too.
 */
export function anchoredStretchEnd(timeline: JourneyTimeline): number {
  const projectHolds = timeline.spans.filter((s) => s.kind === "hold" && s.waypoint === "projects");
  return projectHolds.at(-1)?.end ?? timeline.holdById("hold-skills")?.end ?? 7.0;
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

/** High Earth orbit altitude for the About Hold, in kilometers. */
export const EARTH_ORBIT_DISTANCE_KM = 36_000;
/** 1 AU in kilometers (exact IAU 2012 definition). */
export const SUN_DISTANCE_KM = AU_KM;
/** Average Earth–Moon distance in kilometers. */
export const MEAN_MOON_DISTANCE_KM = 384_400;
const KM_PER_LIGHT_SECOND = 299_792.458;
/** 1 light-year (Julian year) in kilometers. */
export const KM_PER_LIGHT_YEAR = KM_PER_LIGHT_SECOND * 86_400 * 365.25;
/** A typical Earth–Neptune distance (30 AU), used when the live distance is unknown. */
const MEAN_NEPTUNE_DISTANCE_KM = 30 * AU_KM;

/** The star of a Project, as the readout and the Flight captions need it. */
export interface ProjectStarDistance {
  name: string;
  /** The distance from Earth, in light-years. */
  distance: number;
}

/** Live distances that the readout and the Flight captions count between. */
export interface FlightDistanceOptions {
  moonDistanceKm?: number;
  sunDistanceKm?: number;
  neptuneDistanceKm?: number;
  /** The star of each Project, in `order`. */
  projectStars?: readonly ProjectStarDistance[];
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

function logInterpolate(t: number, stops: readonly (readonly [number, number])[]): number {
  const clamped = Math.min(Math.max(t, 0), 1);
  const logKm = piecewiseStops(
    clamped,
    stops.map(([x, km]) => [x, Math.log10(km)] as const),
  );
  return 10 ** logKm;
}

/**
 * Real distance from Earth in km during either anchored Flight:
 * - `flight-home-to-about`: `0 km -> 36,000 km` (through 120 km edge of atmosphere)
 * - `flight-about-to-skills`: `36,000 km -> live moonDistanceKm -> live sunDistanceKm`
 * Returns `null` during Holds and other Flights.
 */
export function flightDistanceKm(
  sample: TimelineSample,
  options?: FlightDistanceOptions,
): number | null {
  const clamped = Math.min(Math.max(sample.t, 0), 1);

  if (isHomeToAboutFlight(sample)) {
    if (clamped <= 0) return 0;
    if (clamped >= 1) return EARTH_ORBIT_DISTANCE_KM;
    return logInterpolate(clamped, [
      [0, 0.5],
      [0.14, 12],
      [0.45, 120],
      [0.72, 3_600],
      [1, EARTH_ORBIT_DISTANCE_KM],
    ]);
  }

  if (isAboutToSkillsFlight(sample)) {
    const moonKm = options?.moonDistanceKm ?? MEAN_MOON_DISTANCE_KM;
    const sunKm = options?.sunDistanceKm ?? SUN_DISTANCE_KM;
    if (clamped <= 0) return EARTH_ORBIT_DISTANCE_KM;
    if (clamped >= 1) return sunKm;
    return logInterpolate(clamped, [
      [0, EARTH_ORBIT_DISTANCE_KM],
      [0.22, 160_000],
      [0.38, moonKm],
      [0.54, moonKm * 2.2],
      [0.76, 18_000_000],
      [1, sunKm],
    ]);
  }

  const starKm = (index: number | undefined) => {
    const star = options?.projectStars?.[index ?? 0];
    return star ? star.distance * KM_PER_LIGHT_YEAR : null;
  };

  if (isAboutToProjectsFlight(sample) && sample.span.kind === "flight") {
    const sunKm = options?.sunDistanceKm ?? SUN_DISTANCE_KM;
    const firstKm = starKm(sample.span.toItemIndex);
    if (firstKm === null) return null;
    if (clamped <= 0) return sunKm;
    if (clamped >= 1) return firstKm;
    const neptuneKm = options?.neptuneDistanceKm ?? MEAN_NEPTUNE_DISTANCE_KM;
    return logInterpolate(clamped, [
      [0, sunKm],
      [0.2, Math.max(neptuneKm, sunKm)],
      [0.55, Math.min(KM_PER_LIGHT_YEAR, firstKm)],
      [1, firstKm],
    ]);
  }

  if (isProjectToProjectFlight(sample) && sample.span.kind === "flight") {
    const fromKm = starKm(sample.span.fromItemIndex);
    const toKm = starKm(sample.span.toItemIndex);
    if (fromKm === null || toKm === null) return null;
    return fromKm + (toKm - fromKm) * clamped;
  }

  return null;
}

/**
 * The readout at a Project Hold: the light-years to the Project's star, such
 * as "4.2 light-years", and the star's name. `null` outside the Project Holds.
 */
export function projectHoldReadout(
  sample: TimelineSample,
  projectStars: readonly ProjectStarDistance[],
): { distance: string; star: string } | null {
  const index = projectHoldIndex(sample);
  const star = index === null ? undefined : projectStars[index];
  if (!star) return null;
  return { distance: lightYears(star.distance), star: star.name };
}

/**
 * Formats a distance in km as "0 km", "384,400 km", "1.3 light-seconds",
 * "8.3 light-minutes", "4.2 light-hours", "183 light-days" or "4.2 light-years".
 */
export function formatFlightDistance(km: number): string {
  if (km < 1) return "0 km";
  if (km < 1_000_000) return `${Math.round(km).toLocaleString("en-US")} km`;
  const ls = km / KM_PER_LIGHT_SECOND;
  if (ls < 60) return `${ls.toFixed(1)} light-seconds`;
  const minutes = ls / 60;
  if (minutes < 60) return `${minutes.toFixed(1)} light-minutes`;
  const hours = minutes / 60;
  if (hours < 24) return `${hours.toFixed(1)} light-hours`;
  const days = hours / 24;
  if (days < 365.25) return `${Math.round(days).toLocaleString("en-US")} light-days`;
  return lightYears(km / KM_PER_LIGHT_YEAR);
}

export interface FlightCaption {
  title: string;
  detail: string;
  opacity: number;
}

/**
 * The Flight caption visible at `sample`, or `null` during Holds and gaps.
 * Captions come from sky data and live in code.
 */
export function flightCaptionAt(
  sample: TimelineSample,
  options?: FlightDistanceOptions,
): FlightCaption | null {
  if (isHomeToAboutFlight(sample)) {
    const captions: readonly {
      range: readonly [number, number, number, number];
      title: string;
      detail: string;
    }[] = [
      {
        range: [0.08, 0.16, 0.32, 0.40],
        title: "Leaving Manila",
        detail: "",
      },
      {
        range: [0.44, 0.52, 0.70, 0.78],
        title: "Above the atmosphere",
        detail: "120 km",
      },
    ];
    for (const caption of captions) {
      const opacity = window4(sample.t, ...caption.range);
      if (opacity > 0.005) {
        return { title: caption.title, detail: caption.detail, opacity };
      }
    }
    return null;
  }

  if (isAboutToSkillsFlight(sample)) {
    const moonKm = options?.moonDistanceKm ?? MEAN_MOON_DISTANCE_KM;
    const sunKm = options?.sunDistanceKm ?? SUN_DISTANCE_KM;
    const moonLightSeconds = (moonKm / KM_PER_LIGHT_SECOND).toFixed(1);
    const sunLightMinutes = (sunKm / KM_PER_LIGHT_SECOND / 60).toFixed(1);

    const captions: readonly {
      range: readonly [number, number, number, number];
      title: string;
      detail: string;
    }[] = [
      {
        range: [0.22, 0.28, 0.44, 0.50],
        title: "The Moon",
        detail: `${moonLightSeconds} light-seconds`,
      },
      {
        range: [0.54, 0.60, 0.68, 0.74],
        title: "Leaving Earth's orbit",
        detail: "",
      },
      {
        range: [0.76, 0.82, 0.90, 0.96],
        title: "The Solar System",
        detail: `${sunLightMinutes} light-minutes to the Sun`,
      },
    ];
    for (const caption of captions) {
      const opacity = window4(sample.t, ...caption.range);
      if (opacity > 0.005) {
        return { title: caption.title, detail: caption.detail, opacity };
      }
    }
    return null;
  }

  if (isAboutToProjectsFlight(sample) && sample.span.kind === "flight") {
    const neptuneKm = options?.neptuneDistanceKm ?? MEAN_NEPTUNE_DISTANCE_KM;
    const neptuneLightHours = (neptuneKm / KM_PER_LIGHT_SECOND / 3600).toFixed(1);
    const firstStar = options?.projectStars?.[sample.span.toItemIndex ?? 0];
    return firstCaption(sample.t, [
      { range: [0.13, 0.18, 0.27, 0.33], title: "Past Neptune", detail: `${neptuneLightHours} light-hours` },
      { range: [0.42, 0.47, 0.57, 0.62], title: "Leaving the Solar System", detail: "" },
      {
        range: [0.6, 0.66, 0.74, 0.8],
        title: "The nearby stars",
        detail: firstStar ? `${lightYears(firstStar.distance)} to ${firstStar.name}` : "",
      },
    ]);
  }

  if (isProjectToProjectFlight(sample) && sample.span.kind === "flight") {
    const nextStar = options?.projectStars?.[sample.span.toItemIndex ?? 0];
    if (!nextStar) return null;
    return firstCaption(sample.t, [
      { range: [0.3, 0.4, 0.6, 0.7], title: nextStar.name, detail: lightYears(nextStar.distance) },
    ]);
  }

  return null;
}

/** The first caption whose fade window is open at `t`, with its opacity. */
function firstCaption(
  t: number,
  captions: readonly { range: readonly [number, number, number, number]; title: string; detail: string }[],
): FlightCaption | null {
  for (const caption of captions) {
    const opacity = window4(t, ...caption.range);
    if (opacity > 0.005) return { title: caption.title, detail: caption.detail, opacity };
  }
  return null;
}

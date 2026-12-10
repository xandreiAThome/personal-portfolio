import type { WaypointId } from "./waypoints";

/** Scroll lengths, in screen heights, from the Journey spec. */
export const TIMELINE_LENGTHS = {
  /** A Hold at a Waypoint or item: about 1 screen. */
  hold: 1,
  /** Each of the four long Flights between major regions: 2 to 3 screens. */
  longFlight: 2.5,
  /** A short Flight between two Projects or two Astrophotos: about 0.5 screens. */
  shortFlight: 0.5,
} as const;

export interface HoldSegment {
  kind: "hold";
  id: string;
  waypoint: WaypointId;
  /** Index of the Project or Astrophoto when the Waypoint has one Hold per item. */
  itemIndex?: number;
  start: number;
  end: number;
  length: number;
}

export interface FlightSegment {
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

export type TimelineSegment = HoldSegment | FlightSegment;

export interface JourneyTimeline {
  segments: readonly TimelineSegment[];
  /** Total scroll travel in screen heights. Page height is `totalScreens + 1` screens. */
  totalScreens: number;
  /** Finds the Hold segment for a Waypoint (and optional item index). */
  holdOf: (waypoint: WaypointId, itemIndex?: number) => HoldSegment | undefined;
  /** Finds the long Flight leaving a Waypoint to another Waypoint. */
  flightBetween: (from: WaypointId, to: WaypointId) => FlightSegment | undefined;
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
  const segments: TimelineSegment[] = [];
  let cursor = 0;

  const pushHold = (waypoint: WaypointId, itemIndex?: number) => {
    const start = cursor;
    const length = TIMELINE_LENGTHS.hold;
    cursor += length;
    segments.push({
      kind: "hold",
      id: itemIndex === undefined ? `hold-${waypoint}` : `hold-${waypoint}-${itemIndex}`,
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
  ) => {
    const start = cursor;
    cursor += length;
    const suffix =
      fromItemIndex !== undefined && toItemIndex !== undefined
        ? `${from}-${fromItemIndex}-to-${to}-${toItemIndex}`
        : `${from}-to-${to}`;
    segments.push({
      kind: "flight",
      id: `flight-${suffix}`,
      from,
      to,
      ...(fromItemIndex === undefined ? {} : { fromItemIndex }),
      ...(toItemIndex === undefined ? {} : { toItemIndex }),
      start,
      end: cursor,
      length,
    });
  };

  // 1. Hero Hold -> Flight 1 (Earth to Solar System) -> About Hold
  pushHold("home");
  pushFlight("home", "about", TIMELINE_LENGTHS.longFlight);
  pushHold("about");

  // 2. Flight 2 (Sun to nearby stars) -> Project Holds & short Flights
  const projects = Math.max(projectCount, 1);
  pushFlight("about", "projects", TIMELINE_LENGTHS.longFlight);
  for (let i = 0; i < projects; i++) {
    if (i > 0) pushFlight("projects", "projects", TIMELINE_LENGTHS.shortFlight, i - 1, i);
    pushHold("projects", i);
  }

  // 3. Optional Astrophotos Holds & short Flights
  if (astrophotoCount > 0) {
    pushFlight("projects", "astrophotos", TIMELINE_LENGTHS.longFlight);
    for (let i = 0; i < astrophotoCount; i++) {
      if (i > 0) pushFlight("astrophotos", "astrophotos", TIMELINE_LENGTHS.shortFlight, i - 1, i);
      pushHold("astrophotos", i);
    }
    pushFlight("astrophotos", "contact", TIMELINE_LENGTHS.longFlight);
  } else {
    pushFlight("projects", "contact", TIMELINE_LENGTHS.longFlight);
  }

  // 4. Contact Hold
  pushHold("contact");

  return {
    segments,
    totalScreens: cursor,
    holdOf: (waypoint, itemIndex) =>
      segments.find(
        (s): s is HoldSegment =>
          s.kind === "hold" &&
          s.waypoint === waypoint &&
          (itemIndex === undefined ? s.itemIndex === undefined || s.itemIndex === 0 : s.itemIndex === itemIndex),
      ),
    flightBetween: (from, to) =>
      segments.find(
        (s): s is FlightSegment => s.kind === "flight" && s.from === from && s.to === to,
      ),
  };
}

export interface TimelineSample {
  segment: TimelineSegment;
  /** Local progress within `segment`, from 0 at `start` to 1 at `end`. */
  t: number;
  /** The clamped scroll position in screen heights. */
  scrollScreens: number;
}

/** Evaluates which Hold or Flight is active at a scroll position in screen heights. */
export function sampleTimeline(timeline: JourneyTimeline, scrollScreens: number): TimelineSample {
  const clamped = Math.min(Math.max(scrollScreens, 0), timeline.totalScreens);
  const { segments } = timeline;
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    const isLast = i === segments.length - 1;
    if (clamped < segment.end || isLast) {
      const t = segment.length > 0 ? Math.min(Math.max((clamped - segment.start) / segment.length, 0), 1) : 0;
      return { segment, t, scrollScreens: clamped };
    }
  }
  return { segment: segments[0], t: 0, scrollScreens: 0 };
}

/** 1 AU in kilometers (exact IAU 2012 definition). */
export const SUN_DISTANCE_KM = 149_597_870.7;
/** Average Earth–Moon distance in kilometers. */
export const MEAN_MOON_DISTANCE_KM = 384_400;
const KM_PER_LIGHT_SECOND = 299_792.458;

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

/**
 * Real distance from Earth in km during the first long Flight (`home -> about`),
 * log-interpolated between real astronomical stops so `t = 0` is 0 km and
 * `t = 1` is the distance to the Sun (8.3 light-minutes).
 */
export function flightDistanceKm(
  t: number,
  options?: { moonDistanceKm?: number; sunDistanceKm?: number },
): number {
  const clamped = Math.min(Math.max(t, 0), 1);
  if (clamped <= 0) return 0;
  const moonKm = options?.moonDistanceKm ?? MEAN_MOON_DISTANCE_KM;
  const sunKm = options?.sunDistanceKm ?? SUN_DISTANCE_KM;
  if (clamped >= 1) return sunKm;

  const stops: readonly (readonly [number, number])[] = [
    [0, 0.5],
    [0.05, 10],
    [0.14, 120],
    [0.28, 36_000],
    [0.55, moonKm],
    [0.7, moonKm * 1.6],
    [0.85, 15_000_000],
    [1, sunKm],
  ];
  const logKm = piecewiseStops(
    clamped,
    stops.map(([x, km]) => [x, Math.log10(km)] as const),
  );
  return 10 ** logKm;
}

/** Formats a distance in km as "0 km", "384,400 km", "1.3 light-seconds", or "8.3 light-minutes". */
export function formatFlightDistance(km: number): string {
  if (km < 1) return "0 km";
  if (km < 1_000_000) return `${Math.round(km).toLocaleString("en-US")} km`;
  const ls = km / KM_PER_LIGHT_SECOND;
  if (ls < 60) return `${ls.toFixed(1)} light-seconds`;
  return `${(ls / 60).toFixed(1)} light-minutes`;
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
  options?: { moonDistanceKm?: number; sunDistanceKm?: number },
): FlightCaption | null {
  if (sample.segment.kind !== "flight") return null;
  if (sample.segment.from !== "home" || sample.segment.to !== "about") return null;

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
      range: [0.06, 0.1, 0.17, 0.21],
      title: "Above the atmosphere",
      detail: "120 km",
    },
    {
      range: [0.23, 0.27, 0.34, 0.38],
      title: "Earth, from high orbit",
      detail: "36,000 km",
    },
    {
      range: [0.44, 0.48, 0.62, 0.67],
      title: "The Moon",
      detail: `${moonLightSeconds} light-seconds`,
    },
    {
      range: [0.73, 0.78, 0.88, 0.94],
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

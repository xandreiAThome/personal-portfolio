import { AU_KM, CONTACT_CAMERA_LIGHT_YEARS, planetDistanceKm, type SceneLayout } from "@/features/sky/lib/layout";
import { deepSkyLightYears, lightYearRange, lightYears } from "@/features/sky/lib/readout";
import { flightAt, isHoldAt, piecewiseStops, window4, type TimelineSample } from "./timeline";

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

/** The object of an Astrophoto, as the readout and the Flight captions need it. */
export interface AstrophotoTargetDistance {
  /**
   * The name of the body that the distance belongs to, as the distance
   * readout and the Flight caption show it: for example "Great Orion Nebula",
   * "NGC 2244", or "Sgr A*" for the photo "Galactic Core".
   */
  objectName: string;
  /** The distance from Earth, in light-years, or undefined if it is not known. */
  distance?: number;
}

/** Live distances that the readout and the Flight captions count between. */
export interface FlightDistanceOptions {
  moonDistanceKm?: number;
  sunDistanceKm?: number;
  neptuneDistanceKm?: number;
  /** The star of each Project, in `order`. */
  projectStars?: readonly ProjectStarDistance[];
  /** The object of each Astrophoto, in `order`. */
  astrophotoTargets?: readonly AstrophotoTargetDistance[];
}

/**
 * The live distances for the moment of `layout` (the Moon, the Sun and
 * Neptune), with the Project stars and the Astrophoto objects. Without a
 * layout (before the live scene), the mean distances apply.
 */
export function flightDistanceOptions(
  layout: Pick<SceneLayout, "moonDistanceKm" | "sunDistanceKm" | "planets"> | null,
  projectStars: readonly ProjectStarDistance[],
  astrophotoTargets: readonly AstrophotoTargetDistance[],
): FlightDistanceOptions {
  if (!layout) return { projectStars, astrophotoTargets };
  return {
    projectStars,
    astrophotoTargets,
    moonDistanceKm: layout.moonDistanceKm,
    sunDistanceKm: layout.sunDistanceKm,
    neptuneDistanceKm: planetDistanceKm(layout, "Neptune"),
  };
}

function logInterpolate(t: number, stops: readonly (readonly [number, number])[]): number {
  const clamped = Math.min(Math.max(t, 0), 1);
  const logKm = piecewiseStops(
    clamped,
    stops.map(([x, km]) => [x, Math.log10(km)] as const),
  );
  return 10 ** logKm;
}

function nearestStarKm(options?: FlightDistanceOptions): number | null {
  const stars = options?.projectStars;
  if (!stars || stars.length === 0) return null;
  const minLy = Math.min(...stars.map((s) => s.distance));
  return minLy * KM_PER_LIGHT_YEAR;
}

function furthestStarKm(options?: FlightDistanceOptions): number | null {
  const stars = options?.projectStars;
  if (!stars || stars.length === 0) return null;
  const maxLy = Math.max(...stars.map((s) => s.distance));
  return maxLy * KM_PER_LIGHT_YEAR;
}

function nearestDeepSkyKm(options?: FlightDistanceOptions): number | null {
  const targets = options?.astrophotoTargets ?? [];
  const known = targets.flatMap((t) => (t.distance !== undefined ? [t.distance] : []));
  if (known.length === 0) return null;
  return Math.min(...known) * KM_PER_LIGHT_YEAR;
}

/** Formats the range of known deep-sky distances, such as "444 – 2.56 million light-years". */
export function deepSkyDistanceRange(targets?: readonly AstrophotoTargetDistance[]): string | null {
  const known = (targets ?? []).flatMap((t) => (t.distance !== undefined ? [t.distance] : []));
  if (known.length === 0) return null;
  const min = Math.min(...known);
  const max = Math.max(...known);
  if (min === max) return deepSkyLightYears(min);
  const minText = deepSkyLightYears(min).replace(" light-years", "");
  return `${minText} – ${deepSkyLightYears(max)}`;
}

/**
 * The real distance from Earth in km during a vertical Flight, counting live:
 * - `home-to-about`: `0 km -> 36,000 km` (through the 120 km edge of the atmosphere).
 * - `about-to-skills`: `36,000 km -> the live Moon -> the live Sun`.
 * - `about-to-projects`: the Sun, past Neptune, out to the nearby stars.
 * - `projects-to-astrophotos`: the nearby stars out to the deep sky.
 * - `projects-to-contact`: the nearby stars out to the Contact camera,
 *   outside the Milky Way.
 * - `astrophotos-to-contact`: the nearest deep-sky object (or, with no known
 *   deep-sky distance, the furthest nearby star) out to the Contact camera.
 *
 * `null` during Holds, and when no deep-sky distance is known.
 */
export function flightDistanceKm(
  sample: TimelineSample,
  options?: FlightDistanceOptions,
): number | null {
  const flight = flightAt(sample);
  if (!flight) return null;
  const t = Math.min(Math.max(flight.t, 0), 1);
  const sunKm = options?.sunDistanceKm ?? SUN_DISTANCE_KM;

  switch (flight.kind) {
    case "home-to-about":
      if (t <= 0) return 0;
      if (t >= 1) return EARTH_ORBIT_DISTANCE_KM;
      return logInterpolate(t, [
        [0, 0.5],
        [0.14, 12],
        [0.45, 120],
        [0.72, 3_600],
        [1, EARTH_ORBIT_DISTANCE_KM],
      ]);
    case "about-to-skills": {
      const moonKm = options?.moonDistanceKm ?? MEAN_MOON_DISTANCE_KM;
      if (t <= 0) return EARTH_ORBIT_DISTANCE_KM;
      if (t >= 1) return sunKm;
      return logInterpolate(t, [
        [0, EARTH_ORBIT_DISTANCE_KM],
        [0.22, 160_000],
        [0.38, moonKm],
        [0.54, moonKm * 2.2],
        [0.76, 18_000_000],
        [1, sunKm],
      ]);
    }
    case "about-to-projects": {
      const toKm = nearestStarKm(options);
      if (toKm === null) return null;
      if (t <= 0) return sunKm;
      if (t >= 1) return toKm;
      const neptuneKm = options?.neptuneDistanceKm ?? MEAN_NEPTUNE_DISTANCE_KM;
      return logInterpolate(t, [
        [0, sunKm],
        [0.2, Math.max(neptuneKm, sunKm)],
        [0.55, Math.min(KM_PER_LIGHT_YEAR, toKm)],
        [1, toKm],
      ]);
    }
    case "projects-to-astrophotos": {
      const fromKm = furthestStarKm(options);
      const toKm = nearestDeepSkyKm(options);
      if (fromKm === null || toKm === null) return null;
      return logInterpolate(t, [
        [0, fromKm],
        [0.3, fromKm],
        [1, toKm],
      ]);
    }
    case "projects-to-contact": {
      const fromKm = furthestStarKm(options);
      if (fromKm === null) return null;
      return logInterpolate(t, [
        [0, fromKm],
        [0.3, fromKm],
        [1, CONTACT_CAMERA_LIGHT_YEARS * KM_PER_LIGHT_YEAR],
      ]);
    }
    case "astrophotos-to-contact": {
      const fromKm = nearestDeepSkyKm(options) ?? furthestStarKm(options);
      if (fromKm === null) return null;
      return logInterpolate(t, [
        [0, fromKm],
        [0.25, fromKm],
        [1, CONTACT_CAMERA_LIGHT_YEARS * KM_PER_LIGHT_YEAR],
      ]);
    }
  }
}

/** The text of the readout: the distance from Earth, and a line beneath it, such as the star's name. */
export interface ReadoutText {
  value: string;
  detail: string | null;
}

/**
 * The readout at the Contact Hold: the camera's canonical distance from
 * Earth (the Sun, at this scale), outside the Milky Way — like the altitude
 * readouts, it measures the vantage, not a body in the scene.
 */
const CONTACT_READOUT: ReadoutText = {
  value: `~${deepSkyLightYears(CONTACT_CAMERA_LIGHT_YEARS)}`,
  detail: "Outside the Milky Way",
};

/**
 * The live readout for a vertical timeline sample: the counting distance
 * during a Flight, and the camera distance at the Contact
 * Hold. `null` during the other Holds (where `DistanceReadout` shows the
 * Waypoint's regional readout, unless an opt-in entry is open in its Entry).
 */
export function liveReadout(sample: TimelineSample, distances: FlightDistanceOptions): ReadoutText | null {
  if (isHoldAt(sample, "contact")) return CONTACT_READOUT;
  const km = flightDistanceKm(sample, distances);
  if (km !== null) return { value: formatFlightDistance(km), detail: null };

  const flight = flightAt(sample);
  if (flight?.kind === "projects-to-astrophotos") {
    return { value: "Deep sky", detail: null };
  }
  return null;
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
  const years = km / KM_PER_LIGHT_YEAR;
  return years < 100 ? lightYears(years) : deepSkyLightYears(years);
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
  const flight = flightAt(sample);
  if (!flight) return null;
  const { t } = flight;

  switch (flight.kind) {
    case "home-to-about":
      return firstCaption(t, [
        { range: [0.08, 0.16, 0.32, 0.4], title: "Leaving Manila", detail: "" },
        { range: [0.44, 0.52, 0.7, 0.78], title: "Above the atmosphere", detail: "120 km" },
      ]);
    case "about-to-skills": {
      const moonKm = options?.moonDistanceKm ?? MEAN_MOON_DISTANCE_KM;
      const sunKm = options?.sunDistanceKm ?? SUN_DISTANCE_KM;
      const moonLightSeconds = (moonKm / KM_PER_LIGHT_SECOND).toFixed(1);
      const sunLightMinutes = (sunKm / KM_PER_LIGHT_SECOND / 60).toFixed(1);
      return firstCaption(t, [
        { range: [0.22, 0.28, 0.44, 0.5], title: "The Moon", detail: `${moonLightSeconds} light-seconds` },
        { range: [0.54, 0.6, 0.68, 0.74], title: "Leaving Earth's orbit", detail: "" },
        {
          range: [0.76, 0.82, 0.9, 0.96],
          title: "The Solar System",
          detail: `${sunLightMinutes} light-minutes to the Sun`,
        },
      ]);
    }
    case "about-to-projects": {
      const neptuneKm = options?.neptuneDistanceKm ?? MEAN_NEPTUNE_DISTANCE_KM;
      const neptuneLightHours = (neptuneKm / KM_PER_LIGHT_SECOND / 3600).toFixed(1);
      const starRange = options?.projectStars?.length
        ? lightYearRange(options.projectStars.map((s) => s.distance))
        : "";
      return firstCaption(t, [
        { range: [0.13, 0.18, 0.27, 0.33], title: "Past Neptune", detail: `${neptuneLightHours} light-hours` },
        { range: [0.42, 0.47, 0.57, 0.62], title: "Leaving the Solar System", detail: "" },
        {
          range: [0.6, 0.66, 0.74, 0.8],
          title: "The nearby stars",
          detail: starRange,
        },
      ]);
    }
    case "projects-to-astrophotos": {
      const range = deepSkyDistanceRange(options?.astrophotoTargets) ?? "";
      return firstCaption(t, [
        { range: [0.1, 0.16, 0.3, 0.36], title: "Leaving the nearby stars", detail: "" },
        {
          range: [0.52, 0.58, 0.72, 0.78],
          title: "The deep sky",
          detail: range,
        },
      ]);
    }
    case "projects-to-contact":
      return firstCaption(t, [
        { range: [0.1, 0.16, 0.3, 0.36], title: "Leaving the nearby stars", detail: "" },
        MILKY_WAY_CAPTION,
      ]);
    case "astrophotos-to-contact":
      return firstCaption(t, [
        { range: [0.1, 0.16, 0.3, 0.36], title: "Leaving the galactic disk", detail: "" },
        MILKY_WAY_CAPTION,
      ]);
  }
}

/** The Flight caption that names the Milky Way as the camera rises above its disk. */
const MILKY_WAY_CAPTION = {
  range: [0.52, 0.58, 0.72, 0.78],
  title: "The Milky Way",
  detail: "",
} as const;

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

import { AU_KM, GALACTIC_CENTER_LIGHT_YEARS, planetDistanceKm, type SceneLayout } from "@/lib/sky/layout";
import { deepSkyLightYears, lightYears } from "@/lib/sky/readout";
import { flightAt, itemHoldIndex, itemIndexAt, piecewiseStops, window4, type TimelineSample } from "./timeline";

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
   * The object's name as the Journey shows it everywhere (the readout, the
   * 3D name and the side rail): its common name, such as "Great Orion
   * Nebula", or else its catalog label, such as "NGC 2244".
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

/**
 * The real distance from Earth in km during a Flight, counting live:
 * - `home-to-about`: `0 km -> 36,000 km` (through the 120 km edge of the atmosphere).
 * - `about-to-skills`: `36,000 km -> the live Moon -> the live Sun`.
 * - `about-to-projects`: the Sun, past Neptune, out to the first Project star.
 * - `project-to-project`: from one Project star to the next.
 * - `projects-to-astrophotos`: the last Project star out to the first object.
 * - `astrophoto-to-astrophoto`: from one object to the next.
 * - `projects-to-contact`: the last Project star out to the galactic center.
 *
 * `null` during Holds, and on a Flight to or from an unknown distance.
 */
export function flightDistanceKm(
  sample: TimelineSample,
  options?: FlightDistanceOptions,
): number | null {
  const flight = flightAt(sample);
  if (!flight) return null;
  const { span } = flight;
  const t = Math.min(Math.max(flight.t, 0), 1);
  const sunKm = options?.sunDistanceKm ?? SUN_DISTANCE_KM;
  const starKm = (index: number | undefined) => {
    const star = options?.projectStars?.[index ?? 0];
    return star ? star.distance * KM_PER_LIGHT_YEAR : null;
  };
  const objectKm = (index: number | undefined) => {
    const distance = options?.astrophotoTargets?.[index ?? 0]?.distance;
    return distance === undefined ? null : distance * KM_PER_LIGHT_YEAR;
  };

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
      const firstKm = starKm(span.toItemIndex);
      if (firstKm === null) return null;
      if (t <= 0) return sunKm;
      if (t >= 1) return firstKm;
      const neptuneKm = options?.neptuneDistanceKm ?? MEAN_NEPTUNE_DISTANCE_KM;
      return logInterpolate(t, [
        [0, sunKm],
        [0.2, Math.max(neptuneKm, sunKm)],
        [0.55, Math.min(KM_PER_LIGHT_YEAR, firstKm)],
        [1, firstKm],
      ]);
    }
    case "project-to-project": {
      const fromKm = starKm(span.fromItemIndex);
      const toKm = starKm(span.toItemIndex);
      if (fromKm === null || toKm === null) return null;
      return fromKm + (toKm - fromKm) * t;
    }
    case "projects-to-astrophotos": {
      const fromKm = starKm(span.fromItemIndex);
      const toKm = objectKm(span.toItemIndex);
      if (fromKm === null || toKm === null) return null;
      return logInterpolate(t, [
        [0, fromKm],
        [0.3, fromKm],
        [1, toKm],
      ]);
    }
    case "astrophoto-to-astrophoto": {
      const fromKm = objectKm(span.fromItemIndex);
      const toKm = objectKm(span.toItemIndex);
      if (fromKm === null || toKm === null) return null;
      return logInterpolate(t, [
        [0, fromKm],
        [1, toKm],
      ]);
    }
    case "projects-to-contact": {
      const fromKm = starKm(span.fromItemIndex);
      if (fromKm === null) return null;
      return logInterpolate(t, [
        [0, fromKm],
        [0.3, fromKm],
        [1, GALACTIC_CENTER_LIGHT_YEARS * KM_PER_LIGHT_YEAR],
      ]);
    }
    case "astrophotos-to-contact":
      return null;
  }
}

/** The text of the readout: the distance from Earth, and a line beneath it, such as the star's name. */
export interface ReadoutText {
  value: string;
  detail: string | null;
}

/**
 * The live readout at `sample`, or `null` where the page decides it (the
 * Home Sky, Earth orbit and the Skill Constellation Holds):
 *
 * - During a Flight whose distance is known, the distance, counting live.
 * - At a Project Hold, the light-years to its star, with the star's name beneath.
 * - At an Astrophoto Hold, the light-years to the object, with its name
 *   beneath, or only its name when the distance is unknown.
 * - During a Flight to or from an object whose distance is unknown, the name
 *   of the object in view, or of the object the Flight flies to.
 */
export function liveReadout(sample: TimelineSample, distances: FlightDistanceOptions): ReadoutText | null {
  const km = flightDistanceKm(sample, distances);
  if (km !== null) return { value: formatFlightDistance(km), detail: null };

  const projectHold = itemHoldIndex(sample, "projects");
  const star = projectHold === null ? undefined : distances.projectStars?.[projectHold];
  if (star) return { value: lightYears(star.distance), detail: star.name };

  const targets = distances.astrophotoTargets ?? [];
  const astrophotoHold = itemHoldIndex(sample, "astrophotos");
  const target = astrophotoHold === null ? undefined : targets[astrophotoHold];
  if (target) {
    return target.distance === undefined
      ? { value: target.objectName, detail: null }
      : { value: deepSkyLightYears(target.distance), detail: target.objectName };
  }

  const flight = flightAt(sample);
  if (!flight) return null;
  const inView = itemIndexAt(sample, "astrophotos") ?? (flight.span.to === "astrophotos" ? flight.span.toItemIndex ?? 0 : null);
  const named = inView === null ? undefined : targets[inView];
  return named ? { value: named.objectName, detail: null } : null;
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
  const { span, t } = flight;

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
      const firstStar = options?.projectStars?.[span.toItemIndex ?? 0];
      return firstCaption(t, [
        { range: [0.13, 0.18, 0.27, 0.33], title: "Past Neptune", detail: `${neptuneLightHours} light-hours` },
        { range: [0.42, 0.47, 0.57, 0.62], title: "Leaving the Solar System", detail: "" },
        {
          range: [0.6, 0.66, 0.74, 0.8],
          title: "The nearby stars",
          detail: firstStar ? `${lightYears(firstStar.distance)} to ${firstStar.name}` : "",
        },
      ]);
    }
    case "project-to-project": {
      const nextStar = options?.projectStars?.[span.toItemIndex ?? 0];
      if (!nextStar) return null;
      return firstCaption(t, [
        { range: [0.3, 0.4, 0.6, 0.7], title: nextStar.name, detail: lightYears(nextStar.distance) },
      ]);
    }
    case "projects-to-astrophotos": {
      const first = options?.astrophotoTargets?.[span.toItemIndex ?? 0];
      return firstCaption(t, [
        { range: [0.1, 0.16, 0.3, 0.36], title: "Leaving the nearby stars", detail: "" },
        {
          range: [0.52, 0.58, 0.72, 0.78],
          title: "The deep sky",
          detail:
            first?.distance !== undefined
              ? `${deepSkyLightYears(first.distance)} to ${first.objectName}`
              : (first?.objectName ?? ""),
        },
      ]);
    }
    case "astrophoto-to-astrophoto": {
      const next = options?.astrophotoTargets?.[span.toItemIndex ?? 0];
      if (!next) return null;
      return firstCaption(t, [
        {
          range: [0.3, 0.4, 0.6, 0.7],
          title: next.objectName,
          detail: next.distance === undefined ? "" : deepSkyLightYears(next.distance),
        },
      ]);
    }
    case "projects-to-contact":
      return firstCaption(t, [
        { range: [0.1, 0.16, 0.3, 0.36], title: "Leaving the nearby stars", detail: "" },
        {
          range: [0.52, 0.58, 0.72, 0.78],
          title: "The Milky Way",
          detail: `${deepSkyLightYears(GALACTIC_CENTER_LIGHT_YEARS)} to the galactic center`,
        },
      ]);
    case "astrophotos-to-contact":
      return null;
  }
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

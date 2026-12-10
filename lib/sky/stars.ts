import nearbyStars from "@/data/sky/nearby-stars.json";
import type { SkyPosition } from "./coordinates";

/** A real star near the Sun, where a Project sits on the Journey. */
export interface NearbyStar extends SkyPosition {
  name: string;
  /** The distance from Earth, in light-years. */
  distance: number;
  /** The apparent magnitude. */
  mag: number;
  /** The B-V color index, or null if the catalog does not know it. */
  ci: number | null;
}

/** The nearest named stars from the HYG database, nearest first. See data/sky/README.md. */
export const NEARBY_STARS: readonly NearbyStar[] = nearbyStars;

const normalizeName = (name: string) => name.trim().toLowerCase();

/** Finds a nearby star by name. Case and spaces at the ends do not matter. */
export function findNearbyStar(
  name: string,
  catalog: readonly NearbyStar[] = NEARBY_STARS,
): NearbyStar | undefined {
  const wanted = normalizeName(name);
  return catalog.find((star) => normalizeName(star.name) === wanted);
}

/**
 * The star of each Project, in the same order as `projects`. A Project with a
 * `star` field gets that star. The others get the nearest stars that are
 * still free, in `order`. Every `star` must name a different star of the
 * catalog.
 */
export function assignStars(
  projects: readonly { order: number; star?: string }[],
  catalog: readonly NearbyStar[] = NEARBY_STARS,
): NearbyStar[] {
  const chosen = projects.map(({ star }) => {
    if (star === undefined) return undefined;
    const found = findNearbyStar(star, catalog);
    if (!found) throw new Error(`Unknown nearby star "${star}"`);
    return found;
  });
  const free = catalog.filter((star) => !chosen.includes(star));
  const byOrder = projects.map((_, index) => index).sort((a, b) => projects[a].order - projects[b].order);
  for (const index of byOrder) {
    if (chosen[index] !== undefined) continue;
    const next = free.shift();
    if (!next) throw new Error(`There are more Projects than nearby stars (${catalog.length}).`);
    chosen[index] = next;
  }
  return chosen as NearbyStar[];
}

import type { JourneyStopId } from "@/lib/journey/step-scroll";
import { parseItemHoldId } from "@/lib/journey/step-scroll";
import type { Waypoint, WaypointId } from "@/lib/journey/waypoints";
import { projectSlug } from "@/lib/project-hash";

/** The URL hash fragment for a Section's Waypoint id, such as `#about`. */
export function sectionHash(sectionId: WaypointId): `#${WaypointId}` {
  return `#${sectionId}`;
}

/**
 * The Section (`WaypointId`) that a Journey stop belongs to.
 * `skills` belongs to `#about`; individual Project and Astrophoto stops belong
 * to `#projects` and `#astrophotos`.
 */
export function stopSectionId(stopId: JourneyStopId): WaypointId {
  if (stopId === "skills") return "about";
  const item = parseItemHoldId(stopId);
  return item ? item.waypoint : (stopId as WaypointId);
}

/**
 * The Section id named by a URL hash (such as `#projects`), if that Section is
 * present in `waypoints`, or `null` otherwise.
 */
export function sectionIdFromHash(
  hash: string,
  waypoints: readonly Pick<Waypoint, "sectionId">[],
): WaypointId | null {
  if (!hash.startsWith("#") || hash.length <= 1) return null;
  let id: string;
  try {
    id = decodeURIComponent(hash.slice(1));
  } catch {
    return null;
  }
  const match = waypoints.find((w) => w.sectionId === id);
  return match ? match.sectionId : null;
}

export interface NextSectionHashInput {
  /** The current `window.location.hash` (including leading `#`, or `""`). */
  currentHash: string;
  /** The active Section's `WaypointId`. */
  sectionId: WaypointId;
  /** Known Project slugs, so active `#project-<slug>` deep links and open panels are preserved. */
  projectSlugs?: readonly string[];
}

/**
 * Computes the URL hash to write via `history.replaceState` when the active
 * Section is `sectionId`, or `null` when the URL should stay untouched:
 *
 * - Preserves known `#project-<slug>` hashes (deep-link arrival or open panel).
 * - Leaves an empty hash `""` intact while at `home` so a fresh visit to `/`
 *   does not immediately mutate the URL on load.
 * - Returns `null` when `currentHash` already matches `#<sectionId>`.
 * - Otherwise returns `#<sectionId>` so the URL reference never goes stale.
 */
export function nextSectionHash({
  currentHash,
  sectionId,
  projectSlugs = [],
}: NextSectionHashInput): string | null {
  if (projectSlug(currentHash, projectSlugs) !== null) return null;
  const target = sectionHash(sectionId);
  if (currentHash === target) return null;
  if (sectionId === "home" && currentHash === "") return null;
  return target;
}

/**
 * Replaces the URL hash without adding a browser history entry or firing
 * `hashchange`, preserving the current pathname and query string (such as `?sky-time=...`).
 */
export function replaceUrlHash(hash: string): void {
  const { pathname, search } = window.location;
  window.history.replaceState(null, "", `${pathname}${search}${hash}`);
}

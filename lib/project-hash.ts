import { useCallback, useSyncExternalStore } from "react";
import { holdScrollPx, type JourneyTimeline } from "@/lib/journey/timeline";

const PREFIX = "#project-";

/**
 * The id of a Project's card. As a URL hash, `#project-<slug>`, it opens the
 * Project panel.
 */
export function projectId(slug: string) {
  return `project-${slug}`;
}

/**
 * The slug of the Project that a URL hash opens, or null when the hash names
 * no known Project or is malformed.
 */
export function projectSlug(hash: string, slugs: readonly string[]): string | null {
  if (!hash.startsWith(PREFIX)) return null;
  let slug: string;
  try {
    slug = decodeURIComponent(hash.slice(PREFIX.length));
  } catch {
    // A malformed percent-encoding, such as `#project-%E0`.
    return null;
  }
  return slugs.includes(slug) ? slug : null;
}

/**
 * Where a `#project-<slug>` hash takes the visitor: the Project, its index in
 * `order`, and the scroll position of its Hold, in CSS pixels. Null when the
 * hash names no known Project.
 *
 * @param slugs The Project slugs, in `order`.
 */
export function projectHashTarget(
  hash: string,
  slugs: readonly string[],
  timeline: JourneyTimeline,
  viewportHeight: number,
): { slug: string; index: number; scrollPx: number } | null {
  const slug = projectSlug(hash, slugs);
  if (slug === null) return null;
  const index = slugs.indexOf(slug);
  const hold = timeline.holdOf("projects", index);
  if (!hold) return null;
  return { slug, index, scrollPx: holdScrollPx(hold, viewportHeight) };
}

/**
 * The space, in CSS pixels, kept above a Project card when the page scrolls to
 * it, so the fixed navigation bar does not cover the card.
 */
export const PROJECT_CARD_SCROLL_MARGIN = 112;

// `history.replaceState` fires no event, so the hook notifies its own listeners.
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("hashchange", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("hashchange", onChange);
  };
}

function setHash(hash: string) {
  const { pathname, search } = window.location;
  window.history.replaceState(null, "", `${pathname}${search}${hash}`);
  listeners.forEach((listener) => listener());
}

/**
 * The slug of the Project that the URL hash opens, or null. `open` sets the
 * hash to `#project-<slug>`, and `close` clears it.
 */
export function useProjectHash(slugs: readonly string[]) {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );
  const open = useCallback((next: string) => setHash(`#${projectId(next)}`), []);
  const close = useCallback(() => setHash(""), []);
  return {
    openSlug: projectSlug(hash, slugs),
    open,
    close,
  };
}

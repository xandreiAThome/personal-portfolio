import { useCallback, useSyncExternalStore } from "react";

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
 * The Project that a `#project-<slug>` hash names, and its index in `order`,
 * so the camera can fly to its Hold. Null when the hash names no known Project.
 *
 * @param slugs The Project slugs, in `order`.
 */
export function projectHashTarget(hash: string, slugs: readonly string[]): { slug: string; index: number } | null {
  const slug = projectSlug(hash, slugs);
  return slug === null ? null : { slug, index: slugs.indexOf(slug) };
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
 * hash to `#project-<slug>`, and `close` returns it to `#projects`.
 */
export function useProjectHash(slugs: readonly string[]) {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );
  const open = useCallback((next: string) => setHash(`#${projectId(next)}`), []);
  const close = useCallback(() => setHash("#projects"), []);
  return {
    openSlug: projectSlug(hash, slugs),
    open,
    close,
  };
}

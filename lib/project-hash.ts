import { useCallback, useSyncExternalStore } from "react";

const PREFIX = "#project-";

/**
 * The id of a Project's card. As a URL hash, `#project-<slug>`, it opens the
 * Project panel.
 */
export function projectId(slug: string) {
  return `project-${slug}`;
}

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
  const slug = hash.startsWith(PREFIX) ? decodeURIComponent(hash.slice(PREFIX.length)) : null;
  const open = useCallback((next: string) => setHash(`#${projectId(next)}`), []);
  const close = useCallback(() => setHash(""), []);
  return {
    openSlug: slug !== null && slugs.includes(slug) ? slug : null,
    open,
    close,
  };
}

import { useSyncExternalStore } from "react";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** True if the visitor turned on reduced motion in the system settings. */
export function prefersReducedMotion() {
  return window.matchMedia(REDUCED_MOTION).matches;
}

function subscribeToReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * True if the visitor turned on reduced motion. It follows changes to the
 * setting. On the server and during hydration it is `null`: not known yet.
 */
export function useReducedMotion(): boolean | null {
  return useSyncExternalStore(subscribeToReducedMotion, prefersReducedMotion, () => null);
}

let webglSupport: boolean | undefined;

/** True if the browser can make a WebGL context. The answer is kept, because the check is slow. */
function hasWebGL() {
  if (webglSupport === undefined) {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
      webglSupport = gl !== null;
      // Free the test context. Browsers allow only a few at a time.
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webglSupport = false;
    }
  }
  return webglSupport;
}

const neverChanges = () => () => {};

/** True if the browser has WebGL. On the server and during hydration it is `null`: not known yet. */
export function useWebGL(): boolean | null {
  return useSyncExternalStore(neverChanges, hasWebGL, () => null);
}

const ACCESSIBLE_MODE_STORAGE_KEY = "cosmic-accessible-mode";
const accessibleListeners = new Set<() => void>();
let accessibleModeCached: boolean | null = null;

function readAccessibleModeFromStorage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(ACCESSIBLE_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * True when the visitor explicitly opted into the static accessible mode for
 * this session. Defaults to `false` so the 3D Journey is preferred first.
 */
export function isAccessibleMode(): boolean {
  if (typeof window === "undefined") return false;
  if (accessibleModeCached === null) {
    accessibleModeCached = readAccessibleModeFromStorage();
  }
  return accessibleModeCached;
}

/** Turns accessible mode on or off for this session and notifies all subscribers. */
export function setAccessibleMode(enabled: boolean): void {
  accessibleModeCached = enabled;
  if (typeof window !== "undefined") {
    try {
      if (enabled) window.sessionStorage.setItem(ACCESSIBLE_MODE_STORAGE_KEY, "1");
      else window.sessionStorage.removeItem(ACCESSIBLE_MODE_STORAGE_KEY);
    } catch {
      // Ignore storage errors (e.g. private browsing restrictions).
    }
  }
  accessibleListeners.forEach((listener) => listener());
}

function subscribeToAccessibleMode(onChange: () => void) {
  accessibleListeners.add(onChange);
  return () => {
    accessibleListeners.delete(onChange);
  };
}

/** Reactive accessor for the visitor's session-scoped accessible mode choice. */
export function useAccessibleMode(): readonly [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(subscribeToAccessibleMode, isAccessibleMode, () => false);
  return [enabled, setAccessibleMode] as const;
}

/**
 * Screens narrower than this, in CSS pixels, are phones: the bottom caption
 * replaces the Plates, and the 3D scene frames its objects for a tall screen.
 */
export const NARROW_SCREEN = 768;

const NARROW_SCREEN_QUERY = `(max-width: ${NARROW_SCREEN - 1}px)`;

function subscribeToNarrowScreen(onChange: () => void) {
  const query = window.matchMedia(NARROW_SCREEN_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True on screens narrower than `NARROW_SCREEN`, where the bottom caption replaces the Plates. */
export function useIsMobile(): boolean {
  return useSyncExternalStore(
    subscribeToNarrowScreen,
    () => window.matchMedia(NARROW_SCREEN_QUERY).matches,
    () => false,
  );
}

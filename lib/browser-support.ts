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

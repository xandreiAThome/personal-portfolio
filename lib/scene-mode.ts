/**
 * What the backdrop behind the page shows: the live 3D scene, the static
 * image of it, or nothing yet while the browser has not checked what it can do.
 */
export type SceneMode = "pending" | "live" | "static";

/** What the browser can do and what the visitor wants. `null` means not checked yet. */
export interface SceneConditions {
  webgl: boolean | null;
  reducedMotion: boolean | null;
  /** True if the live scene broke, for example when the WebGL context was lost. */
  failed: boolean;
}

/**
 * Chooses between the live 3D scene and the static image of it. Without
 * WebGL, with reduced motion, or after the scene broke, the page shows the
 * static image, and the camera never flies.
 */
export function sceneMode({ webgl, reducedMotion, failed }: SceneConditions): SceneMode {
  if (reducedMotion === true || webgl === false || failed) return "static";
  if (reducedMotion === null || webgl === null) return "pending";
  return "live";
}

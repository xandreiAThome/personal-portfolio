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

/**
 * The moment of the sky in the static image (`public/scene-fallback.webp`):
 * the Home Sky above Manila at 10:00 PM on 10 December 2026. To make the
 * image again, open the page with `?sky-time=` set to this time in ISO
 * format, at full quality, 1920 × 1080. Hide everything but the canvas and
 * its labels (also the dimming layer), take a screenshot, and save it as
 * WebP. If you change this time, make the image again.
 */
export const FALLBACK_SKY_TIME = new Date("2026-12-10T14:00:00Z");

/**
 * The moment of the sky that the Home Sky shows: the moment of the visit in
 * the live scene, or the capture time of the static image.
 */
export function homeSkyTime(mode: SceneMode, visitTime: Date): Date {
  return mode === "static" ? FALLBACK_SKY_TIME : visitTime;
}

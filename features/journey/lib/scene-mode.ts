/**
 * What the backdrop behind the page shows: the live 3D scene, the static
 * image of it, or nothing yet while the browser has not checked what it can do.
 */
export type SceneMode = "pending" | "live" | "static";

/** What the browser can do and whether the visitor chose accessible mode. `null` means not checked yet. */
export interface SceneConditions {
  webgl: boolean | null;
  /** True when the visitor explicitly opted into the static accessible mode. */
  accessibleMode: boolean;
  /** True if the live scene broke, for example when the WebGL context was lost. */
  failed: boolean;
}

/**
 * Chooses between the live 3D scene and the static image of it. The site
 * prefers the live 3D scene whenever WebGL works, even when OS reduced motion
 * is enabled; visitors with reduced motion get an option to switch to the
 * static accessible mode instead.
 */
export function sceneMode({ webgl, accessibleMode, failed }: SceneConditions): SceneMode {
  if (accessibleMode || webgl === false || failed) return "static";
  if (webgl === null) return "pending";
  return "live";
}

/** Inputs for deciding whether to offer the accessible mode toggle. */
export interface AccessibleOptionConditions {
  webgl: boolean | null;
  reducedMotion: boolean | null;
  failed: boolean;
}

/**
 * True when the visitor's device asks for reduced motion and the live 3D scene
 * is otherwise supported, so an explicit toggle to accessible mode makes sense.
 */
export function showAccessibleModeOption({
  webgl,
  reducedMotion,
  failed,
}: AccessibleOptionConditions): boolean {
  return reducedMotion === true && webgl === true && !failed;
}

/**
 * The moment of the sky in the static image (`public/scene-fallback.webp`):
 * the Home Sky above Manila at 10:00 PM on 10 December 2026, at the Hero
 * Hold. To make the image again, open the page with `?sky-time=` set to this
 * time in ISO format and `&quality=0` (full quality), at 1920 × 1080. Hide
 * everything but the canvas and its labels, and leave out the 3D Hero heading
 * (the stacked HTML heading shows over the image), for example by making its
 * opacity 0 in `AnchoredHeadings` while you take the screenshot. Save it as
 * WebP, and save a 1200 × 630 crop above the horizon as `assets/og/sky.jpg`.
 * If you change this time, make the image again.
 */
export const FALLBACK_SKY_TIME = new Date("2026-12-10T14:00:00Z");

/**
 * The moment of the sky that the Home Sky shows: the moment of the visit in
 * the live scene, or the capture time of the static image.
 */
export function homeSkyTime(mode: SceneMode, visitTime: Date): Date {
  return mode === "static" ? FALLBACK_SKY_TIME : visitTime;
}

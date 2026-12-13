/**
 * The zoom and pan math of the Astrophoto viewer. All lengths are in CSS
 * pixels.
 */

export interface Size {
  width: number;
  height: number;
}

/** The image, at its natural size, and the box that shows it. */
export interface ZoomFrame {
  image: Size;
  box: Size;
}

/**
 * How the image shows in the box: `scale` screen pixels for each image
 * pixel, and the center of the image `x`, `y` from the center of the box.
 */
export interface ZoomView {
  scale: number;
  x: number;
  y: number;
}

/** A point, from the center of the box. */
export interface Point {
  x: number;
  y: number;
}

/** The most screen pixels for each image pixel. */
const MAX_SCALE = 2;

/** The scale that shows the whole image. */
export function fitScale({ image, box }: ZoomFrame): number {
  return Math.min(box.width / image.width, box.height / image.height);
}

/** The whole image, centered. */
export function fitView(frame: ZoomFrame): ZoomView {
  return { scale: fitScale(frame), x: 0, y: 0 };
}

/** The largest scale. A small image that fits at more than 2 can only show whole. */
export function maxScale(frame: ZoomFrame): number {
  return Math.max(fitScale(frame), MAX_SCALE);
}

/**
 * Zooms to `scale`, and keeps the point of the image under `point` (the
 * pointer, or the middle of two fingers) in place.
 */
export function zoomAt(view: ZoomView, point: Point, scale: number, frame: ZoomFrame): ZoomView {
  const next = Math.min(Math.max(scale, fitScale(frame)), maxScale(frame));
  const ratio = next / view.scale;
  return clampPan(
    { scale: next, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio },
    frame,
  );
}

/** Moves the image by `delta`, but not past its edges. */
export function panBy(view: ZoomView, delta: Point, frame: ZoomFrame): ZoomView {
  return clampPan({ ...view, x: view.x + delta.x, y: view.y + delta.y }, frame);
}

/**
 * Keeps the image over the box: an edge of the image cannot move inside the
 * box. An image smaller than the box on one axis stays centered on that axis.
 */
function clampPan(view: ZoomView, { image, box }: ZoomFrame): ZoomView {
  const limit = (imageLength: number, boxLength: number) =>
    Math.max(0, (imageLength * view.scale - boxLength) / 2);
  const clamp = (value: number, max: number) => (max === 0 ? 0 : Math.min(Math.max(value, -max), max));
  return {
    scale: view.scale,
    x: clamp(view.x, limit(image.width, box.width)),
    y: clamp(view.y, limit(image.height, box.height)),
  };
}

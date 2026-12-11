// Math classes from three's source modules, not from "three": this module
// loads with the page, before the scene, and "three" would bring the whole
// renderer into the first-load bundle.
import type { Camera } from "three/src/cameras/Camera.js";
import type { Matrix4 } from "three/src/math/Matrix4.js";
import { Vector3 } from "three/src/math/Vector3.js";
import { canvasPixels, type PlateAlign } from "./plate";
import type { ScreenRect } from "./label-overlap";

/** A rectangle in the local plane of an object (its x and y axes), in scene units. */
export interface PlaneRect {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

const corner = new Vector3();

/**
 * The screen box, in CSS pixels from the top left of the canvas, of a flat
 * rectangle that lies in the x-y plane of an object with world matrix
 * `matrixWorld`. `null` when any corner is behind the camera, where the
 * projection does not give a box.
 */
export function projectedPlaneRect(
  matrixWorld: Matrix4,
  plane: PlaneRect,
  camera: Camera,
  size: { width: number; height: number },
): ScreenRect | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const x of [plane.left, plane.right]) {
    for (const y of [plane.bottom, plane.top]) {
      corner.set(x, y, 0).applyMatrix4(matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      // In camera space the camera looks down -z: a corner with z >= 0 is behind it.
      if (corner.z >= 0) return null;
      corner.applyMatrix4(camera.projectionMatrix);
      const pixel = canvasPixels(corner, size);
      left = Math.min(left, pixel.x);
      right = Math.max(right, pixel.x);
      top = Math.min(top, pixel.y);
      bottom = Math.max(bottom, pixel.y);
    }
  }
  return { left, top, right, bottom };
}

/**
 * The screen box of a flat Plate of `width` by `height` CSS pixels, drawn at
 * `scale` around its projected anchor (`center`) or hanging from it (`top`).
 */
export function anchoredRect(
  anchor: { x: number; y: number },
  width: number,
  height: number,
  scale = 1,
  align: PlateAlign = "center",
): ScreenRect {
  const halfWidth = (width * scale) / 2;
  const scaledHeight = height * scale;
  const top = align === "top" ? anchor.y : anchor.y - scaledHeight / 2;
  return { left: anchor.x - halfWidth, top, right: anchor.x + halfWidth, bottom: top + scaledHeight };
}

/**
 * Where a leader line from a Plate to `target` starts: the point of the
 * Plate's screen box `rect` nearest to the target, moved `gap` pixels along
 * the line, so the line leaves the side that faces its object. `null` when
 * the target is on the box or closer to it than twice the gap: there is no
 * line to draw.
 */
export function leaderOrigin(
  rect: ScreenRect,
  target: { x: number; y: number },
  gap: number,
): { x: number; y: number } | null {
  const edge = {
    x: Math.min(Math.max(target.x, rect.left), rect.right),
    y: Math.min(Math.max(target.y, rect.top), rect.bottom),
  };
  const distance = Math.hypot(target.x - edge.x, target.y - edge.y);
  if (distance <= gap * 2) return null;
  return {
    x: edge.x + ((target.x - edge.x) / distance) * gap,
    y: edge.y + ((target.y - edge.y) / distance) * gap,
  };
}

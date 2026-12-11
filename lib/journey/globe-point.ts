import { add, dot, length, normalize, reject, scale, sub, type Vec3 } from "@/lib/sky/vector";

/** A sphere in the scene, such as the Earth. */
export interface Globe {
  center: Vec3;
  radius: number;
}

/**
 * How far inside the visible edge a moved point sits, as a cosine added to
 * the edge's own. With 0.3 the point shows about 5% of the globe's on-screen
 * radius inside its outline, so a dot on it sits on the globe, not in space.
 */
export const GLOBE_EDGE_INSET = 0.3;

/**
 * The point to mark for `point`, on the surface of `globe`, seen from
 * `camera`: the point itself while it is on the face toward the camera.
 * When it is on the far side, the point on the globe's visible edge in its
 * direction, just inside the edge. So a mark never shows a hidden place on
 * the wrong part of the globe.
 */
export function visibleGlobePoint(point: Vec3, globe: Globe, camera: Vec3): Vec3 {
  const toCamera = sub(camera, globe.center);
  const distance = length(toCamera);
  if (distance <= globe.radius) return point;
  const view = scale(toCamera, 1 / distance);
  const normal = normalize(sub(point, globe.center));
  // The visible edge: where the surface normal makes this cosine with the line to the camera.
  const edgeCos = Math.min(1, globe.radius / distance + GLOBE_EDGE_INSET);
  if (dot(normal, view) >= edgeCos) return point;

  const side = reject(normal, view);
  const across = length(side) > 1e-9 ? normalize(side) : perpendicular(view);
  const edgeNormal = add(scale(view, edgeCos), scale(across, Math.sqrt(1 - edgeCos * edgeCos)));
  return add(globe.center, scale(edgeNormal, globe.radius));
}

/** Any unit vector square to `v`, for a point exactly behind the globe. */
function perpendicular(v: Vec3): Vec3 {
  const axis: Vec3 = Math.abs(v[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  return normalize(reject(axis, v));
}

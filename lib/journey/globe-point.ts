import { add, dot, length, normalize, reject, scale, sub, type Vec3 } from "@/features/sky/lib/vector";

/** A sphere in the scene, such as the Earth. */
export interface Globe {
  center: Vec3;
  radius: number;
}

/** Where a leader line ends on a globe, and whether the true point is hidden behind it. */
export interface GlobePoint {
  point: Vec3;
  /** True when the marked place is on the far side of the globe and `point` sits on the visible horizon in its direction. */
  onFarSide: boolean;
}

/**
 * The point to mark for `point`, on the surface of `globe`, seen from
 * `camera`: the exact point while it is on the visible face toward the camera.
 * When it is on the far side, the point on the globe's horizon edge in its
 * direction, with `onFarSide: true` so the caller can style it as over the
 * horizon instead of pretending a front-side spot is the place itself.
 */
export function visibleGlobePoint(point: Vec3, globe: Globe, camera: Vec3): GlobePoint {
  const toCamera = sub(camera, globe.center);
  const distance = length(toCamera);
  if (distance <= globe.radius) return { point, onFarSide: false };
  const view = scale(toCamera, 1 / distance);
  const normal = normalize(sub(point, globe.center));
  // The true horizon of the sphere: where the line of sight is tangent to the surface.
  const horizonCos = globe.radius / distance;
  if (dot(normal, view) >= horizonCos) return { point, onFarSide: false };

  const side = reject(normal, view);
  const across = length(side) > 1e-9 ? normalize(side) : perpendicular(view);
  const edgeNormal = add(scale(view, horizonCos), scale(across, Math.sqrt(1 - horizonCos * horizonCos)));
  return {
    point: add(globe.center, scale(edgeNormal, globe.radius)),
    onFarSide: true,
  };
}

/** Any unit vector square to `v`, for a point exactly behind the globe. */
function perpendicular(v: Vec3): Vec3 {
  const axis: Vec3 = Math.abs(v[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  return normalize(reject(axis, v));
}

/** A point or a direction in 3D space. */
export type Vec3 = readonly [number, number, number];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / (length(a) || 1));

/** The part of `a` at right angles to the unit vector `axis`. */
export const reject = (a: Vec3, axis: Vec3): Vec3 => sub(a, scale(axis, dot(a, axis)));

/**
 * Turns the unit vector `from` toward the unit vector `to` by `fraction` of
 * the angle between them, along the great circle (spherical interpolation).
 */
export function turnToward(from: Vec3, to: Vec3, fraction: number): Vec3 {
  const angle = angleBetween(from, to);
  if (angle < 1e-9 || fraction === 0) return from;
  // Opposite vectors have no single great circle between them, so pick one.
  let side = reject(to, from);
  if (length(side) < 1e-9) side = reject(Math.abs(from[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], from);
  const turned = angle * fraction;
  return normalize(add(scale(from, Math.cos(turned)), scale(normalize(side), Math.sin(turned))));
}

/** The angle between two vectors, in radians. */
export const angleBetween = (a: Vec3, b: Vec3) =>
  Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (length(a) * length(b) || 1))));

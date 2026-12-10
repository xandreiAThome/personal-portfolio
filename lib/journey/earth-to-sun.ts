import type { CameraPose } from "./progress";
import {
  isEarthToSunFlight,
  isHoldAt,
  piecewiseStops,
  sampleTimeline,
  type JourneyTimeline,
} from "./timeline";
import { horizonAngles, horizonDirection } from "@/lib/sky/coordinates";
import type { SceneLayout } from "@/lib/sky/layout";
import {
  add,
  cross,
  dot,
  length,
  normalize,
  reject,
  scale,
  sub,
  turnToward,
  type Vec3,
} from "@/lib/sky/vector";

/** Scene radius of the Earth globe (matches Earth in SolarSystem). */
export const EARTH_RADIUS = 0.6;
/** Camera anchor right above the Manila surface on the Earth globe. */
export const EARTH_SURFACE_POS: Vec3 = [0, EARTH_RADIUS * 1.005 + 0.006, 0];
/** Compressed Earth–Moon distance in scene units (see ADR 0002). */
export const MOON_DISTANCE = 5;
/** Enlarged Moon radius in scene units so it reads clearly during the flyby. */
export const MOON_RADIUS = 0.19;

/** A part of the 3D scene that fades in and out along the Journey. */
export type ScenePart =
  /** The stars of the Home Sky. */
  | "stars"
  /** The rest of the Home Sky: constellation lines, the Sun, the Moon, the planets and the horizon. */
  | "homeSky"
  | "earthGlobe"
  | "earthHalo"
  | "manilaMarker"
  | "moon"
  | "solarSystem"
  | "skillConstellation"
  | "nearbyStars"
  /** The objects of the Astrophotos. */
  | "deepSky"
  | "milkyWay";

const Y: Vec3 = [0, 1, 0];

/** The Moon's scene position: its true geometric direction from Manila, at a compressed distance. */
export function moonPosition(layout: SceneLayout): Vec3 {
  return scale(normalize(layout.moonDirection), MOON_DISTANCE);
}

/** Rotates `v` around unit `axis` by `angle` radians (Rodrigues' formula). */
function rotateAround(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return add(
    add(scale(v, c), scale(cross(axis, v), s)),
    scale(axis, dot(axis, v) * (1 - c)),
  );
}

/** Orthogonalizes `hint` against `forward`, returning a unit `up` vector. */
function orthogonalUp(forward: Vec3, hint: Vec3): Vec3 {
  const f = normalize(forward);
  let up = reject(hint, f);
  if (length(up) < 1e-3) up = reject([1, 0, 0], f);
  if (length(up) < 1e-3) up = reject([0, 0, 1], f);
  return normalize(up);
}

interface PoseKey {
  t: number;
  position: Vec3;
  target: Vec3;
  up: Vec3;
}

function lerpVec3(a: Vec3, b: Vec3, u: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u,
    a[2] + (b[2] - a[2]) * u,
  ];
}

/**
 * Centripetal Catmull-Rom (alpha = 0.5) on the span from p1 to p2.
 * Prevents overshoot when keypoint distances jump from Moon scale (~1 unit)
 * to Solar System scale (~120 units).
 */
function catmullRom(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const step = (a: Vec3, b: Vec3) => Math.max(Math.sqrt(length(sub(b, a))), 1e-4);
  const t0 = 0;
  const t1 = t0 + step(p0, p1);
  const t2 = t1 + step(p1, p2);
  const t3 = t2 + step(p2, p3);
  const u = t1 + (t2 - t1) * t;
  const a1 = lerpVec3(p0, p1, (u - t0) / (t1 - t0));
  const a2 = lerpVec3(p1, p2, (u - t1) / (t2 - t1));
  const a3 = lerpVec3(p2, p3, (u - t2) / (t3 - t2));
  const b1 = lerpVec3(a1, a2, (u - t0) / (t2 - t0));
  const b2 = lerpVec3(a2, a3, (u - t1) / (t3 - t1));
  return lerpVec3(b1, b2, (u - t1) / (t2 - t1));
}

/** Geodesic tangent vector at unit `from` pointing toward unit `to`, with length equal to the angle in radians. */
function logMap(from: Vec3, to: Vec3): Vec3 {
  const a = normalize(from);
  const b = normalize(to);
  const angle = Math.acos(Math.min(Math.max(dot(a, b), -1), 1));
  if (angle < 1e-5) return [0, 0, 0];
  const tangent = reject(b, a);
  const dir = length(tangent) > 1e-5 ? normalize(tangent) : orthogonalUp(a, [0, 1, 0]);
  return scale(dir, angle);
}

/** Rotates unit `origin` along its tangent vector `tangent` by `length(tangent)` radians on the unit sphere. */
function expMap(origin: Vec3, tangent: Vec3): Vec3 {
  const angle = length(tangent);
  if (angle < 1e-5) return normalize(origin);
  const a = normalize(origin);
  const axis = normalize(cross(a, tangent));
  return normalize(rotateAround(a, axis, angle));
}

/** Spherical linear interpolation on the unit sphere for `t` in `[0, 1]`. */
function slerpUnit(a: Vec3, b: Vec3, t: number): Vec3 {
  const from = normalize(a);
  const to = normalize(b);
  const angle = Math.acos(Math.min(Math.max(dot(from, to), -1), 1));
  if (angle < 1e-5) return from;
  const axis =
    Math.PI - angle < 1e-4
      ? orthogonalUp(from, [0, 1, 0])
      : normalize(cross(from, to));
  return normalize(rotateAround(from, axis, angle * t));
}

/** C1-continuous geodesic angular velocity tangent at keypoint `idx` (Catmull-Rom on S^2). */
function sphericalKeyTangent(keys: readonly PoseKey[], vecs: readonly Vec3[], idx: number): Vec3 {
  const n = keys.length;
  if (n < 2) return [0, 0, 0];
  if (idx === 0) {
    return scale(logMap(vecs[0], vecs[1]), 1 / (keys[1].t - keys[0].t || 1));
  }
  if (idx === n - 1) {
    return scale(logMap(vecs[n - 1], vecs[n - 2]), -1 / (keys[n - 1].t - keys[n - 2].t || 1));
  }
  const dtL = keys[idx].t - keys[idx - 1].t || 1;
  const dtR = keys[idx + 1].t - keys[idx].t || 1;
  const vL = scale(logMap(vecs[idx], vecs[idx - 1]), -1 / dtL);
  const vR = scale(logMap(vecs[idx], vecs[idx + 1]), 1 / dtR);
  // Duration-weighted Catmull-Rom tangent keeps left/right velocities strictly C1-equal
  // without letting a short neighboring span dominate a wide turn.
  return scale(add(scale(vL, dtL), scale(vR, dtR)), 1 / (dtL + dtR));
}

/**
 * Evaluates a C1-smooth cubic spherical Bezier segment (De Casteljau on S^2)
 * with no extrapolation outside `[0, 1]`, guaranteeing unit length, exact
 * endpoints, continuous angular velocity across internal keypoints, and bounded speed.
 */
function cubicSphere(p0: Vec3, m0: Vec3, p3: Vec3, m1: Vec3, t: number, h: number): Vec3 {
  const p1 = expMap(p0, scale(m0, h / 3));
  const p2 = expMap(p3, scale(m1, -h / 3));
  const q0 = slerpUnit(p0, p1, t);
  const q1 = slerpUnit(p1, p2, t);
  const q2 = slerpUnit(p2, p3, t);
  const r0 = slerpUnit(q0, q1, t);
  const r1 = slerpUnit(q1, q2, t);
  return slerpUnit(r0, r1, t);
}

interface PreparedKeys {
  readonly keys: readonly PoseKey[];
  readonly dirs: readonly Vec3[];
  readonly dirTangents: readonly Vec3[];
  readonly ups: readonly Vec3[];
  readonly upTangents: readonly Vec3[];
}

function prepareKeys(keys: readonly PoseKey[]): PreparedKeys {
  const dirs = keys.map((k) => normalize(sub(k.target, k.position)));
  const ups = keys.map((k) => normalize(k.up));
  const dirTangents = keys.map((_, idx) => sphericalKeyTangent(keys, dirs, idx));
  const upTangents = keys.map((_, idx) => sphericalKeyTangent(keys, ups, idx));
  return { keys, dirs, dirTangents, ups, upTangents };
}

/** Interpolates a camera pose along sorted `PoseKey`s with smooth continuous turning and exact endpoints. */
function interpolateKeys(prepared: PreparedKeys, s: number): CameraPose {
  const { keys, dirs, dirTangents, ups, upTangents } = prepared;
  const clamped = Math.min(Math.max(s, 0), 1);
  if (clamped <= keys[0].t) {
    const k = keys[0];
    const dir = dirs[0];
    return { position: k.position, target: add(k.position, dir), up: orthogonalUp(dir, ups[0]) };
  }
  const lastIdx = keys.length - 1;
  const last = keys[lastIdx];
  if (clamped >= last.t) {
    const dir = dirs[lastIdx];
    return { position: last.position, target: add(last.position, dir), up: orthogonalUp(dir, ups[lastIdx]) };
  }

  let i = 0;
  while (i < keys.length - 2 && clamped > keys[i + 1].t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const h = b.t - a.t || 1;
  const t = (clamped - a.t) / h;

  const k0 = keys[i - 1] ?? a;
  const k3 = keys[i + 2] ?? b;
  const position = catmullRom(k0.position, a.position, b.position, k3.position, t);

  const dir = cubicSphere(dirs[i], dirTangents[i], dirs[i + 1], dirTangents[i + 1], t, h);
  const rawUp = cubicSphere(ups[i], upTangents[i], ups[i + 1], upTangents[i + 1], t, h);
  const up = orthogonalUp(dir, rawUp);

  return { position, target: add(position, dir), up };
}

export interface EarthToSunPath {
  /** Camera pose during the Hero Hold (`t` in `[0, 1]`). */
  heroHoldPose: (t: number) => CameraPose;
  /** Camera pose during Flight 1 (`home -> about`, `t` in `[0, 1]`). */
  flightPose: (t: number) => CameraPose;
  /** Camera pose during the About Hold (`t` in `[0, 1]`). */
  aboutHoldPose: (t: number) => CameraPose;
  /** Evaluates the pose for any scroll position inside the Hero -> About stretch. */
  poseAt: (timeline: JourneyTimeline, scrollScreens: number) => CameraPose;
}

/**
 * Builds the Hero Hold, Earth-to-Solar-System Flight, and About Hold camera
 * paths for `layout`. Endpoints match strictly across every Hold/Flight
 * boundary and hand off seamlessly to `layout.poses.about`.
 */
export function earthToSunPath(layout: SceneLayout): EarthToSunPath {
  const surface = EARTH_SURFACE_POS;
  const az = horizonAngles(layout.poses.home.target).azimuth;
  const homeDir = normalize(layout.poses.home.target);
  const moon = moonPosition(layout);
  const moonDir = normalize(moon);
  const sun = layout.sun.position;
  const about = layout.poses.about;
  const ecl = normalize(about.up);

  const heroStartPos = surface;
  const heroEndPos = add(surface, [0, 0.008, 0]);
  const heroStartDir = horizonDirection(17, az);
  const heroEndDir = horizonDirection(15, az + 4);

  const heroKeys: PoseKey[] = [
    { t: 0, position: heroStartPos, target: add(heroStartPos, heroStartDir), up: Y },
    { t: 1, position: heroEndPos, target: add(heroEndPos, heroEndDir), up: Y },
  ];

  // About Hold: starts framed on Sun + About Plate, drifts monotonically to
  // `layout.poses.about` where the Skill Constellation also sits clearly in view.
  const aboutOffset = sub(about.position, sun);
  const aboutStartPos = add(sun, scale(rotateAround(aboutOffset, ecl, -0.16), 1.1));
  const aboutMidPos = add(sun, scale(rotateAround(aboutOffset, ecl, -0.07), 1.04));
  const aboutForwardEnd = normalize(sub(about.target, about.position));
  const aboutRight = normalize(cross(aboutForwardEnd, ecl));
  const aboutStartTarget = sub(sun, scale(aboutRight, 10));
  const aboutMidTarget = sub(sun, scale(aboutRight, 4));
  const aboutEndUp = orthogonalUp(aboutForwardEnd, ecl);

  const aboutKeys: PoseKey[] = [
    { t: 0, position: aboutStartPos, target: aboutStartTarget, up: ecl },
    { t: 0.5, position: aboutMidPos, target: aboutMidTarget, up: ecl },
    { t: 1, position: about.position, target: about.target, up: aboutEndUp },
  ];

  // Flight 1 keypoints: Manila -> edge of atmosphere -> Earth orbit -> long Moon pass -> Solar System.
  const orbitDir = turnToward(Y, moonDir, 0.42);
  const orbitAround = (angle: number, r: number) => scale(rotateAround(orbitDir, ecl, angle), r);
  const orbit1 = orbitAround(-0.48, 2.05);
  const orbit2 = orbitAround(0.35, 2.65);

  // Approach the Moon from its sunlit side so its maria and phase always read clearly.
  const side = normalize(cross(moonDir, ecl));
  const sunFromMoon = normalize(sub(sun, moon));
  const moonApproach = add(
    moon,
    scale(normalize(add(scale(sunFromMoon, 0.45), scale(side, 0.89))), 1.18),
  );
  const moonClosest = add(
    moon,
    scale(normalize(add(scale(sunFromMoon, 0.72), scale(side, 0.69))), 0.76),
  );
  const moonExit = add(
    add(moon, scale(normalize(add(scale(sunFromMoon, 0.92), scale(side, 0.38))), 1.38)),
    scale(ecl, 0.28),
  );
  const pastMoonTarget = scale(moon, 0.48);
  const outbound = add(scale(sun, 0.35), scale(sub(aboutStartPos, sun), 0.48));

  const preparedHero = prepareKeys(heroKeys);
  const preparedAbout = prepareKeys(aboutKeys);
  const heroEnd = interpolateKeys(preparedHero, 1);
  const aboutStart = interpolateKeys(preparedAbout, 0);

  const flightKeys: PoseKey[] = [
    { t: 0, position: heroEnd.position, target: heroEnd.target, up: heroEnd.up },
    {
      t: 0.14,
      position: add(scale(Y, EARTH_RADIUS + 0.14), scale(homeDir, 0.05)),
      target: add(surface, horizonDirection(-27, az + 10)),
      up: Y,
    },
    {
      t: 0.28,
      position: orbit1,
      target: [0, 0, 0],
      up: orthogonalUp(scale(orbit1, -1), ecl),
    },
    {
      t: 0.39,
      position: orbit2,
      target: scale(moonDir, 0.65),
      up: orthogonalUp(sub(scale(moonDir, 0.65), orbit2), ecl),
    },
    { t: 0.5, position: moonApproach, target: moon, up: ecl },
    { t: 0.56, position: moonClosest, target: moon, up: ecl },
    { t: 0.64, position: moonExit, target: pastMoonTarget, up: ecl },
    { t: 0.78, position: outbound, target: sun, up: ecl },
    { t: 1, position: aboutStart.position, target: aboutStart.target, up: aboutStart.up },
  ];
  const preparedFlight = prepareKeys(flightKeys);

  const heroHoldPose = (t: number) => interpolateKeys(preparedHero, t);
  const flightPose = (t: number) => interpolateKeys(preparedFlight, t);
  const aboutHoldPose = (t: number) => interpolateKeys(preparedAbout, t);

  const poseAt = (timeline: JourneyTimeline, scrollScreens: number): CameraPose => {
    const sample = sampleTimeline(timeline, scrollScreens);
    if (isHoldAt(sample, "home")) {
      return heroHoldPose(sample.t);
    }
    if (isEarthToSunFlight(sample)) {
      return flightPose(sample.t);
    }
    if (isHoldAt(sample, "about")) {
      return aboutHoldPose(sample.t);
    }
    return aboutHoldPose(1);
  };

  return { heroHoldPose, flightPose, aboutHoldPose, poseAt };
}

/**
 * Visibility weights (`0..1`) of scene parts across the Hero -> About stretch.
 * At the end of the About Hold, weights match `VISIBILITY.about` in `fade.tsx`.
 */
export function earthToSunVisibility(
  part: ScenePart,
  timeline: JourneyTimeline,
  scrollScreens: number,
): number {
  const sample = sampleTimeline(timeline, scrollScreens);
  const { t } = sample;

  if (isHoldAt(sample, "home")) {
    switch (part) {
      case "stars":
      case "homeSky":
        return 1;
      default:
        return 0;
    }
  }

  if (isEarthToSunFlight(sample)) {
    switch (part) {
      case "stars":
        return piecewiseStops(t, [[0, 1], [0.85, 0.72], [1, 0.55]]);
      case "homeSky":
        return piecewiseStops(t, [[0, 1], [0.06, 0.6], [0.14, 0]]);
      case "earthGlobe":
        return piecewiseStops(t, [[0.01, 0], [0.08, 1], [0.82, 1], [0.92, 0]]);
      case "earthHalo":
        return piecewiseStops(t, [[0.02, 0], [0.08, 0.85], [0.14, 1], [0.82, 1], [0.92, 0]]);
      case "manilaMarker":
        return piecewiseStops(t, [[0.08, 0], [0.15, 1], [0.42, 1], [0.5, 0]]);
      case "moon":
        return piecewiseStops(t, [[0.14, 0], [0.24, 1], [0.84, 1], [0.94, 0]]);
      case "solarSystem":
        return piecewiseStops(t, [[0.66, 0], [0.78, 0.65], [0.92, 1]]);
      case "skillConstellation":
        return piecewiseStops(t, [[0.86, 0], [0.98, 1]]);
      case "nearbyStars":
        return piecewiseStops(t, [[0.9, 0], [1, 0.15]]);
      default:
        return 0;
    }
  }

  if (isHoldAt(sample, "about")) {
    switch (part) {
      case "stars":
        return 0.55;
      case "solarSystem":
      case "skillConstellation":
        return 1;
      case "nearbyStars":
        return 0.15;
      default:
        return 0;
    }
  }

  return 0;
}

import type { Globe } from "./globe-point";
import type { CameraPose } from "./progress";
import {
  isAboutHold,
  isAboutToSkillsFlight,
  isHoldAt,
  isHomeToAboutFlight,
  isSkillsHold,
  piecewiseStops,
  ramp,
  sampleTimeline,
  type JourneyTimeline,
  type TimelineSample,
} from "./timeline";
import { horizonAngles, horizonDirection } from "@/features/sky/lib/coordinates";
import type { SceneLayout } from "@/features/sky/lib/layout";
import {
  add,
  cross,
  dot,
  length,
  normalize,
  reject,
  scale,
  sub,
  type Vec3,
} from "@/features/sky/lib/vector";

/** Scene radius of the Earth globe (matches Earth in SolarSystem). */
export const EARTH_RADIUS = 0.6;
/** The Earth globe as the scene draws it: its map sits just above `EARTH_RADIUS`, with Manila at +y. */
export const EARTH_GLOBE: Globe = { center: [0, 0, 0], radius: EARTH_RADIUS * 1.005 };
/** Manila on the surface of the Earth globe. */
export const MANILA_ON_GLOBE: Vec3 = [0, EARTH_GLOBE.radius, 0];
/** Camera anchor right above the Manila surface on the Earth globe. */
export const EARTH_SURFACE_POS: Vec3 = [0, EARTH_RADIUS * 1.005 + 0.006, 0];
/** Compressed Earth–Moon distance in scene units (see ADR 0002). */
export const MOON_DISTANCE = 5;
/** Enlarged Moon radius in scene units so it reads clearly from Earth orbit and during the flyby. */
export const MOON_RADIUS = 0.19;

/** Left yaw applied on desktop (`>= 768px`) in Earth orbit so Earth + Moon sit right and About sits left. */
const ABOUT_DESKTOP_YAW = 0.34;
/** Downward pitch applied on mobile (`< 768px`) in Earth orbit so Earth + Moon sit cleanly above the bottom caption. */
const ABOUT_MOBILE_PITCH = -0.11;

/** A part of the 3D scene that fades in and out along the Journey. */
export type ScenePart =
  /** The stars of the Home Sky. */
  | "stars"
  /** The rest of the Home Sky: constellation lines, the Sun, the Moon and the planets. */
  | "homeSky"
  /** The faint haze along the horizon of the Home Sky, which grows during the Arrival. */
  | "horizonHaze"
  /** The low night silhouette of Manila along the horizon of the Home Sky. */
  | "skyline"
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
export function orthogonalUp(forward: Vec3, hint: Vec3): Vec3 {
  const f = normalize(forward);
  let up = reject(hint, f);
  if (length(up) < 1e-3) up = reject([1, 0, 0], f);
  if (length(up) < 1e-3) up = reject([0, 0, 1], f);
  return normalize(up);
}

function smoothstep(x: number): number {
  const c = Math.min(Math.max(x, 0), 1);
  return c * c * (3 - 2 * c);
}

/**
 * Weight (`0..1`) of the Earth-orbit About viewport framing adjustment:
 * ramps smoothly in during the second half of `flight-home-to-about`, stays at
 * `1` throughout `hold-about`, and eases back to `0` leaving Earth orbit.
 */
export function aboutFramingWeight(sample: TimelineSample): number {
  if (isAboutHold(sample)) return 1;
  if (isHomeToAboutFlight(sample)) return smoothstep(ramp(sample.t, 0.35, 1));
  if (isAboutToSkillsFlight(sample)) return 1 - smoothstep(ramp(sample.t, 0, 0.35));
  return 0;
}

/**
 * Applies viewport-appropriate framing around the Earth-orbit About Hold:
 * - Desktop (`!isNarrow`): pans gently left so curved Earth + sunlit Moon
 *   sit on the right while the 3D About heading and About Plate sit in open
 *   starfield on the left.
 * - Mobile (`isNarrow`): pitches slightly down so Earth + Moon float in the
 *   upper-middle sky above the fixed bottom About caption box.
 */
export function applyAboutViewportFraming(
  pose: CameraPose,
  weight: number,
  isNarrow: boolean,
): CameraPose {
  const w = Math.min(Math.max(weight, 0), 1);
  if (w <= 1e-5) return pose;

  const forward = normalize(sub(pose.target, pose.position));
  const up = orthogonalUp(forward, pose.up);
  const right = normalize(cross(forward, up));

  if (!isNarrow) {
    const rotatedForward = rotateAround(forward, up, ABOUT_DESKTOP_YAW * w);
    return {
      position: pose.position,
      target: add(pose.position, rotatedForward),
      up,
    };
  }

  const pitch = ABOUT_MOBILE_PITCH * w;
  const pitchedForward = rotateAround(forward, right, pitch);
  const pitchedUp = orthogonalUp(pitchedForward, rotateAround(up, right, pitch));
  return {
    position: pose.position,
    target: add(pose.position, pitchedForward),
    up: pitchedUp,
  };
}

export interface PoseKey {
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

/**
 * Sweeps unit direction `from` smoothly to `to` around `upAxis` (interpolating
 * azimuth in the plane perpendicular to `upAxis` and elevation separately),
 * keeping camera roll minimal and avoiding pole-crossing flips on wide turns.
 */
function eclipticSweep(from: Vec3, to: Vec3, upAxis: Vec3, t: number): Vec3 {
  const f = normalize(from);
  const g = normalize(to);
  const up = normalize(upAxis);
  const fProj = reject(f, up);
  const gProj = reject(g, up);
  if (length(fProj) < 1e-4 || length(gProj) < 1e-4) {
    return slerpUnit(f, g, t);
  }
  const fElev = Math.asin(Math.min(Math.max(dot(f, up), -1), 1));
  const gElev = Math.asin(Math.min(Math.max(dot(g, up), -1), 1));
  const fH = normalize(fProj);
  const gH = normalize(gProj);
  const dAz = Math.atan2(dot(cross(fH, gH), up), Math.min(Math.max(dot(fH, gH), -1), 1));
  const hDir = normalize(rotateAround(fH, up, dAz * t));
  const elev = fElev + (gElev - fElev) * t;
  return normalize(add(scale(hDir, Math.cos(elev)), scale(up, Math.sin(elev))));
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

export interface PreparedKeys {
  readonly keys: readonly PoseKey[];
  readonly dirs: readonly Vec3[];
  readonly dirTangents: readonly Vec3[];
  readonly ups: readonly Vec3[];
  readonly upTangents: readonly Vec3[];
}

export function prepareKeys(keys: readonly PoseKey[]): PreparedKeys {
  const dirs = keys.map((k) => normalize(sub(k.target, k.position)));
  const ups = keys.map((k) => normalize(k.up));
  const dirTangents = keys.map((_, idx) => sphericalKeyTangent(keys, dirs, idx));
  const upTangents = keys.map((_, idx) => sphericalKeyTangent(keys, ups, idx));
  return { keys, dirs, dirTangents, ups, upTangents };
}

/** Interpolates a camera pose along sorted `PoseKey`s with smooth continuous turning and exact endpoints. */
export function interpolateKeys(prepared: PreparedKeys, s: number): CameraPose {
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
  /** Camera pose during `flight-home-to-about`: Manila ground -> Earth orbit (`t` in `[0, 1]`). */
  orbitFlightPose: (t: number) => CameraPose;
  /** Camera pose during `hold-about` in Earth orbit (`t` in `[0, 1]`). */
  aboutHoldPose: (t: number) => CameraPose;
  /** Camera pose during `flight-about-to-skills`: Earth orbit -> sunlit Moon flyby -> Solar System (`t` in `[0, 1]`). */
  moonToSunFlightPose: (t: number) => CameraPose;
  /** Camera pose during `hold-skills` in the Solar System (`t` in `[0, 1]`). */
  skillsHoldPose: (t: number) => CameraPose;
  /** Evaluates the pose for any scroll position inside the anchored Hero -> About -> Skills stretch. */
  poseAt: (timeline: JourneyTimeline, scrollScreens: number) => CameraPose;
}

/**
 * Builds the Hero Hold, Manila-to-Earth-orbit Flight, Earth-orbit About Hold,
 * Moon-flyby Flight, and Solar System Skill Constellation Hold camera paths
 * for `layout`. Endpoints match strictly across every Hold/Flight boundary and
 * hand off seamlessly to `layout.poses.about`.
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

  // 1. Hero Hold (Manila surface)
  const heroStartPos = surface;
  const heroEndPos = add(surface, [0, 0.008, 0]);
  const heroStartDir = horizonDirection(17, az);
  const heroEndDir = horizonDirection(15, az + 4);
  const heroKeys: PoseKey[] = [
    { t: 0, position: heroStartPos, target: add(heroStartPos, heroStartDir), up: Y },
    { t: 1, position: heroEndPos, target: add(heroEndPos, heroEndDir), up: Y },
  ];

  // 2. Earth-orbit About Hold in an orthonormal frame derived from `moonDir`.
  // Opposite the Moon (`-moonDir`) with clean `+orbitRight` and `+orbitUp` offsets
  // guarantees the camera-to-Moon sightline clears Earth + atmosphere halo on every date.
  const orbitUp = orthogonalUp(moonDir, ecl);
  const orbitRight = normalize(cross(moonDir, orbitUp));
  const orbitPoint = (back: number, right: number, up: number): Vec3 =>
    add(add(scale(moonDir, -back), scale(orbitRight, right)), scale(orbitUp, up));

  const aboutOrbitStartPos = orbitPoint(3.15, 1.05, 1.35);
  const aboutOrbitEndPos = orbitPoint(3.10, 1.18, 1.30);

  const orbitAimTarget = (pos: Vec3): Vec3 => {
    const toEarth = normalize(scale(pos, -1));
    const toMoon = normalize(sub(moon, pos));
    // Aim just slightly past Earth toward the Moon so both sit cleanly framed together.
    const dir = normalize(add(scale(toEarth, 0.8), scale(toMoon, 0.2)));
    return add(pos, dir);
  };

  const aboutOrbitStartTarget = orbitAimTarget(aboutOrbitStartPos);
  const aboutOrbitEndTarget = orbitAimTarget(aboutOrbitEndPos);
  const aboutKeys: PoseKey[] = [
    {
      t: 0,
      position: aboutOrbitStartPos,
      target: aboutOrbitStartTarget,
      up: orthogonalUp(sub(aboutOrbitStartTarget, aboutOrbitStartPos), orbitUp),
    },
    {
      t: 1,
      position: aboutOrbitEndPos,
      target: aboutOrbitEndTarget,
      up: orthogonalUp(sub(aboutOrbitEndTarget, aboutOrbitEndPos), orbitUp),
    },
  ];

  // 3. Skill Constellation Hold in the Solar System: drifts gently into exact `layout.poses.about`.
  const aboutOffset = sub(about.position, sun);
  const skillsStartPos = add(sun, scale(rotateAround(aboutOffset, ecl, -0.08), 1.04));
  const skillsMidPos = add(sun, scale(rotateAround(aboutOffset, ecl, -0.04), 1.02));
  const skillsForwardEnd = normalize(sub(about.target, about.position));
  const skillsEndUp = orthogonalUp(skillsForwardEnd, ecl);

  const skillsKeys: PoseKey[] = [
    { t: 0, position: skillsStartPos, target: about.target, up: ecl },
    { t: 0.5, position: skillsMidPos, target: about.target, up: ecl },
    { t: 1, position: about.position, target: about.target, up: skillsEndUp },
  ];

  const preparedHero = prepareKeys(heroKeys);
  const preparedAbout = prepareKeys(aboutKeys);
  const preparedSkills = prepareKeys(skillsKeys);
  const heroEnd = interpolateKeys(preparedHero, 1);
  const aboutStart = interpolateKeys(preparedAbout, 0);
  const aboutEnd = interpolateKeys(preparedAbout, 1);
  const skillsStart = interpolateKeys(preparedSkills, 0);

  // 4. Flight 1 (`flight-home-to-about`): Manila -> edge of atmosphere -> Earth orbit.
  // Use a spherical arc around Earth so the climb never clips Earth even when `aboutStart` is below Manila's horizon.
  const atmoPos = add(scale(Y, EARTH_RADIUS + 0.14), scale(homeDir, 0.05));
  const orbitArcDir = slerpUnit(Y, normalize(aboutStart.position), 0.52);
  const orbitMidPos = scale(orbitArcDir, 2.25);

  const orbitFlightKeys: PoseKey[] = [
    { t: 0, position: heroEnd.position, target: heroEnd.target, up: heroEnd.up },
    {
      t: 0.3,
      position: atmoPos,
      target: add(surface, horizonDirection(-27, az + 10)),
      up: Y,
    },
    {
      t: 0.65,
      position: orbitMidPos,
      target: [0, 0, 0],
      up: orthogonalUp(scale(orbitMidPos, -1), orbitUp),
    },
    { t: 1, position: aboutStart.position, target: aboutStart.target, up: aboutStart.up },
  ];

  // 5. Flight 2 (`flight-about-to-skills`): Earth orbit -> close Moon flyby -> Solar System.
  // Glide past the Moon along the approach flank (+orbitRight, +orbitUp) rather than
  // wrapping behind it, then sweep the gaze smoothly along a level ecliptic arc straight
  // into `skillsStart` so total turning stays close to the geodesic minimum with minimal roll.
  const leaveOrbit = add(
    add(scale(moonDir, 1.4), scale(orbitRight, 1.1)),
    scale(orbitUp, 0.95),
  );
  const moonApproach = add(
    moon,
    add(scale(moonDir, -1.25), add(scale(orbitRight, 0.45), scale(orbitUp, 0.34))),
  );
  const moonClosest = add(
    moon,
    add(scale(moonDir, -0.78), add(scale(orbitRight, 0.40), scale(orbitUp, 0.20))),
  );
  const moonExit = add(
    moon,
    add(scale(moonDir, 0.30), add(scale(orbitRight, 1.05), scale(orbitUp, 0.72))),
  );
  // Pull smoothly out toward `skillsStart` above the ecliptic so Earth always stays well clear.
  const outbound = add(
    add(scale(moonExit, 0.56), scale(skillsStart.position, 0.44)),
    scale(ecl, 4.0),
  );

  const skillsStartDir = normalize(sub(skillsStart.target, skillsStart.position));
  const leaveLookDir = normalize(sub(moon, leaveOrbit));
  const approachLookDir = normalize(sub(moon, moonApproach));
  const closestLookDir = eclipticSweep(approachLookDir, skillsStartDir, ecl, 0.1);
  const exitLookDir = eclipticSweep(approachLookDir, skillsStartDir, ecl, 0.36);
  const outboundLookDir = eclipticSweep(approachLookDir, skillsStartDir, ecl, 0.74);

  const moonFlightKeys: PoseKey[] = [
    { t: 0, position: aboutEnd.position, target: aboutEnd.target, up: aboutEnd.up },
    { t: 0.16, position: leaveOrbit, target: add(leaveOrbit, leaveLookDir), up: ecl },
    { t: 0.28, position: moonApproach, target: add(moonApproach, approachLookDir), up: ecl },
    { t: 0.38, position: moonClosest, target: add(moonClosest, closestLookDir), up: ecl },
    { t: 0.48, position: moonExit, target: add(moonExit, exitLookDir), up: ecl },
    { t: 0.68, position: outbound, target: add(outbound, outboundLookDir), up: ecl },
    { t: 1, position: skillsStart.position, target: skillsStart.target, up: skillsStart.up },
  ];

  const preparedOrbitFlight = prepareKeys(orbitFlightKeys);
  const preparedMoonFlight = prepareKeys(moonFlightKeys);

  const heroHoldPose = (t: number) => interpolateKeys(preparedHero, t);
  const orbitFlightPose = (t: number) => interpolateKeys(preparedOrbitFlight, t);
  const aboutHoldPose = (t: number) => interpolateKeys(preparedAbout, t);
  const moonToSunFlightPose = (t: number) => interpolateKeys(preparedMoonFlight, t);
  const skillsHoldPose = (t: number) => interpolateKeys(preparedSkills, t);

  const poseAt = (timeline: JourneyTimeline, scrollScreens: number): CameraPose => {
    const sample = sampleTimeline(timeline, scrollScreens);
    if (isHoldAt(sample, "home")) return heroHoldPose(sample.t);
    if (isHomeToAboutFlight(sample)) return orbitFlightPose(sample.t);
    if (isAboutHold(sample)) return aboutHoldPose(sample.t);
    if (isAboutToSkillsFlight(sample)) return moonToSunFlightPose(sample.t);
    if (isSkillsHold(sample)) return skillsHoldPose(sample.t);
    return skillsHoldPose(1);
  };

  return {
    heroHoldPose,
    orbitFlightPose,
    aboutHoldPose,
    moonToSunFlightPose,
    skillsHoldPose,
    poseAt,
  };
}

/**
 * Visibility weights (`0..1`) of scene parts across the anchored stretch
 * (`hold-home` -> `flight-home-to-about` -> `hold-about` -> `flight-about-to-skills` -> `hold-skills`).
 * During `hold-skills`, weights match `VISIBILITY.about` in `fade.tsx`.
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
      case "horizonHaze":
      case "skyline":
        return 1;
      default:
        return 0;
    }
  }

  if (isHomeToAboutFlight(sample)) {
    switch (part) {
      case "stars":
        return piecewiseStops(t, [[0, 1], [1, 0.85]]);
      case "homeSky":
      case "horizonHaze":
      case "skyline":
        return piecewiseStops(t, [[0, 1], [0.1, 0.6], [0.24, 0]]);
      case "earthGlobe":
        return piecewiseStops(t, [[0.02, 0], [0.18, 1], [1, 1]]);
      case "earthHalo":
        return piecewiseStops(t, [[0.04, 0], [0.22, 1], [1, 1]]);
      case "manilaMarker":
        return piecewiseStops(t, [[0.14, 0], [0.28, 1], [1, 1]]);
      case "moon":
        return piecewiseStops(t, [[0.24, 0], [0.46, 1], [1, 1]]);
      default:
        return 0;
    }
  }

  if (isAboutHold(sample)) {
    switch (part) {
      case "stars":
        return 0.85;
      case "earthGlobe":
      case "earthHalo":
      case "manilaMarker":
      case "moon":
        return 1;
      default:
        return 0;
    }
  }

  if (isAboutToSkillsFlight(sample)) {
    switch (part) {
      case "stars":
        return piecewiseStops(t, [[0, 0.85], [0.58, 0.72], [1, 0.55]]);
      case "earthGlobe":
        return piecewiseStops(t, [[0, 1], [0.62, 1], [0.78, 0]]);
      case "earthHalo":
        return piecewiseStops(t, [[0, 1], [0.62, 1], [0.78, 0]]);
      case "manilaMarker":
        return piecewiseStops(t, [[0, 1], [0.12, 1], [0.26, 0]]);
      case "moon":
        return piecewiseStops(t, [[0, 1], [0.66, 1], [0.82, 0]]);
      case "solarSystem":
        return piecewiseStops(t, [[0.52, 0], [0.72, 0.72], [0.88, 1]]);
      case "skillConstellation":
        return piecewiseStops(t, [[0.76, 0], [0.96, 1]]);
      case "nearbyStars":
        return piecewiseStops(t, [[0.84, 0], [1, 0.15]]);
      default:
        return 0;
    }
  }

  if (isSkillsHold(sample)) {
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

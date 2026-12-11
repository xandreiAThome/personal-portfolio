/** Maximum angular height of the tallest Skyline towers above the horizon, in degrees. */
export const SKYLINE_MAX_HEIGHT_DEG = 3;

/** Open-water azimuth span of Manila Bay seen from Ermita, in degrees clockwise from north. */
export const MANILA_BAY_RANGE = { start: 200, end: 320 } as const;

/** Fixed seed for the Manila Skyline so every visit sees the same silhouette. */
export const DEFAULT_SKYLINE_SEED = 145995;

/** Building density and tallest possible roofline at one azimuth around the horizon. */
export interface SkylineProfile {
  /** Relative building density, from 0 (open water) to 1 (dense business district). */
  density: number;
  /** Tallest building height at this direction, in degrees above the horizon (0 to 3). */
  maxHeightDeg: number;
}

/** One silhouette block along the horizon, in angular coordinates from Ermita. */
export interface SkylineBuilding {
  /** Center azimuth clockwise from north, in degrees `[0, 360)`. */
  azimuthDeg: number;
  /** Angular width along the horizon, in degrees. */
  widthDeg: number;
  /** Angular height above the horizon, in degrees `(0, 3]`. */
  heightDeg: number;
}

/** One lit window point on a building face of the Skyline. */
export interface SkylineWindow {
  /** Azimuth clockwise from north, in degrees `[0, 360)`. */
  azimuthDeg: number;
  /** Altitude above the horizon, in degrees `(0, 3)`. */
  altitudeDeg: number;
  /** Relative warm luminance of this window, in `(0, 1]`. */
  brightness: number;
}

interface SkylineCluster {
  /** Direction from Ermita, in degrees clockwise from north. */
  azimuthDeg: number;
  /** Angular spread (Gaussian sigma), in degrees. */
  spreadDeg: number;
  /** Peak roofline height, in degrees above the horizon. */
  heightDeg: number;
  /** Peak building density, from 0 to 1. */
  density: number;
}

/**
 * Major Metro Manila skyline clusters by rough true direction from Ermita (ADR 0002):
 * Makati (~140°) and BGC (~128°) are the tallest and densest; Ortigas (~100°)
 * forms a smaller mid-tall cluster; elsewhere is low-to-mid-rise urban fabric.
 */
const CLUSTERS: readonly SkylineCluster[] = [
  { azimuthDeg: 140, spreadDeg: 10, heightDeg: 3.0, density: 0.96 }, // Makati
  { azimuthDeg: 128, spreadDeg: 7.5, heightDeg: 2.85, density: 0.92 }, // BGC
  { azimuthDeg: 100, spreadDeg: 7, heightDeg: 1.85, density: 0.72 }, // Ortigas
  { azimuthDeg: 350, spreadDeg: 12, heightDeg: 1.3, density: 0.6 }, // Binondo / north Manila
];

const BASE_HEIGHT_DEG = 0.9;
const BASE_DENSITY = 0.5;
const SHORE_TAPER_DEG = 6;
const GLOW_EDGE_TAPER_DEG = 10;

function normalizeAzimuth(azimuthDeg: number): number {
  return ((azimuthDeg % 360) + 360) % 360;
}

function angularDistanceDeg(a: number, b: number): number {
  const diff = Math.abs(normalizeAzimuth(a) - normalizeAzimuth(b));
  return diff > 180 ? 360 - diff : diff;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * The density and largest height of the Manila Skyline at `azimuthDeg`
 * (degrees clockwise from north). Open water over Manila Bay returns zero.
 */
export function skylineProfile(azimuthDeg: number): SkylineProfile {
  const az = normalizeAzimuth(azimuthDeg);
  if (az >= MANILA_BAY_RANGE.start && az <= MANILA_BAY_RANGE.end) {
    return { density: 0, maxHeightDeg: 0 };
  }

  let heightDeg = BASE_HEIGHT_DEG;
  let density = BASE_DENSITY;
  for (const cluster of CLUSTERS) {
    const dist = angularDistanceDeg(az, cluster.azimuthDeg);
    const weight = Math.exp(-0.5 * (dist / cluster.spreadDeg) ** 2);
    heightDeg = Math.max(heightDeg, BASE_HEIGHT_DEG + (cluster.heightDeg - BASE_HEIGHT_DEG) * weight);
    density = Math.max(density, BASE_DENSITY + (cluster.density - BASE_DENSITY) * weight);
  }

  // Taper gently down to the shoreline right next to Manila Bay.
  const distToBay = Math.min(
    angularDistanceDeg(az, MANILA_BAY_RANGE.start),
    angularDistanceDeg(az, MANILA_BAY_RANGE.end),
  );
  if (distToBay < SHORE_TAPER_DEG) {
    const shoreFactor = 0.55 + 0.45 * (distToBay / SHORE_TAPER_DEG);
    heightDeg *= shoreFactor;
    density *= shoreFactor;
  }

  return {
    density: clamp(density, 0, 1),
    maxHeightDeg: clamp(heightDeg, 0, SKYLINE_MAX_HEIGHT_DEG),
  };
}

/**
 * Relative strength (`0..1`) of warm rooftop light-pollution glow at
 * `azimuthDeg`. Strictly zero over Manila Bay and smoothly tapered approaching
 * the bay shoreline.
 */
export function skylineGlowStrength(azimuthDeg: number): number {
  const az = normalizeAzimuth(azimuthDeg);
  const profile = skylineProfile(az);
  if (profile.density <= 0) return 0;
  const distToBay = Math.min(
    angularDistanceDeg(az, MANILA_BAY_RANGE.start),
    angularDistanceDeg(az, MANILA_BAY_RANGE.end),
  );
  const edgeTaper = clamp(distToBay / GLOW_EDGE_TAPER_DEG, 0, 1);
  return (0.45 + 0.55 * profile.density) * edgeTaper;
}

/** Deterministic 32-bit PRNG (Mulberry32) yielding values in `[0, 1)`. */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomRange(rand: () => number, min: number, max: number): number {
  return min + (max - min) * rand();
}

/**
 * Generates the deterministic building silhouettes around the Manila horizon
 * from `skylineProfile`. No buildings are placed over Manila Bay, and no
 * building exceeds `SKYLINE_MAX_HEIGHT_DEG`.
 */
export function generateSkyline(seed: number = DEFAULT_SKYLINE_SEED): SkylineBuilding[] {
  const rand = createRng(seed);
  const buildings: SkylineBuilding[] = [];

  // Two continuous land spans around the horizon, leaving [200°, 320°] open for Manila Bay.
  const landSpans: readonly [start: number, end: number][] = [
    [0, MANILA_BAY_RANGE.start],
    [MANILA_BAY_RANGE.end, 360],
  ];

  const pushBuilding = (spanStart: number, spanEnd: number, center: number, width: number, height: number) => {
    const half = width / 2;
    const minCenter = spanStart === MANILA_BAY_RANGE.end ? spanStart + half + 1e-4 : spanStart;
    const maxCenter = spanEnd === MANILA_BAY_RANGE.start ? spanEnd - half - 1e-4 : spanEnd;
    if (minCenter >= maxCenter) return;
    const clampedCenter = clamp(center, minCenter, maxCenter);
    const clampedHeight = clamp(height, 0.25, SKYLINE_MAX_HEIGHT_DEG);
    buildings.push({
      azimuthDeg: normalizeAzimuth(clampedCenter),
      widthDeg: width,
      heightDeg: clampedHeight,
    });
  };

  for (const [spanStart, spanEnd] of landSpans) {
    // Pass 1: continuous urban roofline so the horizon silhouette reads as a cohesive city mass.
    let cursor = spanStart + 0.4;
    while (cursor < spanEnd - 0.4) {
      const profile = skylineProfile(cursor);
      const step = randomRange(rand, 0.75, 1.45) * (1.15 - 0.35 * profile.density);
      const width = step * randomRange(rand, 1.05, 1.55);
      const center = cursor + step * 0.5;
      const heightFactor = randomRange(rand, 0.45, 0.88);
      pushBuilding(spanStart, spanEnd, center, width, profile.maxHeightDeg * heightFactor);
      cursor += step;
    }

    // Pass 2: slender accent towers in denser districts (Makati, BGC, Ortigas, Binondo).
    cursor = spanStart + 0.6;
    while (cursor < spanEnd - 0.6) {
      const profile = skylineProfile(cursor);
      const step = randomRange(rand, 0.9, 1.8);
      if (profile.density > 0.56 && rand() < (profile.density - 0.35) * 1.15) {
        const width = randomRange(rand, 0.45, 1.05);
        const center = cursor + randomRange(rand, -0.25, 0.25);
        const heightFactor = randomRange(rand, 0.78, 1.0);
        pushBuilding(spanStart, spanEnd, center, width, profile.maxHeightDeg * heightFactor);
      }
      cursor += step;
    }
  }

  return buildings;
}

/**
 * Generates static, sparse warm windows seated inside the faces of `buildings`.
 * Shuffled deterministically before slicing by `qualityShare` (`0..1`), so a
 * lower quality drops windows evenly around the horizon without moving the rest.
 */
export function skylineWindows(
  buildings: readonly SkylineBuilding[],
  qualityShare: number,
  seed: number = DEFAULT_SKYLINE_SEED,
): SkylineWindow[] {
  const share = clamp(qualityShare, 0, 1);
  if (share <= 0 || buildings.length === 0) return [];

  // Derive a distinct PRNG stream from `seed` so window placement stays independent of buildings.
  const rand = createRng((seed ^ 0x9e3779b9) >>> 0);
  const allWindows: SkylineWindow[] = [];

  for (const building of buildings) {
    // Expected window count scales lightly with face area, staying sparse.
    const area = building.widthDeg * building.heightDeg;
    const expected = area * 0.95;
    const baseCount = Math.floor(expected);
    const count = baseCount + (rand() < expected - baseCount ? 1 : 0);
    if (count === 0) continue;

    const halfWidth = building.widthDeg * 0.36;
    const minAlt = building.heightDeg * 0.14;
    const maxAlt = building.heightDeg * 0.88;
    const floors = Math.max(2, Math.round(building.heightDeg / 0.18));

    for (let i = 0; i < count; i++) {
      // Snap softly to horizontal floor bands so lit windows read as architectural.
      const floor = Math.floor(rand() * floors);
      const floorT = (floor + 0.5) / floors;
      const altitudeDeg = minAlt + (maxAlt - minAlt) * floorT;
      const azimuthDeg = normalizeAzimuth(building.azimuthDeg + randomRange(rand, -halfWidth, halfWidth));
      const brightness = randomRange(rand, 0.35, 1.0);
      allWindows.push({ azimuthDeg, altitudeDeg, brightness });
    }
  }

  // Deterministic Fisher-Yates shuffle so slicing by `qualityShare` thins uniformly around the horizon.
  for (let i = allWindows.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [allWindows[i], allWindows[j]] = [allWindows[j], allWindows[i]];
  }

  return allWindows.slice(0, Math.round(allWindows.length * share));
}

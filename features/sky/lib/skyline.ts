import manilaSkylineRows from "@/data/sky/manila-skyline.json";

/** Maximum angular height of the tallest Skyline towers above the horizon, in degrees. */
export const SKYLINE_MAX_HEIGHT_DEG = 3;

/** Open-water azimuth span of Manila Bay seen from downtown Manila, in degrees clockwise from north. */
export const MANILA_BAY_RANGE = { start: 200, end: 320 } as const;

/** Fixed seed for the low-rise urban base and window layout so every visit sees the same Skyline. */
export const DEFAULT_SKYLINE_SEED = 145995;

/** One row of `data/sky/manila-skyline.json`: `[azimuthDeg, widthDeg, heightM, distanceKm]`. */
type OsmSkylineRow = readonly [azimuthDeg: number, widthDeg: number, heightM: number, distanceKm: number];

/** Building density and tallest roofline at one azimuth around the horizon. */
export interface SkylineProfile {
  /** Relative building density, from 0 (open water) to 1 (dense business district). */
  density: number;
  /** Tallest building height at this direction, in degrees above the horizon (0 to 3). */
  maxHeightDeg: number;
}

/** One silhouette building or setback along the horizon, in angular coordinates from `MANILA`. */
export interface SkylineBuilding {
  /** Center azimuth clockwise from north, in degrees `[0, 360)`. */
  azimuthDeg: number;
  /** Angular width along the horizon, in degrees. */
  widthDeg: number;
  /** Angular height above the horizon, in degrees `(0, 3]`. */
  heightDeg: number;
  /** True horizontal distance from `MANILA`, in kilometers, for atmospheric depth shading. */
  distanceKm: number;
}

/**
 * One non-overlapping visible vertical slice of a building face on the 360°
 * horizon. Because strips never overlap, distance-shaded silhouettes fade
 * uniformly during the Arrival and Flights.
 */
export interface SkylineVisibleStrip {
  startAzDeg: number;
  endAzDeg: number;
  bottomDeg: number;
  topDeg: number;
  distanceKm: number;
}

/** One static warm lit window point on an exposed building face of the Skyline. */
export interface SkylineWindow {
  /** Azimuth clockwise from north, in degrees `[0, 360)`. */
  azimuthDeg: number;
  /** Altitude above the horizon, in degrees `(0, 3)`. */
  altitudeDeg: number;
  /** Relative warm luminance of this window, in `(0, 1]`. */
  brightness: number;
  /** True distance of the building, in kilometers, for subtle atmospheric dimming. */
  distanceKm: number;
}

/** One subtle static red aviation obstruction light on top of a tall spire. */
export interface SkylineBeacon {
  azimuthDeg: number;
  altitudeDeg: number;
  distanceKm: number;
}

const RAD = Math.PI / 180;
const GLOW_EDGE_TAPER_DEG = 10;
const BASE_DISTANCE_KM = 1.05;
const BEACON_MIN_HEIGHT_DEG = 2.05;
const BEACON_MIN_SEPARATION_DEG = 2.2;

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
 * Projects a real building height (meters) and distance (km) from `MANILA`
 * into angular degrees above the horizon with gentle ADR 0002 distance
 * compression: nearby 1–3 km Ermita/Malate condos read ~1.5°–2.3° while
 * Makati (~6.6 km) and BGC (~8.8 km) remain the tallest peaks up to 3°.
 */
export function projectBuildingHeightDeg(heightM: number, distanceKm: number): number {
  if (heightM <= 0) return 0;
  const effectiveDistKm = 0.25 * Math.max(distanceKm, 0) + 3.85;
  const rawDeg = Math.atan((heightM / 1000) / effectiveDistKm) / RAD;
  return clamp(rawDeg, 0, SKYLINE_MAX_HEIGHT_DEG);
}

const OSM_BUILDINGS: readonly SkylineBuilding[] = (manilaSkylineRows as unknown as readonly OsmSkylineRow[])
  .map(([azimuthDeg, widthDeg, heightM, distanceKm]) => ({
    azimuthDeg: normalizeAzimuth(azimuthDeg),
    widthDeg,
    heightDeg: projectBuildingHeightDeg(heightM, distanceKm),
    distanceKm,
  }))
  .filter((b) => {
    if (b.heightDeg <= 0 || b.widthDeg <= 0) return false;
    const left = b.azimuthDeg - b.widthDeg / 2;
    const right = b.azimuthDeg + b.widthDeg / 2;
    return !(right > MANILA_BAY_RANGE.start && left < MANILA_BAY_RANGE.end);
  });

/** Precomputed 1° azimuth horizon envelope from the real OSM Metro Manila buildings. */
const HORIZON_BINS = (() => {
  const maxByDeg = new Float32Array(360);
  const countByDeg = new Float32Array(360);
  for (const b of OSM_BUILDINGS) {
    const start = Math.floor(b.azimuthDeg - b.widthDeg / 2);
    const end = Math.ceil(b.azimuthDeg + b.widthDeg / 2);
    for (let d = start; d <= end; d++) {
      const idx = ((d % 360) + 360) % 360;
      if (b.heightDeg > maxByDeg[idx]) maxByDeg[idx] = b.heightDeg;
      countByDeg[idx] += 1;
    }
  }
  return { maxByDeg, countByDeg };
})();

/**
 * The density and largest height of the real Manila Skyline at `azimuthDeg`
 * (degrees clockwise from north), smoothed lightly over ±4° for horizon glow
 * and profile queries. Open water over Manila Bay returns zero.
 */
export function skylineProfile(azimuthDeg: number): SkylineProfile {
  const az = normalizeAzimuth(azimuthDeg);
  if (az >= MANILA_BAY_RANGE.start && az <= MANILA_BAY_RANGE.end) {
    return { density: 0, maxHeightDeg: 0 };
  }

  const centerBin = Math.floor(az) % 360;
  let peakHeight = 0.45;
  let weightedCount = 0;
  let weightSum = 0;

  for (let offset = -4; offset <= 4; offset++) {
    const bin = ((centerBin + offset) % 360 + 360) % 360;
    if (bin >= MANILA_BAY_RANGE.start && bin <= MANILA_BAY_RANGE.end) continue;
    const w = Math.exp(-0.5 * (offset / 2.2) ** 2);
    if (HORIZON_BINS.maxByDeg[bin] > peakHeight) {
      peakHeight = HORIZON_BINS.maxByDeg[bin];
    }
    weightedCount += HORIZON_BINS.countByDeg[bin] * w;
    weightSum += w;
  }

  const avgCount = weightSum > 0 ? weightedCount / weightSum : 0;
  const density = clamp(0.32 + (avgCount / 14) * 0.68, 0.32, 1);

  return {
    density,
    maxHeightDeg: clamp(peakHeight, 0, SKYLINE_MAX_HEIGHT_DEG),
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
  const heightBoost = clamp(profile.maxHeightDeg / SKYLINE_MAX_HEIGHT_DEG, 0.25, 1);
  return (0.35 + 0.65 * Math.max(profile.density, heightBoost)) * edgeTaper;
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
 * Returns the real baked OSM Metro Manila buildings (`1–12 km` from `MANILA`)
 * paired with a subtle deterministic low-rise urban base (`0.25°–0.5°`) on
 * non-bay land directions so untagged neighborhoods leave no gaps down to 0°.
 */
export function generateSkyline(seed: number = DEFAULT_SKYLINE_SEED): SkylineBuilding[] {
  const rand = createRng(seed);
  const buildings: SkylineBuilding[] = [...OSM_BUILDINGS];

  const landSpans: readonly [start: number, end: number][] = [
    [0, MANILA_BAY_RANGE.start],
    [MANILA_BAY_RANGE.end, 360],
  ];

  for (const [spanStart, spanEnd] of landSpans) {
    let cursor = spanStart;
    while (cursor < spanEnd) {
      const step = randomRange(rand, 0.85, 1.5);
      const width = step * randomRange(rand, 1.08, 1.35);
      const half = width / 2;
      const minCenter = spanStart === MANILA_BAY_RANGE.end ? spanStart + half + 1e-4 : spanStart;
      const maxCenter = spanEnd === MANILA_BAY_RANGE.start ? spanEnd - half - 1e-4 : spanEnd;
      if (minCenter < maxCenter) {
        const center = clamp(cursor + step * 0.5, minCenter, maxCenter);
        const distToBay = Math.min(
          angularDistanceDeg(center, MANILA_BAY_RANGE.start),
          angularDistanceDeg(center, MANILA_BAY_RANGE.end),
        );
        const shoreFactor = distToBay < 5 ? 0.65 + 0.35 * (distToBay / 5) : 1;
        const heightDeg = randomRange(rand, 0.25, 0.5) * shoreFactor;
        buildings.push({
          azimuthDeg: normalizeAzimuth(center),
          widthDeg: width,
          heightDeg,
          distanceKm: BASE_DISTANCE_KM,
        });
      }
      cursor += step;
    }
  }

  return buildings;
}

interface AzimuthSpan {
  start: number;
  end: number;
  heightDeg: number;
  distanceKm: number;
}

function splitWrappedSpans(buildings: readonly SkylineBuilding[]): AzimuthSpan[] {
  const spans: AzimuthSpan[] = [];
  for (const b of buildings) {
    const left = b.azimuthDeg - b.widthDeg / 2;
    const right = b.azimuthDeg + b.widthDeg / 2;
    if (left < 0) {
      spans.push({ start: left + 360, end: 360, heightDeg: b.heightDeg, distanceKm: b.distanceKm });
      spans.push({ start: 0, end: right, heightDeg: b.heightDeg, distanceKm: b.distanceKm });
    } else if (right > 360) {
      spans.push({ start: left, end: 360, heightDeg: b.heightDeg, distanceKm: b.distanceKm });
      spans.push({ start: 0, end: right - 360, heightDeg: b.heightDeg, distanceKm: b.distanceKm });
    } else {
      spans.push({ start: left, end: right, heightDeg: b.heightDeg, distanceKm: b.distanceKm });
    }
  }
  return spans;
}

/**
 * Resolves exact 2D painter's-algorithm visibility across `[0°, 360°]`,
 * returning non-overlapping vertical strips tagged with their owning
 * building's real distance. Shorter distant buildings behind nearer ones are
 * culled; taller distant towers emit only their exposed upper shafts.
 */
export function resolveSkylineStrips(buildings: readonly SkylineBuilding[]): SkylineVisibleStrip[] {
  if (buildings.length === 0) return [];

  const spans = splitWrappedSpans(buildings);
  spans.sort((a, b) => a.start - b.start);

  const cuts: number[] = [];
  for (const s of spans) {
    cuts.push(s.start, s.end);
  }
  cuts.sort((a, b) => a - b);

  const uniqueCuts: number[] = [];
  for (const c of cuts) {
    if (uniqueCuts.length === 0 || c - uniqueCuts[uniqueCuts.length - 1] > 1e-4) {
      uniqueCuts.push(c);
    }
  }

  const strips: SkylineVisibleStrip[] = [];
  const active: AzimuthSpan[] = [];
  let nextSpan = 0;

  for (let i = 0; i < uniqueCuts.length - 1; i++) {
    const az0 = uniqueCuts[i];
    const az1 = uniqueCuts[i + 1];
    if (az1 - az0 <= 1e-4) continue;
    const mid = (az0 + az1) * 0.5;

    while (nextSpan < spans.length && spans[nextSpan].start <= mid) {
      active.push(spans[nextSpan]);
      nextSpan++;
    }
    for (let j = active.length - 1; j >= 0; j--) {
      if (active[j].end < mid) active.splice(j, 1);
    }
    if (active.length === 0) continue;

    // Sort active spans nearest-first (tallest first on distance tie).
    active.sort((a, b) => a.distanceKm - b.distanceKm || b.heightDeg - a.heightDeg);

    let occludedTop = 0;
    for (const span of active) {
      if (span.heightDeg > occludedTop + 1e-3) {
        strips.push({
          startAzDeg: az0,
          endAzDeg: az1,
          bottomDeg: occludedTop,
          topDeg: span.heightDeg,
          distanceKm: span.distanceKm,
        });
        occludedTop = span.heightDeg;
      }
    }
  }

  return strips;
}

/** Builds a fine 0.05° occlusion profile while stepping nearest-to-farthest through buildings. */
const OCCLUSION_BUCKETS = 7200;

function occlusionIndex(azDeg: number): number {
  return ((Math.floor((normalizeAzimuth(azDeg) / 360) * OCCLUSION_BUCKETS) % OCCLUSION_BUCKETS) + OCCLUSION_BUCKETS) %
    OCCLUSION_BUCKETS;
}

/**
 * Generates static architectural warm window bands seated strictly on exposed
 * (unoccluded) faces of `buildings`. Tall CBD towers get occasional horizontal
 * office-floor streaks mixed with sparse single windows; mid-rise and base
 * buildings get sparse residential lights. Shuffled deterministically before
 * slicing by `qualityShare` (`0..1`).
 */
export function skylineWindows(
  buildings: readonly SkylineBuilding[],
  qualityShare: number,
  seed: number = DEFAULT_SKYLINE_SEED,
): SkylineWindow[] {
  const share = clamp(qualityShare, 0, 1);
  if (share <= 0 || buildings.length === 0) return [];

  const rand = createRng((seed ^ 0x9e3779b9) >>> 0);
  const foregroundHeight = new Float32Array(OCCLUSION_BUCKETS);
  const sorted = [...buildings].sort((a, b) => a.distanceKm - b.distanceKm || b.heightDeg - a.heightDeg);
  const allWindows: SkylineWindow[] = [];

  for (const building of sorted) {
    const halfWidth = building.widthDeg * 0.36;
    const minAlt = building.heightDeg * 0.14;
    const maxAlt = building.heightDeg * 0.9;
    const centerOcc = foregroundHeight[occlusionIndex(building.azimuthDeg)];
    const exposedSpan = maxAlt - Math.max(minAlt, centerOcc + 0.04);

    if (exposedSpan > 0.08) {
      const isTallTower = building.heightDeg >= 1.15;
      const isBase = building.heightDeg <= 0.52 && building.distanceKm <= BASE_DISTANCE_KM + 0.05;

      const floorStep = isTallTower ? 0.13 : 0.17;
      const floors = Math.max(2, Math.round(building.heightDeg / floorStep));
      const area = building.widthDeg * exposedSpan;
      const densityRate = isBase ? 0.45 : isTallTower ? 1.55 : 0.95;
      const expected = Math.min(area * densityRate, isTallTower ? 7 : 3);
      const baseCount = Math.floor(expected);
      const litEvents = baseCount + (rand() < expected - baseCount ? 1 : 0);

      for (let i = 0; i < litEvents; i++) {
        const floor = Math.floor(rand() * floors);
        const altitudeDeg = minAlt + (maxAlt - minAlt) * ((floor + 0.5) / floors);
        const isOfficeBand = isTallTower && building.widthDeg >= 0.32 && rand() < 0.32;
        const bandCount = isOfficeBand ? (rand() < 0.45 ? 3 : 2) : 1;
        const baseAz = building.azimuthDeg + randomRange(rand, -halfWidth, halfWidth);
        const bandSpacing = Math.min(0.11, building.widthDeg * 0.24);
        const baseBrightness = randomRange(rand, 0.38, 1.0);

        for (let k = 0; k < bandCount; k++) {
          const offset = (k - (bandCount - 1) * 0.5) * bandSpacing;
          const localOffset = clamp(baseAz - building.azimuthDeg + offset, -halfWidth, halfWidth);
          const azimuthDeg = normalizeAzimuth(building.azimuthDeg + localOffset);
          // Skip windows occluded by a nearer foreground building.
          if (altitudeDeg <= foregroundHeight[occlusionIndex(azimuthDeg)] + 0.03) continue;
          if (azimuthDeg >= MANILA_BAY_RANGE.start && azimuthDeg <= MANILA_BAY_RANGE.end) continue;

          allWindows.push({
            azimuthDeg,
            altitudeDeg,
            brightness: clamp(baseBrightness * randomRange(rand, 0.85, 1.0), 0.25, 1),
            distanceKm: building.distanceKm,
          });
        }
      }
    }

    // Update foreground occlusion envelope with this building before processing farther ones.
    const startIdx = Math.floor(((building.azimuthDeg - building.widthDeg / 2) / 360) * OCCLUSION_BUCKETS);
    const endIdx = Math.ceil(((building.azimuthDeg + building.widthDeg / 2) / 360) * OCCLUSION_BUCKETS);
    for (let idx = startIdx; idx <= endIdx; idx++) {
      const wrapped = ((idx % OCCLUSION_BUCKETS) + OCCLUSION_BUCKETS) % OCCLUSION_BUCKETS;
      if (building.heightDeg > foregroundHeight[wrapped]) {
        foregroundHeight[wrapped] = building.heightDeg;
      }
    }
  }

  for (let i = allWindows.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [allWindows[i], allWindows[j]] = [allWindows[j], allWindows[i]];
  }

  return allWindows.slice(0, Math.round(allWindows.length * share));
}

/**
 * Returns subtle static red aviation obstruction lights seated on top of the
 * tallest exposed spires around Manila, deduplicated so adjacent tower parts
 * share one clean rooftop beacon.
 */
export function skylineBeacons(buildings: readonly SkylineBuilding[]): SkylineBeacon[] {
  const foregroundHeight = new Float32Array(OCCLUSION_BUCKETS);
  const byDistance = [...buildings].sort((a, b) => a.distanceKm - b.distanceKm || b.heightDeg - a.heightDeg);
  const exposedPeaks: SkylineBuilding[] = [];

  for (const b of byDistance) {
    if (
      b.heightDeg >= BEACON_MIN_HEIGHT_DEG &&
      b.heightDeg > foregroundHeight[occlusionIndex(b.azimuthDeg)] + 0.05
    ) {
      exposedPeaks.push(b);
    }
    const startIdx = Math.floor(((b.azimuthDeg - b.widthDeg / 2) / 360) * OCCLUSION_BUCKETS);
    const endIdx = Math.ceil(((b.azimuthDeg + b.widthDeg / 2) / 360) * OCCLUSION_BUCKETS);
    for (let idx = startIdx; idx <= endIdx; idx++) {
      const wrapped = ((idx % OCCLUSION_BUCKETS) + OCCLUSION_BUCKETS) % OCCLUSION_BUCKETS;
      if (b.heightDeg > foregroundHeight[wrapped]) foregroundHeight[wrapped] = b.heightDeg;
    }
  }

  // Pick tallest spires first, enforcing minimum angular separation so clusters read cleanly.
  exposedPeaks.sort((a, b) => b.heightDeg - a.heightDeg);
  const beacons: SkylineBeacon[] = [];
  for (const peak of exposedPeaks) {
    if (peak.azimuthDeg >= MANILA_BAY_RANGE.start && peak.azimuthDeg <= MANILA_BAY_RANGE.end) continue;
    const tooClose = beacons.some((other) => angularDistanceDeg(other.azimuthDeg, peak.azimuthDeg) < BEACON_MIN_SEPARATION_DEG);
    if (tooClose) continue;
    beacons.push({
      azimuthDeg: peak.azimuthDeg,
      altitudeDeg: peak.heightDeg + 0.03,
      distanceKm: peak.distanceKm,
    });
  }

  return beacons.sort((a, b) => a.azimuthDeg - b.azimuthDeg);
}

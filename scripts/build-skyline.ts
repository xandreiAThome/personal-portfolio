/**
 * Queries OpenStreetMap (Overpass API) for Metro Manila buildings and
 * `building:part` towers around MANILA (14.5995° N, 120.9842° E) and bakes
 * the visible 360° horizon silhouettes into `data/sky/manila-skyline.json`.
 *
 * Run with `npm run skyline`. The site build reads only the baked JSON file
 * and never fetches at build or runtime.
 *
 * Data © OpenStreetMap contributors (ODbL).
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const MANILA = { latitude: 14.5995, longitude: 120.9842 } as const;
const MIN_DISTANCE_KM = 1.0;
const MAX_DISTANCE_KM = 12.0;
const MAX_HEIGHT_M = 360;
const METERS_PER_LEVEL = 3.4;
const MAX_ALTITUDE_DEG = 3.0;
const RAD = Math.PI / 180;
const KM_PER_DEG_LAT = 111.132;
const KM_PER_DEG_LON = 111.32 * Math.cos(MANILA.latitude * RAD);

/** Open water over Manila Bay (degrees clockwise from north). */
const MANILA_BAY_START = 200;
const MANILA_BAY_END = 320;

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

const OUT_FILE = path.join(import.meta.dirname, "..", "data", "sky", "manila-skyline.json");

interface OverpassPoint {
  lat: number;
  lon: number;
}

interface OverpassBounds {
  minlat: number;
  minlon: number;
  maxlat: number;
  maxlon: number;
}

interface OverpassElement {
  type: "way" | "relation";
  id: number;
  tags?: Record<string, string>;
  bounds?: OverpassBounds;
  geometry?: OverpassPoint[];
  members?: Array<{ geometry?: OverpassPoint[] }>;
}

interface ProjectedBuilding {
  azimuthDeg: number;
  widthDeg: number;
  heightM: number;
  heightDeg: number;
  distanceKm: number;
}

function buildOverpassQuery(): string {
  // Bounding box covering 12 km around MANILA; `out tags bb` returns each building's
  // 4-corner bounding box instead of full polygon vertices, making Overpass ~10x faster.
  const dLat = MAX_DISTANCE_KM / KM_PER_DEG_LAT;
  const dLon = MAX_DISTANCE_KM / KM_PER_DEG_LON;
  const bbox = [
    (MANILA.latitude - dLat).toFixed(4),
    (MANILA.longitude - dLon).toFixed(4),
    (MANILA.latitude + dLat).toFixed(4),
    (MANILA.longitude + dLon).toFixed(4),
  ].join(",");

  return `
[out:json][timeout:60];
(
  way["building"]["height"](${bbox});
  way["building:part"]["height"](${bbox});
  way["building"]["building:levels"](${bbox});
  way["building:part"]["building:levels"](${bbox});
  relation["building"]["height"](${bbox});
  relation["building:part"]["height"](${bbox});
);
out tags bb;
`.trim();
}

async function fetchOverpass(query: string): Promise<{ elements: OverpassElement[] }> {
  let lastError: unknown;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    console.log(`Querying ${endpoint} ...`);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": "cosmic-portfolio-skyline-baker/1.0 (https://xandreiat.homes)",
        },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(100_000),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      return (await response.json()) as { elements: OverpassElement[] };
    } catch (error) {
      console.warn(`Failed on ${endpoint}:`, error);
      lastError = error;
    }
  }
  throw lastError;
}

function parseHeightMeters(tags: Record<string, string> | undefined): number | null {
  if (!tags) return null;
  const rawHeight = tags.height;
  if (rawHeight) {
    const match = rawHeight.trim().match(/^(\d+(?:\.\d+)?)\s*(m|meters?|ft|feet|')?$/i);
    if (match) {
      const value = Number.parseFloat(match[1]);
      const unit = (match[2] ?? "m").toLowerCase();
      const meters = unit === "ft" || unit === "feet" || unit === "'" ? value * 0.3048 : value;
      if (meters >= 6 && meters <= MAX_HEIGHT_M) return meters;
    }
  }

  const rawLevels = tags["building:levels"];
  if (rawLevels) {
    const levels = Number.parseFloat(rawLevels);
    const roofLevels = Number.parseFloat(tags["roof:levels"] ?? "0") || 0;
    if (Number.isFinite(levels) && levels >= 2 && levels <= 110) {
      const meters = (levels + roofLevels * 0.5) * METERS_PER_LEVEL;
      if (meters >= 6 && meters <= MAX_HEIGHT_M) return meters;
    }
  }

  return null;
}

function collectPoints(element: OverpassElement): OverpassPoint[] {
  if (element.bounds) {
    const { minlat, minlon, maxlat, maxlon } = element.bounds;
    return [
      { lat: minlat, lon: minlon },
      { lat: minlat, lon: maxlon },
      { lat: maxlat, lon: maxlon },
      { lat: maxlat, lon: minlon },
    ];
  }
  if (element.geometry && element.geometry.length >= 2) {
    return element.geometry;
  }
  if (element.members) {
    const points: OverpassPoint[] = [];
    for (const member of element.members) {
      if (member.geometry) points.push(...member.geometry);
    }
    return points;
  }
  return [];
}

function normalizeAzimuth(az: number): number {
  return ((az % 360) + 360) % 360;
}

function shortestDeltaDeg(az: number, ref: number): number {
  let diff = normalizeAzimuth(az) - normalizeAzimuth(ref);
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff;
}

function projectElement(element: OverpassElement): ProjectedBuilding | null {
  const heightM = parseHeightMeters(element.tags);
  if (heightM === null) return null;

  const points = collectPoints(element);
  if (points.length < 2) return null;

  let sumEast = 0;
  let sumNorth = 0;
  const local: Array<{ eastKm: number; northKm: number }> = [];
  for (const pt of points) {
    const eastKm = (pt.lon - MANILA.longitude) * KM_PER_DEG_LON;
    const northKm = (pt.lat - MANILA.latitude) * KM_PER_DEG_LAT;
    sumEast += eastKm;
    sumNorth += northKm;
    local.push({ eastKm, northKm });
  }

  const meanEast = sumEast / local.length;
  const meanNorth = sumNorth / local.length;
  const distanceKm = Math.hypot(meanEast, meanNorth);
  if (distanceKm < MIN_DISTANCE_KM || distanceKm > MAX_DISTANCE_KM) return null;

  const centerAz = normalizeAzimuth(Math.atan2(meanEast, meanNorth) / RAD);

  let minDelta = 0;
  let maxDelta = 0;
  for (const { eastKm, northKm } of local) {
    const vAz = normalizeAzimuth(Math.atan2(eastKm, northKm) / RAD);
    const delta = shortestDeltaDeg(vAz, centerAz);
    if (delta < minDelta) minDelta = delta;
    if (delta > maxDelta) maxDelta = delta;
  }

  const widthDeg = Math.min(Math.max(maxDelta - minDelta, 0.08), 3.6);
  const azimuthDeg = normalizeAzimuth(centerAz + (minDelta + maxDelta) * 0.5);

  // Keep Manila Bay open water clean (exclude stray harbor/breakwater structures in the bay arc).
  const left = azimuthDeg - widthDeg / 2;
  const right = azimuthDeg + widthDeg / 2;
  if (right > MANILA_BAY_START && left < MANILA_BAY_END) return null;

  // Gentle ADR 0002 distance compression: nearby 1–3 km Ermita/Malate condos read ~1.5°–2.3°
  // while Makati (6.6 km) and BGC (8.8 km) remain the tallest peaks up to 3°.
  const effectiveDistKm = 0.25 * distanceKm + 3.85;
  const rawHeightDeg = Math.atan((heightM / 1000) / effectiveDistKm) / RAD;
  const heightDeg = Math.min(rawHeightDeg, MAX_ALTITUDE_DEG);

  // Skip tiny distant slivers that sit entirely beneath the low-rise urban base.
  if (heightDeg < 0.2) return null;

  return { azimuthDeg, widthDeg, heightM, heightDeg, distanceKm };
}

/**
 * Prunes buildings completely hidden behind taller nearer buildings, keeping
 * every tower or setback that contributes to the visible multi-depth skyline.
 */
function pruneOccluded(buildings: ProjectedBuilding[]): ProjectedBuilding[] {
  const buckets = 7200; // 0.05° angular resolution around 360°
  const maxHeightAt = new Float32Array(buckets);

  // Process nearest buildings first so nearer silhouettes occlude shorter ones behind them.
  const sorted = [...buildings].sort((a, b) => a.distanceKm - b.distanceKm || b.heightDeg - a.heightDeg);
  const visible: ProjectedBuilding[] = [];

  for (const b of sorted) {
    const startDeg = b.azimuthDeg - b.widthDeg / 2;
    const endDeg = b.azimuthDeg + b.widthDeg / 2;
    const startIdx = Math.floor((startDeg / 360) * buckets);
    const endIdx = Math.ceil((endDeg / 360) * buckets);

    let exposed = false;
    for (let idx = startIdx; idx <= endIdx; idx++) {
      const wrapped = ((idx % buckets) + buckets) % buckets;
      if (b.heightDeg > maxHeightAt[wrapped] + 0.025) {
        exposed = true;
        break;
      }
    }
    if (!exposed) continue;

    visible.push(b);
    for (let idx = startIdx; idx <= endIdx; idx++) {
      const wrapped = ((idx % buckets) + buckets) % buckets;
      if (b.heightDeg > maxHeightAt[wrapped]) {
        maxHeightAt[wrapped] = b.heightDeg;
      }
    }
  }

  return visible.sort((a, b) => a.azimuthDeg - b.azimuthDeg);
}

const round = (n: number, digits: number) => Number(n.toFixed(digits));

async function main() {
  const data = await fetchOverpass(buildOverpassQuery());
  console.log(`Fetched ${data.elements.length} OSM building/part elements.`);

  const projected: ProjectedBuilding[] = [];
  for (const element of data.elements) {
    const b = projectElement(element);
    if (b) projected.push(b);
  }
  console.log(`Projected ${projected.length} buildings within ${MIN_DISTANCE_KM}–${MAX_DISTANCE_KM} km.`);

  const visible = pruneOccluded(projected);
  console.log(`Retained ${visible.length} visible skyline buildings after occlusion pruning.`);

  // Compact row format storing real OSM physical measurements: [azimuthDeg, widthDeg, heightM, distanceKm]
  const rows = visible.map((b) => [
    round(b.azimuthDeg, 3),
    round(b.widthDeg, 3),
    round(b.heightM, 1),
    round(b.distanceKm, 2),
  ]);

  await mkdir(path.dirname(OUT_FILE), { recursive: true });
  await writeFile(OUT_FILE, JSON.stringify(rows) + "\n", "utf8");

  const tallest = visible.reduce((best, b) => (b.heightDeg > best.heightDeg ? b : best), visible[0]);
  const makatiBgc = visible.filter((b) => b.azimuthDeg >= 118 && b.azimuthDeg <= 155);
  const ortigas = visible.filter((b) => b.azimuthDeg >= 92 && b.azimuthDeg <= 112);
  console.log(`Wrote ${OUT_FILE} (${rows.length} rows).`);
  if (tallest) {
    console.log(
      `Tallest overall: az=${tallest.azimuthDeg.toFixed(1)}°, h=${tallest.heightDeg.toFixed(2)}°, d=${tallest.distanceKm.toFixed(1)} km`,
    );
  }
  console.log(
    `Makati/BGC (118°–155°): ${makatiBgc.length} visible, max=${Math.max(0, ...makatiBgc.map((b) => b.heightDeg)).toFixed(2)}°`,
  );
  console.log(
    `Ortigas (92°–112°): ${ortigas.length} visible, max=${Math.max(0, ...ortigas.map((b) => b.heightDeg)).toFixed(2)}°`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

/**
 * Turns the raw star and constellation catalogs into the small JSON files in
 * data/sky/. Run it with `npm run sky`. The site build only reads the JSON
 * output, so it never downloads anything.
 *
 * The raw files stay in memory and are not kept.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";

const HYG_URL =
  "https://codeberg.org/astronexus/hyg/media/branch/main/data/hyg/CURRENT/hyg_v44.csv.gz";
const CONSTELLATION_LINES_URL =
  "https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/constellations.lines.json";

const OUT_DIR = path.join(import.meta.dirname, "..", "data", "sky");

/** The faintest magnitude the eye can see under a dark sky. */
const NAKED_EYE_LIMIT = 6.5;
/** How many nearby named stars to keep. */
const NEARBY_COUNT = 50;
/** Two stars closer than this on the sky are one system, such as Alpha Centauri A and B. */
const COMPANION_SEPARATION_DEG = 0.1;
const LIGHT_YEARS_PER_PARSEC = 3.26156;
/** HYG uses this distance for stars with an unknown or doubtful distance. */
const HYG_UNKNOWN_DISTANCE = 100000;

async function download(url: string): Promise<Buffer> {
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/** Splits one CSV line. Fields may be quoted, and quoted fields may hold commas. */
function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      fields.push(field);
      field = "";
    } else {
      field += char;
    }
  }
  fields.push(field);
  return fields;
}

interface HygStar {
  name: string;
  /** Right ascension, J2000, in degrees. */
  ra: number;
  /** Declination, J2000, in degrees. */
  dec: number;
  mag: number;
  /** B-V color index, or null if HYG does not know it. */
  ci: number | null;
  /** Distance in light-years, or null if HYG does not know it. */
  distance: number | null;
}

function readHyg(gzip: Buffer): HygStar[] {
  // Codeberg serves a small Git LFS pointer instead of the file from the "raw" path.
  if (gzip[0] !== 0x1f || gzip[1] !== 0x8b) {
    throw new Error(
      `The HYG download is not a gzip file (it starts with "${gzip.subarray(0, 40).toString()}"). Use the "media" URL, not "raw".`,
    );
  }
  const [header, ...lines] = gunzipSync(gzip).toString("utf8").split(/\r?\n/);
  const columns = parseCsvLine(header);
  const column = (name: string) => {
    const index = columns.indexOf(name);
    if (index < 0) throw new Error(`HYG has no column "${name}"`);
    return index;
  };
  const [id, proper, ra, dec, dist, mag, ci] = ["id", "proper", "ra", "dec", "dist", "mag", "ci"].map(column);

  return lines
    .filter((line) => line.trim() !== "")
    .map(parseCsvLine)
    .filter((row) => row[id] !== "0") // Row 0 is the Sun.
    .map((row) => {
      const parsecs = Number(row[dist]);
      return {
        name: row[proper].trim(),
        ra: Number(row[ra]) * 15, // HYG gives hours.
        dec: Number(row[dec]),
        mag: Number(row[mag]),
        ci: row[ci].trim() === "" ? null : Number(row[ci]),
        distance:
          parsecs > 0 && parsecs < HYG_UNKNOWN_DISTANCE ? parsecs * LIGHT_YEARS_PER_PARSEC : null,
      };
    });
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** The angle between two sky positions, in degrees. */
function separation(a: HygStar, b: HygStar): number {
  const rad = Math.PI / 180;
  const cos =
    Math.sin(a.dec * rad) * Math.sin(b.dec * rad) +
    Math.cos(a.dec * rad) * Math.cos(b.dec * rad) * Math.cos((a.ra - b.ra) * rad);
  return Math.acos(Math.min(1, Math.max(-1, cos))) / rad;
}

function visibleStars(stars: HygStar[]) {
  return stars
    .filter((star) => star.mag <= NAKED_EYE_LIMIT)
    .sort((a, b) => a.mag - b.mag)
    .map((star) => [
      round(star.ra, 4),
      round(star.dec, 4),
      round(star.mag, 2),
      star.ci === null ? null : round(star.ci, 3),
      star.distance === null ? null : round(star.distance, 2),
      star.name,
    ]);
}

/**
 * The nearest named stars, sorted by distance. A multiple star system counts
 * once, under the name of its brightest star.
 */
function nearbyStars(stars: HygStar[]) {
  const named = stars
    .filter((star) => star.name !== "" && star.distance !== null)
    .sort((a, b) => a.distance! - b.distance!);
  const kept: HygStar[] = [];
  for (const star of named) {
    if (kept.length === NEARBY_COUNT) break;
    const companion = kept.findIndex((other) => separation(star, other) < COMPANION_SEPARATION_DEG);
    if (companion < 0) kept.push(star);
    else if (star.mag < kept[companion].mag) kept[companion] = star;
  }
  return kept.map((star) => ({
    name: star.name,
    ra: round(star.ra, 4),
    dec: round(star.dec, 4),
    distance: round(star.distance!, 3),
    mag: round(star.mag, 2),
    ci: star.ci === null ? null : round(star.ci, 3),
  }));
}

interface ConstellationFeatures {
  features: { id: string; geometry: { coordinates: number[][][] } }[];
}

/** d3-celestial gives right ascension from -180 to 180 degrees. Store 0 to 360. */
function constellationLines(source: ConstellationFeatures) {
  return source.features.map((feature) => ({
    id: feature.id,
    lines: feature.geometry.coordinates.map((line) =>
      line.map(([lon, lat]) => [round(lon < 0 ? lon + 360 : lon, 3), round(lat, 3)]),
    ),
  }));
}

async function main() {
  const [hygGzip, lines] = await Promise.all([
    download(HYG_URL),
    download(CONSTELLATION_LINES_URL).then((buffer) => JSON.parse(buffer.toString("utf8"))),
  ]);
  const stars = readHyg(hygGzip);

  const visible = visibleStars(stars);
  const nearby = nearbyStars(stars);
  const constellations = constellationLines(lines);

  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(path.join(OUT_DIR, "stars.json"), JSON.stringify(visible) + "\n");
  await writeFile(path.join(OUT_DIR, "nearby-stars.json"), JSON.stringify(nearby, null, 1) + "\n");
  await writeFile(
    path.join(OUT_DIR, "constellation-lines.json"),
    JSON.stringify(constellations) + "\n",
  );
  console.log(
    `Wrote ${visible.length} visible stars, ${nearby.length} nearby stars and ${constellations.length} constellations to ${OUT_DIR}`,
  );
}

await main();

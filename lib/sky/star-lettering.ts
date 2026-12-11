/**
 * Star lettering: the Hero title drawn as a field of stars in the shape of
 * its letters. This module is the pure math: where the stars go, how bright
 * they are, and when they arrive. The scene draws the result.
 *
 * Units: the "heading plane" is the plane of the title, in the same scene
 * units as the font size. `pxPerUnit` converts them to CSS pixels on screen.
 */

export type Point2 = readonly [x: number, y: number];
export type Ring = readonly Point2[];

/** 0 for the regular words, 1 for the italic words (the emphasis). */
export type LetterStyle = 0 | 1;

/** One letter, as closed rings in the heading plane. The even-odd rule decides what is ink. */
export interface LetterShape {
  rings: readonly Ring[];
  style: LetterStyle;
  /** The text line that the letter is on, from 0. */
  line: number;
}

export type LetterStarKind = "ink" | "fringe" | "anchor";

export interface LetterStar {
  x: number;
  y: number;
  /** Where the star starts its gather, in the heading plane. */
  startX: number;
  startY: number;
  letter: number;
  style: LetterStyle;
  kind: LetterStarKind;
  /** Linear brightness. Above 1 glows under the bloom. */
  brightness: number;
  /** Diameter in CSS pixels. */
  size: number;
  /** Seconds after the gather starts before this star moves. */
  delay: number;
  /** Twinkle phase, in radians. */
  phase: number;
}

/** One soft blob of the faint haze under the letters. */
export interface HazeBlob {
  x: number;
  y: number;
  style: LetterStyle;
  /** Diameter in CSS pixels. */
  size: number;
  brightness: number;
}

/** A faint constellation-style line between the brightest stars of two neighboring letters. */
export interface LetterLink {
  from: Point2;
  to: Point2;
  /** Where the line starts and ends along the whole drawn path, from 0 to 1. */
  alongFrom: number;
  alongTo: number;
}

export const LETTERING = {
  /** Ink stars per square CSS pixel of letter ink on screen. */
  starsPerInkPx: 0.5,
  /** The legibility floor: no letter gets fewer ink stars than this. */
  minStarsPerLetter: 60,
  /** The fringe stars just outside the outline, as a share of the ink stars. */
  fringeShare: 0.04,
  /** How far the fringe reaches outside the outline, in CSS pixels. */
  fringePx: 1.5,
  /** Below this cap height in CSS pixels, the stars get larger to stay legible. */
  boostBelowCapPx: 48,
  maxSizeBoost: 1.4,
  /** The haze blob diameter as a share of the font size on screen. */
  hazeSizeOfCap: 0.08,
  /** How many haze blobs cover each blob area of ink. */
  hazeCoverage: 5,
} as const;

/** The timing of the gather, in seconds from its start. */
export const GATHER = {
  /** The longest wait before a star starts to move. */
  maxStarDelay: 0.25,
  /** How long one star takes to reach its place. */
  flight: 0.8,
  /** The letter links draw in over this span. */
  linksFrom: 1.05,
  linksTo: 1.4,
} as const;

/** A small, fast, seeded random number generator (mulberry32), so the stars are the same on every visit. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** True if the point is ink under the even-odd rule over all the rings. */
export function insideRings(x: number, y: number, rings: readonly Ring[]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** The distance from the point to the nearest outline segment. */
export function distanceToRings(x: number, y: number, rings: readonly Ring[]): number {
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j];
      const [bx, by] = ring[i];
      const dx = bx - ax;
      const dy = by - ay;
      const lengthSq = dx * dx + dy * dy;
      const t = lengthSq > 0 ? Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / lengthSq, 0), 1) : 0;
      const ex = ax + t * dx - x;
      const ey = ay + t * dy - y;
      best = Math.min(best, ex * ex + ey * ey);
    }
  }
  return Math.sqrt(best);
}

function ringArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return Math.abs(sum) / 2;
}

/** The ink area of a letter: rings inside an even number of other rings add, the others (holes) take away. */
export function inkArea(rings: readonly Ring[]): number {
  let area = 0;
  rings.forEach((ring, index) => {
    if (ring.length < 3) return;
    const [x, y] = ring[0];
    const depth = rings.filter((other, j) => j !== index && insideRings(x, y, [other])).length;
    area += (depth % 2 === 0 ? 1 : -1) * ringArea(ring);
  });
  return Math.max(area, 0);
}

interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function ringsBox(rings: readonly Ring[]): Box {
  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const ring of rings) {
    for (const [x, y] of ring) {
      box.minX = Math.min(box.minX, x);
      box.maxX = Math.max(box.maxX, x);
      box.minY = Math.min(box.minY, y);
      box.maxY = Math.max(box.maxY, y);
    }
  }
  return box;
}

/** How many ink stars a letter gets: by its ink area on screen, never below the legibility floor. */
export function letterStarCount(inkAreaPx: number): number {
  return Math.max(LETTERING.minStarsPerLetter, Math.round(inkAreaPx * LETTERING.starsPerInkPx));
}

/** How much larger the stars get when the title is small on screen, so it stays legible. */
export function starSizeBoost(capPx: number): number {
  if (capPx >= LETTERING.boostBelowCapPx) return 1;
  return Math.min(LETTERING.boostBelowCapPx / Math.max(capPx, 1), LETTERING.maxSizeBoost);
}

export interface LetteringOptions {
  /** CSS pixels per heading-plane unit on screen. */
  pxPerUnit: number;
  /** The font size in heading-plane units. */
  fontSize: number;
  /** How far, in heading-plane units, the stars start from their places at most. */
  gatherSpread: number;
  seed?: number;
}

/**
 * The stars of every letter. Most stars are faint and small, a few are
 * bright, and the stars in the middle of a stroke are brighter than those at
 * its edge. A thin fringe of faint stars just outside the outline softens it.
 * The deepest star of each letter is its bright anchor star.
 */
export function letterStars(letters: readonly LetterShape[], options: LetteringOptions): LetterStar[] {
  const { pxPerUnit, fontSize, gatherSpread, seed = 1 } = options;
  const random = seededRandom(seed);
  const boost = starSizeBoost(fontSize * pxPerUnit);
  // A stroke this far from its edge counts as its middle.
  const strokeDepth = fontSize * 0.035;
  const fringe = LETTERING.fringePx / pxPerUnit;
  const stars: LetterStar[] = [];

  const place = (x: number, y: number, letter: number, style: LetterStyle, kind: LetterStarKind, brightness: number, size: number) => {
    const angle = random() * Math.PI * 2;
    const reach = gatherSpread * (0.25 + 0.75 * Math.sqrt(random()));
    stars.push({
      x,
      y,
      startX: x + Math.cos(angle) * reach,
      startY: y + Math.sin(angle) * reach,
      letter,
      style,
      kind,
      brightness,
      size,
      delay: random() * GATHER.maxStarDelay,
      phase: random() * Math.PI * 2,
    });
  };

  letters.forEach(({ rings, style }, letter) => {
    const area = inkArea(rings);
    if (area <= 0) return;
    const box = ringsBox(rings);
    const inkCount = letterStarCount(area * pxPerUnit * pxPerUnit);
    const fringeCount = Math.round(inkCount * LETTERING.fringeShare);

    let anchor: { x: number; y: number; depth: number } | null = null;
    let placed = 0;
    for (let tries = 0; placed < inkCount && tries < inkCount * 60; tries++) {
      const x = box.minX + random() * (box.maxX - box.minX);
      const y = box.minY + random() * (box.maxY - box.minY);
      if (!insideRings(x, y, rings)) continue;
      const edge = distanceToRings(x, y, rings);
      if (!anchor || edge > anchor.depth) anchor = { x, y, depth: edge };
      const depth = Math.min(edge / strokeDepth, 1);
      // Few bright stars, many faint ones.
      const r = random() ** 4;
      place(x, y, letter, style, "ink", (0.75 + 0.25 * depth) * (0.55 + 0.9 * r), (0.8 + 1.3 * r) * boost);
      placed++;
    }

    placed = 0;
    for (let tries = 0; placed < fringeCount && tries < fringeCount * 80; tries++) {
      const x = box.minX - fringe + random() * (box.maxX - box.minX + 2 * fringe);
      const y = box.minY - fringe + random() * (box.maxY - box.minY + 2 * fringe);
      if (insideRings(x, y, rings)) continue;
      const out = distanceToRings(x, y, rings) / fringe;
      // Thinner further out.
      if (out >= 1 || random() > (1 - out) ** 2) continue;
      const r = random() ** 4;
      place(x, y, letter, style, "fringe", 0.35 * (1 - out) * (0.6 + 0.8 * r), (1 + 0.8 * r) * boost);
      placed++;
    }

    if (anchor) {
      place(anchor.x, anchor.y, letter, style, "anchor", 1.6 + 0.4 * random(), 2.6 * boost);
    }
  });

  return stars;
}

/** The soft haze under the letters: large, very faint blobs that cover the ink. */
export function letterHaze(letters: readonly LetterShape[], options: Omit<LetteringOptions, "gatherSpread">): HazeBlob[] {
  const { pxPerUnit, fontSize, seed = 2 } = options;
  const random = seededRandom(seed);
  const sizePx = fontSize * pxPerUnit * LETTERING.hazeSizeOfCap;
  // A small title gets a brighter haze, as its stars get larger.
  const boost = starSizeBoost(fontSize * pxPerUnit);
  const blobs: HazeBlob[] = [];

  letters.forEach(({ rings, style }) => {
    const areaPx = inkArea(rings) * pxPerUnit * pxPerUnit;
    if (areaPx <= 0) return;
    const count = Math.max(6, Math.round((areaPx / (sizePx * sizePx)) * LETTERING.hazeCoverage));
    const box = ringsBox(rings);
    let placed = 0;
    for (let tries = 0; placed < count && tries < count * 60; tries++) {
      const x = box.minX + random() * (box.maxX - box.minX);
      const y = box.minY + random() * (box.maxY - box.minY);
      if (!insideRings(x, y, rings)) continue;
      blobs.push({ x, y, style, size: sizePx * (0.8 + 0.4 * random()), brightness: (0.2 + 0.05 * random()) * boost });
      placed++;
    }
  });

  return blobs;
}

/**
 * The faint lines that join the anchor star of each letter to the anchor star
 * of the next letter on the same text line. `along` runs over all the links
 * in reading order, so the lines can draw in one after the other.
 */
export function letterLinks(stars: readonly LetterStar[], letters: readonly LetterShape[]): LetterLink[] {
  const anchors = new Map<number, Point2>();
  for (const star of stars) {
    if (star.kind === "anchor") anchors.set(star.letter, [star.x, star.y]);
  }
  const pairs: [Point2, Point2][] = [];
  let previous: { at: Point2; line: number } | null = null;
  letters.forEach(({ line }, letter) => {
    const at = anchors.get(letter);
    if (!at) return;
    if (previous && previous.line === line) pairs.push([previous.at, at]);
    previous = { at, line };
  });
  return pairs.map(([from, to], i) => ({
    from,
    to,
    alongFrom: i / pairs.length,
    alongTo: (i + 1) / pairs.length,
  }));
}

/** Ease-out cubic progress of one star along its gather: 0 at its start, 1 in its place. */
export function gatherProgress(elapsed: number, delay: number): number {
  const t = Math.min(Math.max((elapsed - delay) / GATHER.flight, 0), 1);
  return 1 - (1 - t) ** 3;
}

/** How much of the letter-link path is drawn, from 0 to 1. */
export function linksDrawn(elapsed: number): number {
  const t = Math.min(Math.max((elapsed - GATHER.linksFrom) / (GATHER.linksTo - GATHER.linksFrom), 0), 1);
  return t * t * (3 - 2 * t);
}

/** The base color of a star: warm white for the regular words, cool blue-white for the italic words. */
export function letterTint(style: LetterStyle, jitter: number): [number, number, number] {
  const j = (jitter - 0.5) * 0.08;
  return style === 1 ? [0.8 + j, 0.92 + j, 1.15] : [1.05, 0.93 + j, 0.8 + j];
}

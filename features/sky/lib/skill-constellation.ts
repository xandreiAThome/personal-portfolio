import { seededRandom } from "@/shared/lib/random";
import { add, length, scale, sub, type Vec3 } from "./vector";

export interface SkillStar {
  name: string;
  /** Position in the constellation's plane, from -1 to 1. */
  x: number;
  /** Position in the constellation's plane, from -0.6 to 0.6. */
  y: number;
  /** Brightness, from 0.5 to 1. */
  brightness: number;
}

export interface SkillConstellation {
  stars: SkillStar[];
  /** Pairs of indexes into `stars`. */
  lines: [number, number][];
}

const SEED = 20_041;
const MIN_SPACING = 0.3;
const PLACEMENT_ATTEMPTS = 80;

/**
 * The Skill Constellation: a made-up constellation with one star for each
 * skill. The stars are spread at random, but the same skills always give the
 * same figure. The lines join every star into one figure with no loops (a
 * minimum spanning tree), as constellation figures usually are.
 */
export function skillConstellation(skills: readonly string[]): SkillConstellation {
  const random = seededRandom(SEED);
  const stars: SkillStar[] = [];
  for (const name of skills) {
    let bestX = 0;
    let bestY = 0;
    let bestClearance = -1;
    // Keep the logo stars well spaced when there is room, choosing the clearest candidate.
    for (let attempt = 0; attempt < PLACEMENT_ATTEMPTS; attempt++) {
      const x = random() * 2 - 1;
      const y = (random() * 2 - 1) * 0.6;
      const clearance =
        stars.length === 0
          ? Number.POSITIVE_INFINITY
          : Math.min(...stars.map((s) => Math.hypot(s.x - x, s.y - y)));
      if (clearance > bestClearance) {
        bestClearance = clearance;
        bestX = x;
        bestY = y;
      }
      if (clearance >= MIN_SPACING) break;
    }
    stars.push({ name, x: bestX, y: bestY, brightness: 0.5 + random() * 0.5 });
  }
  return { stars, lines: spanningTree(stars) };
}

/**
 * Trims `gap` scene units off both ends of a constellation line segment so the
 * line meets each skill logo star's aura cleanly without slashing through the glyph.
 * Returns `null` if the two points are too close to leave a visible segment.
 */
export function trimmedConstellationSegment(
  a: Vec3,
  b: Vec3,
  gap: number,
): [Vec3, Vec3] | null {
  const delta = sub(b, a);
  const dist = length(delta);
  if (dist <= gap * 2 + 1e-4) return null;
  const step = scale(delta, gap / dist);
  return [add(a, step), sub(b, step)];
}

/** Prim's algorithm: the shortest set of lines that joins all the stars. */
function spanningTree(stars: readonly SkillStar[]): [number, number][] {
  if (stars.length === 0) return [];
  const distance = (a: number, b: number) =>
    Math.hypot(stars[a].x - stars[b].x, stars[a].y - stars[b].y);
  const inTree = [0];
  const lines: [number, number][] = [];
  while (inTree.length < stars.length) {
    let best: [number, number] | undefined;
    for (const a of inTree) {
      for (let b = 0; b < stars.length; b++) {
        if (inTree.includes(b)) continue;
        if (!best || distance(a, b) < distance(...best)) best = [a, b];
      }
    }
    lines.push(best!);
    inTree.push(best![1]);
  }
  return lines;
}

import { seededRandom } from "@/lib/random";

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
const MIN_SPACING = 0.22;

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
    let x = 0;
    let y = 0;
    // Keep the stars apart when there is room. Give up after a few tries.
    for (let attempt = 0; attempt < 30; attempt++) {
      x = random() * 2 - 1;
      y = (random() * 2 - 1) * 0.6;
      if (stars.every((s) => Math.hypot(s.x - x, s.y - y) >= MIN_SPACING)) break;
    }
    stars.push({ name, x, y, brightness: 0.5 + random() * 0.5 });
  }
  return { stars, lines: spanningTree(stars) };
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

import type { Vec3 } from "@/features/sky/lib/vector";

/**
 * The scroll range where the camera holds at one Waypoint. Between the `end`
 * of one hold range and the `start` of the next, the camera flies to the next
 * Waypoint.
 */
export interface HoldRange {
  start: number;
  end: number;
}

/**
 * Where the visitor is on the Journey: between Waypoint `from` and Waypoint
 * `to`, at local value `t` from 0 (at `from`) to 1 (at `to`).
 */
export interface JourneyProgress {
  from: number;
  to: number;
  t: number;
}

/** A Section's place in the page, in CSS pixels from the top of the page. */
export interface SectionBox {
  top: number;
  height: number;
}

/**
 * The hold range of each Section. The camera holds at a Waypoint from the moment its
 * Section's top reaches the top of the screen until its bottom reaches the
 * bottom of the screen. So the flight to the next Waypoint takes one screen of
 * scrolling, while the next Section scrolls in.
 *
 * @param maxScroll The largest scroll position of the page.
 */
export function sectionHoldRanges(
  sections: readonly SectionBox[],
  viewportHeight: number,
  maxScroll: number,
): HoldRange[] {
  return sections.map(({ top, height }) => {
    const start = Math.min(top, maxScroll);
    const end = Math.min(Math.max(start, top + height - viewportHeight), maxScroll);
    return { start, end };
  });
}

/** Where the camera is, the point it looks at, and the direction that is up on the screen. */
export interface CameraPose {
  position: Vec3;
  target: Vec3;
  /** A unit vector. It must not point along the line of sight. */
  up: Vec3;
}

/**
 * The camera pose for a Journey progress. The camera moves along a
 * Catmull-Rom curve through every Waypoint, so it turns smoothly as it passes
 * one, and it eases in and out of each Waypoint.
 */
export function cameraPose(
  waypoints: readonly CameraPose[],
  { from, to, t }: JourneyProgress,
): CameraPose {
  const eased = ease(t);
  return {
    position: curvePoint(waypoints.map((w) => w.position), from, to, eased),
    target: curvePoint(waypoints.map((w) => w.target), from, to, eased),
    up: turn(waypoints[from].up, waypoints[to].up, eased),
  };
}

/** Eases in and out of each Waypoint (smoothstep). */
function ease(t: number) {
  return t * t * (3 - 2 * t);
}

/**
 * Blends one value for each Waypoint, such as how visible a part of the scene
 * is, with the same easing as the camera.
 */
export function blendByWaypoint(values: readonly number[], { from, to, t }: JourneyProgress) {
  return values[from] + (values[to] - values[from]) * ease(t);
}

/** The unit vector at local value `t` on the way from unit vector `a` to unit vector `b`. */
function turn(a: Vec3, b: Vec3, t: number): Vec3 {
  if (t === 0) return a;
  const mixed = [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
  const length = Math.hypot(...mixed) || 1;
  return [mixed[0] / length, mixed[1] / length, mixed[2] / length];
}

/** The point at local value `t` on the curve segment from point `from` to point `to`. */
function curvePoint(points: Vec3[], from: number, to: number, t: number): Vec3 {
  const p1 = points[from];
  const p2 = points[to];
  if (t === 0 || from === to) return p1;
  // At the ends of the curve, mirror the neighbor so the curve has no kink.
  const p0 = points[from - 1] ?? mirror(p2, p1);
  const p3 = points[to + 1] ?? mirror(p1, p2);
  const t2 = t * t;
  const t3 = t2 * t;
  const axis = (i: 0 | 1 | 2) =>
    0.5 *
    (2 * p1[i] +
      (p2[i] - p0[i]) * t +
      (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 +
      (3 * p1[i] - p0[i] - 3 * p2[i] + p3[i]) * t3);
  return [axis(0), axis(1), axis(2)];
}

/** Reflects `point` through `center`. */
function mirror(point: Vec3, center: Vec3): Vec3 {
  return [2 * center[0] - point[0], 2 * center[1] - point[1], 2 * center[2] - point[2]];
}

/** Turns a scroll position into Journey progress. */
export function journeyProgress(scroll: number, holdRanges: HoldRange[]): JourneyProgress {
  for (let i = 0; i < holdRanges.length - 1; i++) {
    const leave = holdRanges[i].end;
    const arrive = holdRanges[i + 1].start;
    if (scroll < arrive) {
      if (scroll <= leave) return { from: i, to: i, t: 0 };
      return { from: i, to: i + 1, t: (scroll - leave) / (arrive - leave) };
    }
  }
  const last = Math.max(holdRanges.length - 1, 0);
  return { from: last, to: last, t: 0 };
}

/** The Waypoint the visitor is at, or closest to, for the side rail and the distance readout. */
export function currentWaypoint({ from, to, t }: JourneyProgress): number {
  return t < 0.5 ? from : to;
}

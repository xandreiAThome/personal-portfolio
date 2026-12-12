/** Priority tiers for projected scene labels. Higher priority stays visible on overlap. */
export const LABEL_PRIORITY = {
  /** The star of the Project in view wins over every other label. */
  activeProjectStar: 25,
  /** Sun, Moon, and planet names always win over skill labels. */
  planet: 20,
  /** The stars of the Projects: as important as the planets. */
  projectStar: 20,
  /** Skill Constellation star labels. */
  skill: 10,
  /** Regional sky landmark captions (such as the Local Stellar Neighborhood): above background stars, below Project stars. */
  landmark: 10,
  /** Compass cardinal points and subtle reference marks. */
  cardinal: 5,
  /** The other real stars near the Sun: reference marks, like the compass points. */
  nearbyStar: 5,
} as const;

export interface ProjectedLabelBox {
  id: string;
  /** Center X in CSS pixels. */
  x: number;
  /** Center Y in CSS pixels. */
  y: number;
  width: number;
  height: number;
  /** Higher value wins when two boxes overlap. */
  priority: number;
}

export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface LabelOverlapOptions {
  /** Keep only labels whose box fits completely inside these viewport bounds. */
  safeBounds?: ScreenRect;
  /** Hide labels whose box intersects any chrome obstacle (nav bar, readout, rail). */
  avoidRects?: readonly ScreenRect[];
}

function boxesOverlap(a: ProjectedLabelBox, b: ProjectedLabelBox, padding: number): boolean {
  const halfW = (a.width + b.width) / 2 + padding;
  const halfH = (a.height + b.height) / 2 + padding;
  return Math.abs(a.x - b.x) < halfW && Math.abs(a.y - b.y) < halfH;
}

function rectOf(label: ProjectedLabelBox): ScreenRect {
  const hw = label.width / 2;
  const hh = label.height / 2;
  return {
    left: label.x - hw,
    top: label.y - hh,
    right: label.x + hw,
    bottom: label.y + hh,
  };
}

function fitsInside(box: ScreenRect, bounds: ScreenRect): boolean {
  return (
    box.left >= bounds.left &&
    box.right <= bounds.right &&
    box.top >= bounds.top &&
    box.bottom <= bounds.bottom
  );
}

function intersectsRect(a: ScreenRect, b: ScreenRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/**
 * Resolves overlapping 2D label boxes by priority (descending, stable by input
 * order on ties), also fading out labels outside `safeBounds` or colliding
 * with chrome `avoidRects`. Returns the set of label IDs that remain visible.
 */
export function resolveLabelOverlaps(
  labels: readonly ProjectedLabelBox[],
  padding = 4,
  options?: LabelOverlapOptions,
): Set<string> {
  const ranked = labels
    .map((label, index) => ({ label, index }))
    .sort((a, b) => b.label.priority - a.label.priority || a.index - b.index);

  const kept: ProjectedLabelBox[] = [];
  const visible = new Set<string>();
  const safeBounds = options?.safeBounds;
  const avoidRects = options?.avoidRects;

  for (const { label } of ranked) {
    const box = rectOf(label);
    if (safeBounds && !fitsInside(box, safeBounds)) continue;
    if (avoidRects?.some((rect) => intersectsRect(box, rect))) continue;
    if (kept.some((existing) => boxesOverlap(existing, label, padding))) continue;
    kept.push(label);
    visible.add(label.id);
  }

  return visible;
}

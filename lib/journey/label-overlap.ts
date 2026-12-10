/** Priority tiers for projected scene labels. Higher priority stays visible on overlap. */
export const LABEL_PRIORITY = {
  /** Sun, Moon, and planet names always win over skill labels. */
  planet: 20,
  /** Skill Constellation star labels. */
  skill: 10,
  /** Compass cardinal points and subtle reference marks. */
  cardinal: 5,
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

function boxesOverlap(a: ProjectedLabelBox, b: ProjectedLabelBox, padding: number): boolean {
  const halfW = (a.width + b.width) / 2 + padding;
  const halfH = (a.height + b.height) / 2 + padding;
  return Math.abs(a.x - b.x) < halfW && Math.abs(a.y - b.y) < halfH;
}

/**
 * Resolves overlapping 2D label boxes by priority (descending, stable by input
 * order on ties). Returns the set of label IDs that remain visible; any ID not
 * in the returned set should fade out.
 */
export function resolveLabelOverlaps(
  labels: readonly ProjectedLabelBox[],
  padding = 4,
): Set<string> {
  const ranked = labels
    .map((label, index) => ({ label, index }))
    .sort((a, b) => b.label.priority - a.label.priority || a.index - b.index);

  const kept: ProjectedLabelBox[] = [];
  const visible = new Set<string>();

  for (const { label } of ranked) {
    if (kept.some((existing) => boxesOverlap(existing, label, padding))) continue;
    kept.push(label);
    visible.add(label.id);
  }

  return visible;
}

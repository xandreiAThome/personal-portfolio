import rawIcons from "@/data/skill-icons.json";

export interface SkillIconData {
  readonly viewBox: readonly [number, number, number, number];
  readonly paths: readonly string[];
  readonly mode: "fill" | "stroke";
  readonly strokeWidth?: number;
}

/**
 * Fallback 4-pointed star-chart asterism for any skill without a mapped logo,
 * so adding a new skill to `content/sections/about.md` always renders cleanly.
 */
export const FALLBACK_STAR_ICON: SkillIconData = {
  viewBox: [0, 0, 24, 24],
  paths: ["M12 1.5L14.2 9.8L22.5 12L14.2 14.2L12 22.5L9.8 14.2L1.5 12L9.8 9.8Z"],
  mode: "fill",
};

const SKILL_ICONS: Readonly<Record<string, SkillIconData>> = rawIcons as unknown as Record<
  string,
  SkillIconData
>;

function normalizeSkillName(name: string): string {
  return name.trim().toLowerCase();
}

/** Whether `name` has a dedicated brand logo in the Skill Constellation registry. */
export function hasSkillIcon(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(SKILL_ICONS, normalizeSkillName(name));
}

/**
 * Returns the vector logo data for a skill name, falling back to a 4-pointed
 * star-chart asterism if the skill is not yet in the registry.
 */
export function skillIconFor(name: string): SkillIconData {
  const key = normalizeSkillName(name);
  return Object.prototype.hasOwnProperty.call(SKILL_ICONS, key)
    ? SKILL_ICONS[key]
    : FALLBACK_STAR_ICON;
}

/**
 * Draws a skill logo centered into a square 2D canvas context in solid white,
 * preserving its original aspect ratio inside `glyphRatio` of the canvas width.
 */
export function drawSkillIconToCanvas(
  ctx: CanvasRenderingContext2D,
  icon: SkillIconData,
  canvasSize: number,
  glyphRatio = 0.52,
): void {
  const [minX, minY, width, height] = icon.viewBox;
  const maxDim = Math.max(width, height, 1);
  const targetSize = canvasSize * glyphRatio;
  const scale = targetSize / maxDim;
  const offsetX = (canvasSize - width * scale) / 2 - minX * scale;
  const offsetY = (canvasSize - height * scale) / 2 - minY * scale;

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  if (icon.mode === "stroke") {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = icon.strokeWidth ?? 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const d of icon.paths) {
      ctx.stroke(new Path2D(d));
    }
  } else {
    ctx.fillStyle = "#ffffff";
    for (const d of icon.paths) {
      ctx.fill(new Path2D(d));
    }
  }

  ctx.restore();
}

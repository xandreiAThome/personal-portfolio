import { skillIconFor } from "@/features/sky/lib/skill-icons";
import { cn } from "@/shared/lib/utils";

interface SkillIconProps {
  /** Skill name from `content/sections/about.md`. */
  name: string;
  className?: string;
}

/**
 * Monochrome inline SVG logo for a skill, styled with `currentColor` to match
 * the "Star chart" ink. Decorative: always paired with the visible skill label.
 */
export function SkillIcon({ name, className }: SkillIconProps) {
  const icon = skillIconFor(name);
  const viewBox = icon.viewBox.join(" ");

  return (
    <svg
      viewBox={viewBox}
      aria-hidden="true"
      focusable="false"
      className={cn("size-3.5 shrink-0", className)}
      fill={icon.mode === "stroke" ? "none" : "currentColor"}
      stroke={icon.mode === "stroke" ? "currentColor" : "none"}
      strokeWidth={icon.mode === "stroke" ? (icon.strokeWidth ?? 2) : undefined}
      strokeLinecap={icon.mode === "stroke" ? "round" : undefined}
      strokeLinejoin={icon.mode === "stroke" ? "round" : undefined}
    >
      {icon.paths.map((d, index) => (
        <path key={index} d={d} />
      ))}
    </svg>
  );
}

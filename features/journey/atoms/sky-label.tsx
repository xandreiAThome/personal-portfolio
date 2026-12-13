import { cn } from "@/shared/lib/utils";

interface SkyLabelProps {
  children: React.ReactNode;
  /** Moves the label down (positive) or up (negative) from its point, in CSS pixels. */
  offset?: number;
  /** Brighter, for the label the visitor asked for. Ignored for landmark labels. */
  strong?: boolean;
  /**
   * "landmark": a regional caption (such as the Local Stellar Neighborhood),
   * set in display serif italic with a short rule beneath, so it reads as a
   * place rather than as one more star name. Default: a star name.
   */
  variant?: "default" | "landmark";
}

/** A small name next to an object in the 3D scene, like a label on a star chart. */
export function SkyLabel({ children, offset = 0, strong = false, variant = "default" }: SkyLabelProps) {
  const landmark = variant === "landmark";
  return (
    <span
      className={cn(
        "block whitespace-nowrap select-none pointer-events-none [text-shadow:0_1px_12px_rgb(5_6_12/0.95),0_0_6px_rgb(5_6_12/0.9)]",
        landmark
          ? "font-display text-[16px] font-normal italic leading-[1.15] tracking-[0.01em] text-foreground/90"
          : cn("data-label", strong ? "text-foreground" : "text-[10px] text-muted-foreground"),
      )}
      style={{ transform: `translateY(${offset}px)` }}
    >
      {children}
      {landmark && <span aria-hidden className="mx-auto mt-1 block h-px w-8 bg-tick/70" />}
    </span>
  );
}

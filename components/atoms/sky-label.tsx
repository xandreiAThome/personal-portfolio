import { cn } from "@/lib/utils";

interface SkyLabelProps {
  children: React.ReactNode;
  /** Moves the label down (positive) or up (negative) from its point, in CSS pixels. */
  offset?: number;
  /** Brighter, for the label the visitor asked for. */
  strong?: boolean;
}

/** A small name next to an object in the 3D scene. */
export function SkyLabel({ children, offset = 0, strong = false }: SkyLabelProps) {
  return (
    <span
      className={cn(
        "block whitespace-nowrap select-none pointer-events-none font-mono uppercase tracking-[0.2em]",
        strong ? "text-[11px] text-foreground/95" : "text-[10px] text-foreground/60",
      )}
      style={{ transform: `translateY(${offset}px)` }}
    >
      {children}
    </span>
  );
}

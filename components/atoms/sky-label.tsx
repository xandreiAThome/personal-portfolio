import { cn } from "@/lib/utils";

interface SkyLabelProps {
  children: React.ReactNode;
  /** Moves the label down (positive) or up (negative) from its point, in CSS pixels. */
  offset?: number;
  /** Brighter, for the label the visitor asked for. */
  strong?: boolean;
}

/** A small name next to an object in the 3D scene, like a label on a star chart. */
export function SkyLabel({ children, offset = 0, strong = false }: SkyLabelProps) {
  return (
    <span
      className={cn(
        "data-label block whitespace-nowrap select-none pointer-events-none [text-shadow:0_1px_12px_rgb(5_6_12/0.95),0_0_6px_rgb(5_6_12/0.9)]",
        strong ? "text-foreground" : "text-[10px] text-muted-foreground",
      )}
      style={{ transform: `translateY(${offset}px)` }}
    >
      {children}
    </span>
  );
}

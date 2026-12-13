import type React from "react";
import { cn } from "@/shared/lib/utils";

interface FrameCornersProps {
  /**
   * The frame is one link or button: the ticks grow on hover and keyboard focus.
   * Give the framed element the `group/frame` class.
   */
  interactive?: boolean;
  className?: string;
}

/**
 * The corner ticks of a frame: a short L at each corner, like a plate in a
 * star atlas. Put it inside an element with `relative` and a hairline border.
 */
export function FrameCorners({ interactive = false, className }: FrameCornersProps) {
  const corner = cn(
    "pointer-events-none absolute size-2 border-tick",
    interactive &&
      "motion-safe:transition-[width,height] motion-safe:duration-300 motion-safe:group-hover/frame:size-3.5 motion-safe:group-focus-visible/frame:size-3.5 motion-safe:group-has-[:focus-visible]/frame:size-3.5",
  );
  return (
    <span aria-hidden="true" className={cn("pointer-events-none", className)}>
      <span className={cn(corner, "-left-px -top-px border-l border-t")} />
      <span className={cn(corner, "-right-px -top-px border-r border-t")} />
      <span className={cn(corner, "-bottom-px -left-px border-b border-l")} />
      <span className={cn(corner, "-bottom-px -right-px border-b border-r")} />
    </span>
  );
}

/** The label strip on the top edge of a frame, such as "Fig. 01 · M42 · NGC 1976". */
export function FrameLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "data-label absolute -top-2 left-4 z-10 bg-background px-2 leading-4 text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

interface FrameProps extends React.ComponentProps<"div"> {
  /** The text of the label strip on the top edge. */
  label?: React.ReactNode;
}

/** A 1 px hairline frame with corner ticks and an optional label strip. */
export function Frame({ label, className, children, ...props }: FrameProps) {
  return (
    <div className={cn("relative border border-hairline", className)} {...props}>
      <FrameCorners />
      {label && <FrameLabel>{label}</FrameLabel>}
      {children}
    </div>
  );
}

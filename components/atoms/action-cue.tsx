import type { LucideIcon } from "lucide-react";
import { cn } from "@/shared/lib/utils";

interface ActionCueProps {
  /** Plain words that say what a click does, such as "See project details". */
  label: string;
  /** The icon after the label, such as `ArrowRight`. */
  icon: LucideIcon;
  /** Fills the width of its container, for phones and the Intro Plate. */
  block?: boolean;
  className?: string;
}

/**
 * The visible button-like bar inside a clickable Plate or card. It is only a
 * visual part: put it inside the one link or button that handles the click,
 * and give that element the `group` class. It fills with the accent on hover
 * and keyboard focus.
 */
export function ActionCue({ label, icon: Icon, block = false, className }: ActionCueProps) {
  return (
    <span
      className={cn(
        "items-center justify-between gap-3 border border-accent/70 px-3.5 py-2 text-sm font-medium leading-5 text-accent",
        "transition-[color,background-color,border-color,scale] duration-300",
        "group-hover:border-accent group-hover:bg-accent group-hover:text-accent-foreground",
        "group-focus-visible:border-accent group-focus-visible:bg-accent group-focus-visible:text-accent-foreground",
        "motion-safe:group-active:scale-[0.98]",
        block ? "flex w-full" : "inline-flex",
        className,
      )}
    >
      {label}
      <Icon
        aria-hidden="true"
        className="size-4 shrink-0 transition-transform duration-300 motion-safe:group-hover:scale-110 motion-safe:group-focus-visible:scale-110"
      />
    </span>
  );
}

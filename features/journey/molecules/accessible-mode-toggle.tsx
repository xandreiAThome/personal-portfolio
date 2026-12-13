"use client";

import { FrameCorners } from "@/shared/ui/frame";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { cn } from "@/shared/lib/utils";

/**
 * Shown only when the visitor's device asks for reduced motion and WebGL is
 * available. The site prefers the 3D Journey first, while letting the visitor
 * switch to the static accessible layout (and back) in one click.
 */
export function AccessibleModeToggle() {
  const { accessibleMode, setAccessibleMode, canToggleAccessibleMode } = useJourney();

  if (!canToggleAccessibleMode) return null;

  return (
    <div className="fixed top-16 left-4 z-40 md:top-20 md:left-6">
      <button
        type="button"
        aria-pressed={accessibleMode}
        onClick={() => setAccessibleMode(!accessibleMode)}
        title={
          accessibleMode
            ? "Switch back to the 3D Journey"
            : "Reduced motion detected — switch to static accessible mode"
        }
        className={cn(
          "group relative flex items-center gap-2 border border-hairline bg-background/75 px-3 py-1.5 backdrop-blur-[2px] transition-colors cursor-pointer",
          "data-label text-[10px] hover:border-accent/60 hover:text-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent",
          accessibleMode ? "text-accent" : "text-muted-foreground",
        )}
      >
        <FrameCorners />
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 rounded-full transition-colors",
            accessibleMode ? "bg-accent" : "bg-foreground/50 group-hover:bg-accent",
          )}
        />
        <span>{accessibleMode ? "3D Journey" : "Accessible mode"}</span>
      </button>
    </div>
  );
}

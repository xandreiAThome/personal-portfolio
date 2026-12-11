"use client";

import { ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { FrameCorners } from "@/components/atoms/frame";
import { useJourney } from "@/components/organisms/journey-provider";
import type { ItemWaypointId } from "@/lib/journey/timeline";

/** The names in the entry bar's labels, for each Section with entries. */
const ENTRY_NAMES: Record<ItemWaypointId, { sectionName: string; singular: string }> = {
  projects: { sectionName: "Projects", singular: "project" },
  astrophotos: { sectionName: "Astrophotos", singular: "astrophoto" },
};

/**
 * The entry bar: a fixed Star-chart bar at the bottom of the screen, shown
 * while a Project or Astrophoto Entry is open. Keeps Overview,
 * Prev, item counter, and Next anchored in place so rapid horizontal browsing
 * never shifts under the cursor.
 */
export function EntryBar() {
  const { sceneMode, shownEntry, entryCounts, stepEntry, exitEntry } = useJourney();

  if (sceneMode !== "live" || !shownEntry) return null;

  const { section, index } = shownEntry;
  const total = entryCounts[section];
  if (total <= 0) return null;

  const { sectionName, singular } = ENTRY_NAMES[section];
  const counter = `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;

  return (
    <nav
      aria-label={`${sectionName} navigation`}
      className="fixed inset-x-3 bottom-3 z-40 md:inset-x-auto md:bottom-6 md:left-1/2 md:-translate-x-1/2"
    >
      <div className="relative flex items-center justify-between gap-2 border border-hairline bg-background/80 px-3 py-2 backdrop-blur-[2px] md:gap-4 md:px-4">
        <FrameCorners />
        <button
          type="button"
          onClick={exitEntry}
          aria-label={`Back to ${sectionName} overview`}
          className="data-label flex cursor-pointer items-center gap-1.5 text-[10px] text-muted-foreground transition-colors hover:text-accent focus-visible:text-accent focus-visible:outline-none"
        >
          <ArrowUp aria-hidden="true" className="size-3.5 shrink-0" />
          <span>{sectionName}</span>
        </button>

        <span aria-hidden="true" className="h-3.5 w-px bg-hairline" />

        <div className="flex items-center gap-2 md:gap-3">
          <button
            type="button"
            onClick={() => stepEntry(-1)}
            disabled={total <= 1}
            aria-label={`Previous ${singular}`}
            className="flex h-6 w-6 cursor-pointer items-center justify-center border border-hairline/80 text-foreground transition-colors hover:border-accent hover:text-accent focus-visible:border-accent focus-visible:text-accent focus-visible:outline-none disabled:cursor-default disabled:opacity-40"
          >
            <ArrowLeft aria-hidden="true" className="size-3.5" />
          </button>

          <span
            aria-live="polite"
            className="min-w-[4.5ch] text-center font-mono text-[11px] tabular-nums text-accent"
          >
            {counter}
          </span>

          <button
            type="button"
            onClick={() => stepEntry(1)}
            disabled={total <= 1}
            aria-label={`Next ${singular}`}
            className="flex h-6 w-6 cursor-pointer items-center justify-center border border-hairline/80 text-foreground transition-colors hover:border-accent hover:text-accent focus-visible:border-accent focus-visible:text-accent focus-visible:outline-none disabled:cursor-default disabled:opacity-40"
          >
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </button>
        </div>
      </div>
    </nav>
  );
}

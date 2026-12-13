"use client";

import { ArrowLeft, ArrowRight, ArrowUp, ChevronsUp, Mouse } from "lucide-react";
import { FrameCorners } from "@/shared/ui/frame";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { entryScrollHint } from "@/features/journey/lib/entry-view";
import type { ItemWaypointId, JourneyTimeline } from "@/features/journey/lib/timeline";
import { WAYPOINTS } from "@/features/journey/lib/waypoints";

/** The names in the entry bar's labels, for each Section with entries. */
const ENTRY_NAMES: Record<ItemWaypointId, { sectionName: string; singular: string }> = {
  projects: { sectionName: "Projects", singular: "project" },
  astrophotos: { sectionName: "Astrophotos", singular: "astrophoto" },
};

/** The label of the first Section after `section` that the Journey has, such as "Contact". */
function nextSectionLabel(timeline: JourneyTimeline, section: ItemWaypointId): string {
  const after = WAYPOINTS.slice(WAYPOINTS.findIndex((w) => w.sectionId === section) + 1);
  return (after.find((w) => timeline.holdOf(w.sectionId)) ?? after[after.length - 1]).label;
}

/**
 * The entry bar: a fixed Star-chart bar at the bottom of the screen, shown
 * while a Project or Astrophoto Entry is open. Keeps Overview,
 * Prev, item counter, and Next anchored in place so rapid horizontal browsing
 * never shifts under the cursor. A hint says where the next scroll goes:
 * at the right end on wide screens, on a second line on phones.
 */
export function EntryBar() {
  const { sceneMode, shownEntry, entryCounts, stepEntry, exitEntry, timeline } = useJourney();

  if (sceneMode !== "live" || !shownEntry) return null;

  const { section, index } = shownEntry;
  const total = entryCounts[section];
  if (total <= 0) return null;

  const { sectionName, singular } = ENTRY_NAMES[section];
  const counter = `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
  const hint = { section, index, count: total, nextSectionLabel: nextSectionLabel(timeline, section) };

  return (
    <nav
      aria-label={`${sectionName} navigation`}
      className="fixed inset-x-3 bottom-3 z-40 md:inset-x-auto md:bottom-6 md:left-1/2 md:-translate-x-1/2"
    >
      <div className="relative border border-hairline bg-background/80 px-3 py-2 backdrop-blur-[2px] md:px-4">
        <FrameCorners />
        <div className="flex items-center justify-between gap-2 md:gap-4">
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
              className="min-w-[4.5ch] text-center text-[11px] tabular-nums text-accent"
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

          <span aria-hidden="true" className="hidden h-3.5 w-px bg-hairline md:block" />
          <p className="hidden items-center gap-2 text-xs text-muted-foreground md:flex">
            <Mouse aria-hidden="true" className="size-3.5 shrink-0" />
            {entryScrollHint({ ...hint, touch: false })}
          </p>
        </div>
        <p className="mt-1.5 flex items-center justify-center gap-1.5 border-t border-hairline/60 pt-1.5 text-xs text-muted-foreground md:hidden">
          <ChevronsUp aria-hidden="true" className="size-3.5 shrink-0" />
          {entryScrollHint({ ...hint, touch: true })}
        </p>
      </div>
    </nav>
  );
}

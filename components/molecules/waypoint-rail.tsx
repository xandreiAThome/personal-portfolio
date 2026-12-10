"use client";

import { cn } from "@/lib/utils";
import { useJourney } from "@/components/organisms/journey-provider";

/** A thin rail on the side of the screen with one mark for each Waypoint. */
export function WaypointRail() {
  const { waypoints, current, flyTo } = useJourney();
  if (waypoints.length === 0) return null;

  return (
    <nav
      aria-label="Journey"
      className="fixed right-1 sm:right-6 top-1/2 -translate-y-1/2 z-40"
    >
      <ol className="relative flex flex-col gap-6 before:absolute before:inset-y-1 before:left-1/2 before:w-px before:-translate-x-1/2 before:bg-white/15">
        {waypoints.map((waypoint, index) => {
          const active = index === current;
          return (
            <li key={waypoint.sectionId} className="relative flex justify-center">
              <a
                href={`#${waypoint.sectionId}`}
                onClick={(event) => {
                  event.preventDefault();
                  flyTo(index);
                }}
                aria-current={active ? "step" : undefined}
                className="group flex items-center p-1 cursor-pointer focus:outline-none"
              >
                <span
                  className={cn(
                    "block rounded-full transition-all duration-500",
                    active
                      ? "size-3 bg-primary shadow-[0_0_12px_var(--primary)]"
                      : "size-2 bg-white/40 group-hover:bg-white group-focus-visible:bg-white",
                  )}
                />
                <span
                  className={cn(
                    "absolute right-full mr-3 whitespace-nowrap font-mono text-[10px] uppercase tracking-widest",
                    "transition-opacity duration-300",
                    active
                      ? "text-primary-text opacity-0 sm:opacity-100"
                      : "text-foreground/60 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                  )}
                >
                  {waypoint.label}
                </span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

"use client";

import { cn } from "@/lib/utils";
import { useJourney } from "@/components/organisms/journey-provider";

/**
 * A thin rail on the side of the screen with one tick for each Waypoint,
 * like the scale on the edge of a star chart. The current Waypoint has a
 * longer amber tick.
 */
export function WaypointRail() {
  const { waypoints, current, flyTo } = useJourney();
  if (waypoints.length === 0) return null;

  return (
    <nav
      aria-label="Journey"
      className="fixed right-1 sm:right-6 top-1/2 -translate-y-1/2 z-40"
    >
      <ol className="relative flex flex-col gap-6 before:absolute before:inset-y-1 before:right-[11px] before:w-px before:bg-hairline">
        {waypoints.map((waypoint, index) => {
          const active = index === current;
          return (
            <li key={waypoint.sectionId} className="relative flex justify-end">
              <a
                href={`#${waypoint.sectionId}`}
                onClick={(event) => {
                  event.preventDefault();
                  flyTo(index);
                }}
                aria-current={active ? "step" : undefined}
                className="group flex h-6 w-6 items-center justify-end cursor-pointer"
              >
                <span
                  className={cn(
                    "block h-px transition-all duration-500",
                    active
                      ? "w-6 bg-accent"
                      : "w-3 bg-tick group-hover:w-5 group-hover:bg-foreground group-focus-visible:bg-foreground",
                  )}
                />
                <span
                  className={cn(
                    "data-label absolute right-full mr-3 whitespace-nowrap transition-opacity duration-300",
                    active
                      ? "text-accent opacity-0 sm:opacity-100"
                      : "text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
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

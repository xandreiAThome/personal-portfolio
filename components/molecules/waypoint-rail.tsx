"use client";

import { cn } from "@/lib/utils";
import { useJourney } from "@/components/organisms/journey-provider";

/**
 * A thin rail on the side of the screen with one tick for each Waypoint,
 * like the scale on the edge of a star chart. The current Waypoint has a
 * longer amber tick, and sub-stops (such as Skill Constellation under About)
 * appear as shorter clickable sub-ticks that highlight in dim amber.
 */
export function WaypointRail() {
  const { waypoints, current, activeStop, flyToStop, sceneMode } = useJourney();
  if (waypoints.length === 0) return null;

  return (
    <nav
      aria-label="Journey"
      className="fixed right-1 sm:right-6 top-1/2 -translate-y-1/2 z-40"
    >
      <ol className="relative flex flex-col gap-6 before:absolute before:inset-y-1 before:right-[11px] before:w-px before:bg-hairline">
        {waypoints.map((waypoint, index) => {
          const isSkillsActive = waypoint.sectionId === "about" && activeStop === "skills";
          const active = index === current && !isSkillsActive;
          const showSkillsSubTick = waypoint.sectionId === "about" && sceneMode === "live";

          return (
            <li
              key={waypoint.sectionId}
              className="relative flex flex-col items-end"
            >
              <a
                href={`#${waypoint.sectionId}`}
                onClick={(event) => {
                  event.preventDefault();
                  flyToStop(waypoint.sectionId);
                }}
                aria-current={active ? "step" : undefined}
                className="group relative flex h-6 w-6 items-center justify-end cursor-pointer"
              >
                <span
                  className={cn(
                    "block h-px transition-all duration-500",
                    active
                      ? "w-6 bg-accent"
                      : isSkillsActive
                        ? "w-3.5 bg-accent/45 group-hover:w-5 group-hover:bg-foreground group-focus-visible:bg-foreground"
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

              {showSkillsSubTick && (
                <button
                  type="button"
                  onClick={() => flyToStop("skills")}
                  aria-current={isSkillsActive ? "step" : undefined}
                  className="group relative mt-1.5 flex h-4 w-6 items-center justify-end cursor-pointer focus-visible:outline-none"
                >
                  <span
                    className={cn(
                      "block h-px transition-all duration-500",
                      isSkillsActive
                        ? "w-4 bg-accent/70"
                        : "w-2 bg-tick/80 group-hover:w-3.5 group-hover:bg-foreground group-focus-visible:w-3.5 group-focus-visible:bg-foreground",
                    )}
                  />
                  <span
                    className={cn(
                      "data-label absolute right-full mr-3 whitespace-nowrap text-[10px] transition-opacity duration-300",
                      isSkillsActive
                        ? "text-accent/80 opacity-0 sm:opacity-100"
                        : "text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                    )}
                  >
                    Skill Constellation
                  </span>
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

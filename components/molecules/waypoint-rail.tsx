"use client";

import { cn } from "@/lib/utils";
import { useJourney } from "@/components/organisms/journey-provider";
import {
  astrophotoStopId,
  astrophotoStopIndex,
  projectStopId,
  projectStopIndex,
} from "@/lib/journey/step-scroll";

interface WaypointRailProps {
  /** The title of each Project, in `order`: one small tick under Projects for each. */
  projectTitles?: readonly string[];
  /** The object name of each Astrophoto, in `order`: one small tick under Astrophotos for each. */
  astrophotoNames?: readonly string[];
}

/**
 * A thin rail on the side of the screen with one tick for each Waypoint,
 * like the scale on the edge of a star chart. The current Waypoint has a
 * longer amber tick, and sub-stops (Skill Constellation under About, each
 * Project under Projects and each Astrophoto under Astrophotos) appear as
 * shorter clickable sub-ticks that highlight in dim amber.
 */
export function WaypointRail({ projectTitles = [], astrophotoNames = [] }: WaypointRailProps) {
  const { waypoints, current, activeStop, flyToStop, sceneMode } = useJourney();
  if (waypoints.length === 0) return null;
  const activeProject = projectStopIndex(activeStop);
  const activeAstrophoto = astrophotoStopIndex(activeStop);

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
                <SubTick
                  label="Skill Constellation"
                  active={isSkillsActive}
                  onSelect={() => flyToStop("skills")}
                />
              )}

              {waypoint.sectionId === "projects" && sceneMode === "live" && (
                <ol aria-label="Projects" className="flex flex-col items-end">
                  {projectTitles.map((title, i) => (
                    <li key={title}>
                      <SubTick
                        label={title}
                        active={activeProject === i}
                        compact
                        onSelect={() => flyToStop(projectStopId(i))}
                      />
                    </li>
                  ))}
                </ol>
              )}

              {waypoint.sectionId === "astrophotos" && sceneMode === "live" && (
                <ol aria-label="Astrophotos" className="flex flex-col items-end">
                  {astrophotoNames.map((name, i) => (
                    <li key={`${name}-${i}`}>
                      <SubTick
                        label={name}
                        active={activeAstrophoto === i}
                        compact
                        onSelect={() => flyToStop(astrophotoStopId(i))}
                      />
                    </li>
                  ))}
                </ol>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** A short clickable tick under a Waypoint, for a stop inside it. */
function SubTick({
  label,
  active,
  compact = false,
  onSelect,
}: {
  label: string;
  active: boolean;
  /** A tighter tick, for a run of many stops such as the Projects. */
  compact?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "step" : undefined}
      className={cn(
        "group relative flex w-6 items-center justify-end cursor-pointer focus-visible:outline-none",
        compact ? "mt-0.5 h-3" : "mt-1.5 h-4",
      )}
    >
      <span
        className={cn(
          "block h-px transition-all duration-500",
          active
            ? "w-4 bg-accent/70"
            : "w-2 bg-tick/80 group-hover:w-3.5 group-hover:bg-foreground group-focus-visible:w-3.5 group-focus-visible:bg-foreground",
        )}
      />
      <span
        className={cn(
          "data-label absolute right-full mr-3 whitespace-nowrap text-[10px] transition-opacity duration-300",
          active
            ? "text-accent/80 opacity-0 sm:opacity-100"
            : "text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
        )}
      >
        {label}
      </span>
    </button>
  );
}

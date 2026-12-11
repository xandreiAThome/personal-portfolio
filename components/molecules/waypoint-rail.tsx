"use client";

import { cn } from "@/lib/utils";
import { useJourney } from "@/components/organisms/journey-provider";

interface WaypointRailProps {
  /** The title of each Project, in `order`: shown as contextual sub-ticks while inspecting Projects. */
  projectTitles?: readonly string[];
  /** The object name of each Astrophoto, in `order`: shown as contextual sub-ticks while inspecting Astrophotos. */
  astrophotoNames?: readonly string[];
}

/**
 * A thin rail on the side of the screen with one tick for each Waypoint,
 * like the scale on the edge of a star chart. The current Waypoint has a
 * longer amber tick. Skill Constellation sits under About; Project and
 * Astrophoto sub-ticks expand contextually while inspecting entries inside
 * that section (and clicking the main tick returns to the section Intro).
 */
export function WaypointRail({ projectTitles = [], astrophotoNames = [] }: WaypointRailProps) {
  const { waypoints, current, activeStop, inspectedEntry, flyToStop, enterEntry, sceneMode } = useJourney();
  if (waypoints.length === 0) return null;

  const activeProject = inspectedEntry?.section === "projects" ? inspectedEntry.index : null;
  const activeAstrophoto = inspectedEntry?.section === "astrophotos" ? inspectedEntry.index : null;

  return (
    <nav
      aria-label="Journey"
      className="fixed right-1 sm:right-6 top-1/2 -translate-y-1/2 z-40"
    >
      <ol className="relative flex flex-col gap-6 before:absolute before:inset-y-1 before:right-[11px] before:w-px before:bg-hairline">
        {waypoints.map((waypoint, index) => {
          const isSkillsActive = waypoint.sectionId === "about" && activeStop === "skills";
          const isInspectingThis =
            (waypoint.sectionId === "projects" && activeProject !== null) ||
            (waypoint.sectionId === "astrophotos" && activeAstrophoto !== null);
          const subActive = isSkillsActive || isInspectingThis;
          const active = index === current && !subActive;
          const showSkillsSubTick = waypoint.sectionId === "about" && sceneMode === "live";
          const showProjectSubTicks =
            waypoint.sectionId === "projects" && sceneMode === "live" && activeProject !== null;
          const showAstrophotoSubTicks =
            waypoint.sectionId === "astrophotos" && sceneMode === "live" && activeAstrophoto !== null;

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
                      : subActive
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

              {showProjectSubTicks && (
                <ol aria-label="Projects" className="flex flex-col items-end">
                  {projectTitles.map((title, i) => (
                    <li key={title}>
                      <SubTick
                        label={title}
                        active={activeProject === i}
                        compact
                        onSelect={() => enterEntry({ section: "projects", index: i })}
                      />
                    </li>
                  ))}
                </ol>
              )}

              {showAstrophotoSubTicks && (
                <ol aria-label="Astrophotos" className="flex flex-col items-end">
                  {astrophotoNames.map((name, i) => (
                    <li key={`${name}-${i}`}>
                      <SubTick
                        label={name}
                        active={activeAstrophoto === i}
                        compact
                        onSelect={() => enterEntry({ section: "astrophotos", index: i })}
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

/** A short clickable tick under a Waypoint, for the Skill Constellation Hold or an entry inside it. */
function SubTick({
  label,
  active,
  compact = false,
  onSelect,
}: {
  label: string;
  active: boolean;
  /** A tighter tick, for a run of many entries such as the Projects. */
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

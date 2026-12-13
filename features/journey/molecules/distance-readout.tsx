"use client";

import { useEffect, useRef } from "react";
import { FrameCorners } from "@/shared/ui/frame";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { activeArrival, arrivalReadout } from "@/features/journey/lib/arrival";
import { entryReadout, sampleEntryView } from "@/features/journey/lib/entry-view";
import { EARTH_ORBIT_DISTANCE_KM, formatFlightDistance, liveReadout } from "@/features/journey/lib/readout-text";
import { isAboutHold, isHoldAt, isSkillsHold, sampleTimeline } from "@/features/journey/lib/timeline";
import { WAYPOINTS, type WaypointId } from "@/features/journey/lib/waypoints";
import { formatManilaTime } from "@/features/sky/lib/readout";
import { cn } from "@/shared/lib/utils";

const WAYPOINT_READOUT = Object.fromEntries(
  WAYPOINTS.map((w) => [w.sectionId, w.readout]),
) as Record<WaypointId, string>;

interface DistanceReadoutProps {
  /** Readout text that depends on the content, such as the range of the Project stars or deep-sky targets. */
  readouts?: Partial<Record<WaypointId, string>>;
  /** One readout for each Astrophoto, in `order`, such as "Great Orion Nebula · 1,350 light-years". */
  astrophotoReadouts?: readonly string[];
}

/**
 * Shows the real distance from Earth for the current Waypoint and counts live
 * during vertical Flights and Entry views. At the Home Sky it
 * shows Manila local time; in Earth orbit it shows "Earth orbit" beneath
 * "36,000 km"; at Projects/Astrophotos Intro it shows the regional range; while
 * in an Entry it shows that star or deep-sky object; at Contact it shows
 * the camera's distance from Earth, outside the Milky Way.
 */
export function DistanceReadout({ readouts, astrophotoReadouts }: DistanceReadoutProps) {
  const {
    waypoints,
    current,
    skyTime,
    activeAstrophoto,
    timeline,
    frame,
    entryViewRef,
    sceneMode,
    distances,
    canToggleAccessibleMode,
    arrivalRef,
  } = useJourney();
  const valueRef = useRef<HTMLDivElement>(null);
  const subtextRef = useRef<HTMLDivElement>(null);

  const waypoint = waypoints[current];
  const astrophotoReadout =
    waypoint?.sectionId === "astrophotos" && activeAstrophoto !== null
      ? astrophotoReadouts?.[activeAstrophoto]
      : undefined;
  const staticText =
    astrophotoReadout ?? (waypoint ? readouts?.[waypoint.sectionId] ?? waypoint.readout : "");
  const manilaLabel = `Sky above Manila at ${formatManilaTime(skyTime)}`;

  useEffect(() => {
    const show = (value: string, detail: string | null) => {
      const valueEl = valueRef.current;
      if (valueEl && valueEl.textContent !== value) valueEl.textContent = value;
      const el = subtextRef.current;
      if (!el) return;
      if (detail) {
        if (el.textContent !== detail) el.textContent = detail;
        el.style.display = "";
      } else {
        el.style.display = "none";
      }
    };
    // Without the live scene, show the Waypoint's readout, also after leaving the live scene mid-Journey.
    if (sceneMode !== "live") {
      show(staticText, waypoint?.sectionId === "home" ? manilaLabel : null);
      return;
    }
    const orbitText = formatFlightDistance(EARTH_ORBIT_DISTANCE_KM);

    let raf = 0;
    const tick = () => {
      const arrival = activeArrival(arrivalRef.current, timeline, frame.current);
      if (arrival) {
        const { value, detail } = arrivalReadout(arrival.s);
        show(value, detail);
      } else if (frame.current.inAnchoredStretch) {
        const entryView = sampleEntryView(entryViewRef.current, performance.now());
        const entryLive = entryReadout(entryView, distances);
        if (entryLive) {
          show(entryLive.value, entryLive.detail);
        } else {
          const sample = sampleTimeline(timeline, frame.current.scrollScreens);
          const live = liveReadout(sample, distances);
          if (live) show(live.value, live.detail);
          else if (isHoldAt(sample, "home")) show(readouts?.home ?? WAYPOINT_READOUT.home, manilaLabel);
          else if (isAboutHold(sample)) show(orbitText, "Earth orbit");
          else if (isSkillsHold(sample)) show(readouts?.about ?? WAYPOINT_READOUT.about, null);
          else if (isHoldAt(sample, "projects")) {
            show(readouts?.projects ?? WAYPOINT_READOUT.projects, "Local Stellar Neighborhood");
          } else if (isHoldAt(sample, "astrophotos")) {
            const value = readouts?.astrophotos ?? WAYPOINT_READOUT.astrophotos;
            show(value, value === WAYPOINT_READOUT.astrophotos ? null : "Deep sky");
          }
        }
      } else {
        show(staticText, waypoint?.sectionId === "home" ? manilaLabel : null);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [
    sceneMode,
    timeline,
    frame,
    entryViewRef,
    arrivalRef,
    distances,
    readouts,
    staticText,
    manilaLabel,
    waypoint?.sectionId,
  ]);

  if (!waypoint) return null;

  return (
    <div
      className={cn(
        "fixed top-16 right-4 md:top-auto md:bottom-6 md:right-6 z-40 pointer-events-none border border-hairline bg-background/75 px-3.5 py-2.5 md:px-4 md:py-3 backdrop-blur-[2px]",
        // On phones, leave room for the accessible-mode toggle at the top left.
        canToggleAccessibleMode && "max-w-[calc(100vw-11rem)] md:max-w-none",
      )}
    >
      <FrameCorners />
      <div className="data-label text-[10px] text-muted-foreground">Distance from Earth</div>
      <div ref={valueRef} className="mt-1 text-xs md:text-sm tabular-nums text-accent">
        {staticText}
      </div>
      <div
        ref={subtextRef}
        className="mt-1 text-[10px] md:text-[11px] tabular-nums text-muted-foreground"
        style={{ display: waypoint.sectionId === "home" ? undefined : "none" }}
      >
        {manilaLabel}
      </div>
    </div>
  );
}

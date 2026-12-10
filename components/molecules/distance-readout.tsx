"use client";

import { useJourney } from "@/components/organisms/journey-provider";
import type { WaypointId } from "@/lib/journey/waypoints";
import { formatManilaTime } from "@/lib/sky/readout";

interface DistanceReadoutProps {
  /** Readout text that depends on the content, such as the range of the Project stars. */
  readouts?: Partial<Record<WaypointId, string>>;
  /** One readout for each Astrophoto, in `order`, such as "M42 · 1,350 light-years". */
  astrophotoReadouts?: readonly string[];
}

/**
 * Shows the real distance from Earth for the current Waypoint. At the Home
 * Sky, it also shows the Manila time of the sky. At the Astrophotos, it
 * shows the object of the Astrophoto in view.
 */
export function DistanceReadout({ readouts, astrophotoReadouts }: DistanceReadoutProps) {
  const { waypoints, current, visitTime, activeAstrophoto } = useJourney();
  const waypoint = waypoints[current];
  if (!waypoint) return null;
  const astrophotoReadout =
    waypoint.sectionId === "astrophotos" ? astrophotoReadouts?.[activeAstrophoto] : undefined;

  return (
    <div
      className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 pointer-events-none rounded-md border border-white/10 bg-background/50 px-3 py-2 backdrop-blur-md font-mono"
    >
      <div className="text-[9px] uppercase tracking-[0.25em] text-foreground/50">
        Distance from Earth
      </div>
      <div className="text-sm text-foreground/90 tabular-nums">
        {astrophotoReadout ?? readouts?.[waypoint.sectionId] ?? waypoint.readout}
      </div>
      {waypoint.sectionId === "home" && (
        <div className="mt-1 text-[11px] text-foreground/60 tabular-nums">
          Sky above Manila at {formatManilaTime(visitTime)}
        </div>
      )}
    </div>
  );
}

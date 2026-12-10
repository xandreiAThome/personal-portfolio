"use client";

import { FrameCorners } from "@/components/atoms/frame";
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
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 pointer-events-none border border-hairline bg-background/80 px-4 py-3">
      <FrameCorners />
      <div className="data-label text-[10px] text-muted-foreground">Distance from Earth</div>
      <div className="mt-1 font-mono text-sm tabular-nums text-accent">
        {astrophotoReadout ?? readouts?.[waypoint.sectionId] ?? waypoint.readout}
      </div>
      {waypoint.sectionId === "home" && (
        <div className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
          Sky above Manila at {formatManilaTime(visitTime)}
        </div>
      )}
    </div>
  );
}

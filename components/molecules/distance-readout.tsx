"use client";

import { useJourney } from "@/components/organisms/journey-provider";

/** Shows the real distance from Earth for the current Waypoint. */
export function DistanceReadout() {
  const { waypoints, current } = useJourney();
  const waypoint = waypoints[current];
  if (!waypoint) return null;

  return (
    <div
      className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 pointer-events-none rounded-md border border-white/10 bg-background/50 px-3 py-2 backdrop-blur-md font-mono"
    >
      <div className="text-[9px] uppercase tracking-[0.25em] text-foreground/50">
        Distance from Earth
      </div>
      <div className="text-sm text-foreground/90 tabular-nums">{waypoint.readout}</div>
    </div>
  );
}

"use client";

import type React from "react";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group, Material } from "three";
import { blendByWaypoint } from "@/lib/journey/progress";
import type { WaypointId } from "@/lib/journey/waypoints";
import { useJourney } from "@/components/organisms/journey-provider";

/** How visible a part of the scene is at each Waypoint, from 0 to 1. Missing Waypoints are 0. */
export type Visibility = Partial<Record<WaypointId, number>>;

/** The id of the Waypoint the visitor is at, or undefined before the page is measured. */
export function useCurrentWaypointId(): WaypointId | undefined {
  const { waypoints, current } = useJourney();
  return waypoints[current]?.sectionId;
}

/**
 * Fades its children in and out along the Journey. Each frame, it sets the
 * opacity of every material inside to the material's own opacity times the
 * blended visibility, and hides the group when it is invisible.
 */
export function FadeGroup({
  visibility,
  children,
}: {
  visibility: Visibility;
  children: React.ReactNode;
}) {
  const group = useRef<Group>(null);
  const { waypoints, progress } = useJourney();

  useFrame(() => {
    if (!group.current || waypoints.length === 0) return;
    const values = waypoints.map((w) => visibility[w.sectionId] ?? 0);
    const weight = blendByWaypoint(values, progress.current);
    group.current.visible = weight > 0.002;
    if (!group.current.visible) return;
    group.current.traverse((object) => {
      const material = (object as { material?: Material }).material;
      if (!material) return;
      material.userData.baseOpacity ??= material.opacity;
      material.opacity = material.userData.baseOpacity * weight;
      material.transparent = true;
    });
  });

  return <group ref={group}>{children}</group>;
}

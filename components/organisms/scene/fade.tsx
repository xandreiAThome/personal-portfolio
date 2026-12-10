"use client";

import type React from "react";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group, Material } from "three";
import { earthToSunVisibility, type ScenePart } from "@/lib/journey/earth-to-sun";
import { blendByWaypoint } from "@/lib/journey/progress";
import { PROJECTS_VISIBILITY, starFlightVisibility } from "@/lib/journey/star-flight";
import { ASTROPHOTOS_VISIBILITY, deepSkyFlightVisibility } from "@/lib/journey/deep-sky-flight";
import { sampleTimeline } from "@/lib/journey/timeline";
import type { WaypointId } from "@/lib/journey/waypoints";
import { useJourney } from "@/components/organisms/journey-provider";

export type { ScenePart };

/**
 * How visible each part of the scene is at each Waypoint, from 0 to 1.
 * Missing parts are 0. The stars stay as a far background until the Journey
 * leaves the Milky Way.
 */
const VISIBILITY: Record<WaypointId, Partial<Record<ScenePart, number>>> = {
  home: { stars: 1, homeSky: 1 },
  about: { stars: 0.55, solarSystem: 1, skillConstellation: 1, nearbyStars: 0.15 },
  // Matches the Project Holds, where the anchored stretch hands off to this table.
  projects: PROJECTS_VISIBILITY,
  // Matches the Astrophoto Holds: the camera looks from Earth, so the real stars frame each object.
  astrophotos: ASTROPHOTOS_VISIBILITY,
  contact: { milkyWay: 1 },
};

/** The id of the Waypoint the visitor is at, or undefined before the page is measured. */
export function useCurrentWaypointId(): WaypointId | undefined {
  const { waypoints, current } = useJourney();
  return waypoints[current]?.sectionId;
}

/**
 * Fades its children in and out along the Journey. Inside the anchored
 * stretch it follows the timeline: the Earth-to-Sun visibility, the
 * nearby-star visibility, then the deep-sky visibility. Past it, it blends
 * by Waypoint, so Contact keeps its existing behavior.
 */
export function FadeGroup({ part, children }: { part: ScenePart; children: React.ReactNode }) {
  const group = useRef<Group>(null);
  const { waypoints, progress, timeline, frame } = useJourney();

  useFrame(() => {
    if (!group.current || waypoints.length === 0) return;
    let weight: number;
    if (frame.current.inAnchoredStretch) {
      const { scrollScreens } = frame.current;
      const sample = sampleTimeline(timeline, scrollScreens);
      weight =
        starFlightVisibility(part, sample) ??
        deepSkyFlightVisibility(part, sample) ??
        earthToSunVisibility(part, timeline, scrollScreens);
    } else {
      const values = waypoints.map((w) => VISIBILITY[w.sectionId][part] ?? 0);
      weight = blendByWaypoint(values, progress.current);
    }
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

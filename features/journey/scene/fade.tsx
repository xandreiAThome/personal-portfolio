"use client";

import type React from "react";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group, Material } from "three";
import { activeArrival, arrivalVisibility } from "@/features/journey/lib/arrival";
import { earthToSunVisibility, type ScenePart } from "@/features/journey/lib/earth-to-sun";
import { blendByWaypoint } from "@/features/journey/lib/progress";
import { PROJECTS_VISIBILITY, starFlightVisibility } from "@/features/journey/lib/star-flight";
import { ASTROPHOTOS_VISIBILITY, deepSkyFlightVisibility } from "@/features/journey/lib/deep-sky-flight";
import { sampleTimeline } from "@/features/journey/lib/timeline";
import type { WaypointId } from "@/features/journey/lib/waypoints";
import { useJourney } from "@/features/journey/organisms/journey-provider";

export type { ScenePart };

/**
 * How visible each part of the scene is at each Waypoint, from 0 to 1.
 * Missing parts are 0. The stars stay as a far background until the Journey
 * leaves the Milky Way.
 */
const VISIBILITY: Record<WaypointId, Partial<Record<ScenePart, number>>> = {
  home: { stars: 1, homeSky: 1, horizonHaze: 1, skyline: 1 },
  about: { stars: 0.55, solarSystem: 1, skillConstellation: 1, nearbyStars: 0.15 },
  // Matches the Project Holds, where the anchored stretch hands off to this table.
  projects: PROJECTS_VISIBILITY,
  // Matches the Astrophoto Holds: the real stars frame each object.
  astrophotos: ASTROPHOTOS_VISIBILITY,
  contact: { milkyWay: 1 },
};

/**
 * The visibility of a part of the scene in the stretch from the Hero to the
 * Skill Constellation, with the Arrival on top. Outside the anchored stretch it is 0.
 */
export function useEarthToSunVisibility(): (part: ScenePart) => number {
  const { timeline, frame, arrivalRef } = useJourney();
  return (part) => {
    const { inAnchoredStretch, scrollScreens } = frame.current;
    if (!inAnchoredStretch) return 0;
    const arrival = activeArrival(arrivalRef.current, timeline, frame.current);
    if (arrival) return arrivalVisibility(part, arrival.s);
    return earthToSunVisibility(part, timeline, scrollScreens);
  };
}

/** The id of the Waypoint the visitor is at, or undefined before the page is measured. */
export function useCurrentWaypointId(): WaypointId | undefined {
  const { waypoints, current } = useJourney();
  return waypoints[current]?.sectionId;
}

/**
 * Fades its children in and out along the Journey. Inside the anchored
 * stretch (the whole Journey, once the live page is measured) it follows the
 * timeline: the Earth-to-Sun visibility, the nearby-star visibility, then the
 * deep-sky and Milky Way visibility. Before that, it blends by Waypoint.
 */
export function FadeGroup({ part, children }: { part: ScenePart; children: React.ReactNode }) {
  const group = useRef<Group>(null);
  const { waypoints, progress, timeline, frame, arrivalRef } = useJourney();

  useFrame(() => {
    if (!group.current || waypoints.length === 0) return;
    let weight: number;
    const arrival = activeArrival(arrivalRef.current, timeline, frame.current);
    if (arrival) {
      weight = arrivalVisibility(part, arrival.s);
    } else if (frame.current.inAnchoredStretch) {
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

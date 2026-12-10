"use client";

import type React from "react";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group, Material } from "three";
import { blendByWaypoint } from "@/lib/journey/progress";
import type { WaypointId } from "@/lib/journey/waypoints";
import { useJourney } from "@/components/organisms/journey-provider";

/** A part of the scene that fades in and out along the Journey. */
export type ScenePart =
  /** The stars of the Home Sky. */
  | "stars"
  /** The rest of the Home Sky: constellation lines, the Sun, the Moon, the planets and the horizon. */
  | "homeSky"
  | "solarSystem"
  | "skillConstellation"
  | "nearbyStars"
  /** The objects of the Astrophotos. */
  | "deepSky"
  | "milkyWay";

/**
 * How visible each part of the scene is at each Waypoint, from 0 to 1.
 * Missing parts are 0. The stars stay as a far background until the Journey
 * leaves the Milky Way.
 */
const VISIBILITY: Record<WaypointId, Partial<Record<ScenePart, number>>> = {
  home: { stars: 1, homeSky: 1 },
  about: { stars: 0.55, solarSystem: 1, skillConstellation: 1, nearbyStars: 0.15 },
  projects: { stars: 0.55, solarSystem: 0.25, nearbyStars: 1 },
  // The camera is back at Earth, so the real stars frame each object.
  astrophotos: { stars: 0.8, deepSky: 1, milkyWay: 0.1 },
  contact: { milkyWay: 1 },
};

/** The id of the Waypoint the visitor is at, or undefined before the page is measured. */
export function useCurrentWaypointId(): WaypointId | undefined {
  const { waypoints, current } = useJourney();
  return waypoints[current]?.sectionId;
}

/**
 * Fades its children in and out along the Journey, by the visibility of
 * `part` at each Waypoint. Each frame, it sets the opacity of every material
 * inside to the material's own opacity times the blended visibility, and
 * hides the group when it is invisible.
 */
export function FadeGroup({ part, children }: { part: ScenePart; children: React.ReactNode }) {
  const group = useRef<Group>(null);
  const { waypoints, progress } = useJourney();

  useFrame(() => {
    if (!group.current || waypoints.length === 0) return;
    const values = waypoints.map((w) => VISIBILITY[w.sectionId][part] ?? 0);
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

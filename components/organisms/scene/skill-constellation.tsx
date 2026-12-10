"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { LABEL_PRIORITY } from "@/lib/journey/label-overlap";
import type { SceneLayout } from "@/lib/sky/layout";
import { skillConstellation } from "@/lib/sky/skill-constellation";
import { add, scale, type Vec3 } from "@/lib/sky/vector";
import { FadeGroup } from "./fade";
import { canvasPixels, type SceneLabel } from "./labels";
import { StarPoints, starPointData } from "./star-points";

/** Half the width of the constellation, in scene units. Keeps every star in its northern sky patch. */
const HALF_WIDTH = 44;
/** How close the pointer must be to a star to highlight its name, in CSS pixels. */
const HOVER_RADIUS = 22;

/** The stars of the Skill Constellation, placed in the scene. */
export interface PlacedSkillConstellation {
  stars: { name: string; brightness: number; position: Vec3 }[];
  lines: [number, number][];
}

/** Places the Skill Constellation on its plane at the About Waypoint. */
export function placeSkillConstellation(
  layout: SceneLayout,
  skills: readonly string[],
): PlacedSkillConstellation {
  const { stars, lines } = skillConstellation(skills);
  const { center, right, up } = layout.skillPlane;
  return {
    stars: stars.map(({ name, brightness, x, y }) => ({
      name,
      brightness,
      position: add(center, add(scale(right, x * HALF_WIDTH), scale(up, y * HALF_WIDTH))),
    })),
    lines,
  };
}

/**
 * Labels for every star of the Skill Constellation. Lower priority than planet
 * labels so overlapping skill labels fade out cleanly; the hovered skill gets
 * slightly higher priority within the constellation and brighter ink.
 */
export function skillLabels(
  constellation: PlacedSkillConstellation,
  hovered: number | null,
): SceneLabel[] {
  return constellation.stars.map(({ name, position }, index) => ({
    id: `skill-${name}`,
    position,
    text: name,
    offset: -16,
    strong: hovered === index,
    priority: hovered === index ? LABEL_PRIORITY.skill + 1 : LABEL_PRIORITY.skill,
  }));
}

interface SkillConstellationProps {
  constellation: PlacedSkillConstellation;
  /** Whether hovering shows the skill names: only at the About Waypoint. */
  hoverable: boolean;
  /** Called with the index of the star under the pointer, or null. */
  onHover: (index: number | null) => void;
}

/**
 * The Skill Constellation at the About Waypoint: one star for each skill,
 * joined by lines. The HTML About Section keeps the plain list of skills.
 *
 * The scene does not take pointer events, so that the page scrolls and the
 * HTML stays clickable. Instead, it follows the pointer over the window and
 * reports the star nearest to it.
 */
export function SkillConstellation({ constellation, hoverable, onHover }: SkillConstellationProps) {
  const { stars, lines } = constellation;
  const { points, linePositions } = useMemo(
    () => ({
      points: starPointData(
        stars.map(({ position, brightness: b }) => ({
          position,
          color: [1.5 * b, 1.35 * b, 2.2 * b],
          size: 7 + 6 * b,
        })),
      ),
      linePositions: new Float32Array(
        lines.flatMap(([a, b]) => [...stars[a].position, ...stars[b].position]),
      ),
    }),
    [stars, lines],
  );

  useHoveredStar(stars, hoverable, onHover);

  return (
    <FadeGroup part="skillConstellation">
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[linePositions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color={[0.7, 0.6, 1.4]} transparent opacity={0.45} depthWrite={false} />
      </lineSegments>
      <StarPoints points={points} />
    </FadeGroup>
  );
}

/** Reports the index of the star nearest to the pointer, if it is close enough. */
function useHoveredStar(
  stars: PlacedSkillConstellation["stars"],
  enabled: boolean,
  onHover: (index: number | null) => void,
) {
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const hovered = useRef<number | null>(null);
  const projected = useRef(new Vector3());

  useEffect(() => {
    if (!enabled) return;
    const move = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
    };
    const leave = () => {
      pointer.current = null;
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      pointer.current = null;
    };
  }, [enabled]);

  useFrame(({ camera, size }) => {
    let nearest: number | null = null;
    if (enabled && pointer.current) {
      let best = HOVER_RADIUS;
      stars.forEach(({ position }, index) => {
        const point = projected.current.set(...position).project(camera);
        if (point.z > 1) return; // Behind the camera.
        const { x, y } = canvasPixels(point, size);
        // The pointer is in window pixels.
        const distance = Math.hypot(
          x + size.left - pointer.current!.x,
          y + size.top - pointer.current!.y,
        );
        if (distance < best) {
          best = distance;
          nearest = index;
        }
      });
    }
    if (nearest !== hovered.current) {
      hovered.current = nearest;
      onHover(nearest);
    }
  });
}

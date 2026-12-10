"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import type { SceneLayout } from "@/lib/sky/layout";
import { skillConstellation } from "@/lib/sky/skill-constellation";
import { add, scale } from "@/lib/sky/vector";
import type { Vec3 } from "@/lib/sky/coordinates";
import { FadeGroup, type Visibility } from "./fade";
import type { SceneLabel } from "./labels";
import { StarPoints } from "./star-points";

const VISIBILITY: Visibility = { about: 1 };
/** Half the width of the constellation, in scene units. */
const HALF_WIDTH = 75;
/** How close the pointer must be to a star to show its name, in CSS pixels. */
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

/** The name of the hovered skill star. */
export function skillLabel(
  constellation: PlacedSkillConstellation,
  hovered: number | null,
): SceneLabel[] {
  if (hovered === null) return [];
  const { name, position } = constellation.stars[hovered];
  return [{ id: `skill-${name}`, position, text: name, offset: -20, strong: true }];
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
  const { positions, colors, sizes, linePositions } = useMemo(
    () => ({
      positions: new Float32Array(stars.flatMap((s) => s.position)),
      colors: new Float32Array(
        stars.flatMap(({ brightness: b }) => [1.5 * b, 1.35 * b, 2.2 * b]),
      ),
      sizes: new Float32Array(stars.map(({ brightness }) => 7 + 6 * brightness)),
      linePositions: new Float32Array(
        lines.flatMap(([a, b]) => [...stars[a].position, ...stars[b].position]),
      ),
    }),
    [stars, lines],
  );

  useHoveredStar(stars, hoverable, onHover);

  return (
    <FadeGroup visibility={VISIBILITY}>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[linePositions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color={[0.7, 0.6, 1.4]} transparent opacity={0.45} depthWrite={false} />
      </lineSegments>
      <StarPoints positions={positions} colors={colors} sizes={sizes} />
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
        const x = ((point.x + 1) / 2) * size.width + size.left;
        const y = ((1 - point.y) / 2) * size.height + size.top;
        const distance = Math.hypot(x - pointer.current!.x, y - pointer.current!.y);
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

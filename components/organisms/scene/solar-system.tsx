"use client";

import { useMemo } from "react";
import { LABEL_PRIORITY } from "@/features/journey/lib/label-overlap";
import type { PlanetName } from "@/features/sky/lib/planets";
import type { SceneLayout, ScenePlanet } from "@/features/sky/lib/layout";
import type { Vec3 } from "@/features/sky/lib/vector";
import { FadeGroup } from "@/features/journey/scene/fade";
import { PLANET_MAPS, PlanetSurface } from "./planet-surface";
import type { SceneLabel } from "@/features/journey/scene/labels";

/** Enlarged radii, in scene units (1 AU is 12 units). See docs/adr/0002. */
const PLANETS: Record<PlanetName, { radius: number; color: Vec3 }> = {
  Mercury: { radius: 0.35, color: [0.75, 0.7, 0.65] },
  Venus: { radius: 0.55, color: [1.3, 1.15, 0.85] },
  Earth: { radius: 0.6, color: [0.45, 0.75, 1.5] },
  Mars: { radius: 0.45, color: [1.4, 0.55, 0.3] },
  Jupiter: { radius: 1.4, color: [1.3, 1.05, 0.8] },
  Saturn: { radius: 1.15, color: [1.25, 1.1, 0.75] },
  Uranus: { radius: 0.85, color: [0.6, 1.1, 1.2] },
  Neptune: { radius: 0.85, color: [0.4, 0.6, 1.4] },
};
const SUN_RADIUS = 2.4;

/**
 * The Sun and the planets at their true positions for the moment of the
 * visit, seen from Earth, with their orbits. Earth is at the center of the
 * scene, as on the rest of the Journey.
 */
export function SolarSystem({ layout }: { layout: SceneLayout }) {

  return (
    <FadeGroup part="solarSystem">
      <mesh position={layout.sun.position}>
        <sphereGeometry args={[SUN_RADIUS, 48, 48]} />
        <meshBasicMaterial color={[7, 4.4, 1.6]} toneMapped={false} />
      </mesh>
      {layout.planets.map((planet) => (
        <Planet key={planet.name} planet={planet} layout={layout} />
      ))}
    </FadeGroup>
  );
}

/** The names of the Sun and the planets. Planet labels take priority over skill labels. */
export function solarSystemLabels(layout: SceneLayout): SceneLabel[] {
  return [
    {
      id: "solar-Sun",
      position: layout.sun.position,
      text: "Sun",
      offset: 22,
      priority: LABEL_PRIORITY.planet + 1,
    },
    ...layout.planets.map(({ name, position }) => ({
      id: `solar-${name}`,
      position,
      text: name,
      offset: 16,
      priority: LABEL_PRIORITY.planet,
    })),
  ];
}

function Planet({ planet, layout }: { planet: ScenePlanet; layout: SceneLayout }) {
  const { radius, color } = PLANETS[planet.name];
  const orbit = useMemo(() => new Float32Array(planet.orbit.flat()), [planet.orbit]);
  const planetMap = PLANET_MAPS[planet.name];
  const north = useMemo(() => (planetMap ? layout.direction(planetMap.north) : undefined), [layout, planetMap]);

  return (
    <>
      {/* The planets in the Solar System view wear their maps. The outer ones stay bright dots. */}
      {planetMap && north ? (
        <PlanetSurface
          map={planetMap}
          position={planet.position}
          radius={radius}
          sun={layout.sun.position}
          north={north}
        />
      ) : (
        <mesh position={planet.position}>
          <sphereGeometry args={[radius, 32, 32]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      )}
      <lineLoop>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[orbit, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color={[0.5, 0.6, 1]} transparent opacity={0.3} depthWrite={false} />
      </lineLoop>
    </>
  );
}

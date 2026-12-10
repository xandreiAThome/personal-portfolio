"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BackSide, type Group } from "three";
import visibleStars from "@/data/sky/stars.json";
import constellationLines from "@/data/sky/constellation-lines.json";
import { LABEL_PRIORITY } from "@/lib/journey/label-overlap";
import { horizonDirection } from "@/lib/sky/coordinates";
import { SCALE, type SceneLayout } from "@/lib/sky/layout";
import { starBrightness, starColor, starPixelSize } from "@/lib/sky/star-color";
import { scale, type Vec3 } from "@/lib/sky/vector";
import { FadeGroup } from "./fade";
import type { SceneLabel } from "./labels";
import { StarPoints, starPointData } from "./star-points";

/** One row of data/sky/stars.json. See data/sky/README.md. */
type StarRow = [ra: number, dec: number, mag: number, ci: number | null, distance: number | null, name: string];

const R = SCALE.skyRadius;

/**
 * The real sky above Manila at the moment of the visit: the stars the eye can
 * see, the constellation lines, the horizon, and the Sun, the Moon and the
 * bright planets. The sky is drawn as night, also in daytime.
 *
 * The stars are so far away that they look the same from every Waypoint, so
 * the sky sphere moves with the camera.
 */
export function HomeSky({ layout, particleShare }: { layout: SceneLayout; particleShare: number }) {
  const group = useRef<Group>(null);
  useFrame(({ camera }) => group.current?.position.copy(camera.position));

  return (
    <group ref={group}>
      <FadeGroup part="stars">
        <Stars layout={layout} share={particleShare} />
      </FadeGroup>
      <FadeGroup part="homeSky">
        <ConstellationLines layout={layout} />
        <SolarSystemMarkers layout={layout} />
        <Horizon />
      </FadeGroup>
    </group>
  );
}

/**
 * The stars the eye can see. At a lower quality, only the brightest `share`
 * of them: the file lists the stars brightest first.
 */
function Stars({ layout, share }: { layout: SceneLayout; share: number }) {
  const points = useMemo(
    () =>
      starPointData(
        (visibleStars as StarRow[]).slice(0, Math.round(visibleStars.length * share)).map(([ra, dec, mag, ci]) => ({
          position: scale(layout.skyDirection({ ra, dec }), R),
          color: scale(starColor(ci), starBrightness(mag)),
          size: starPixelSize(mag),
        })),
      ),
    [layout, share],
  );

  return <StarPoints points={points} renderOrder={0} />;
}

function ConstellationLines({ layout }: { layout: SceneLayout }) {
  const positions = useMemo(() => {
    const points: number[] = [];
    for (const { lines } of constellationLines) {
      for (const line of lines) {
        for (let i = 1; i < line.length; i++) {
          const [ra0, dec0] = line[i - 1];
          const [ra1, dec1] = line[i];
          points.push(...scale(layout.skyDirection({ ra: ra0, dec: dec0 }), R * 0.999));
          points.push(...scale(layout.skyDirection({ ra: ra1, dec: dec1 }), R * 0.999));
        }
      }
    }
    return new Float32Array(points);
  }, [layout]);

  return (
    <lineSegments renderOrder={1} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <lineBasicMaterial color={[0.35, 0.5, 0.95]} transparent opacity={0.28} depthWrite={false} />
    </lineSegments>
  );
}

const PLANET_COLORS: Partial<Record<string, Vec3>> = {
  Mercury: [1.2, 1.1, 1],
  Venus: [2.4, 2.3, 2],
  Mars: [2, 1, 0.6],
  Jupiter: [2.2, 2, 1.7],
  Saturn: [1.8, 1.6, 1.1],
};

/** The Sun, the Moon and the planets the eye can see. */
function skyMarkers(layout: SceneLayout) {
  return [
    { name: "Sun", direction: layout.sun.skyDirection, color: [6, 4.5, 2.2] as Vec3, size: 26 },
    { name: "Moon", direction: layout.moonSkyDirection, color: [2.2, 2.2, 2.3] as Vec3, size: 18 },
    ...layout.planets.flatMap(({ name, skyDirection }) => {
      const color = PLANET_COLORS[name];
      return color ? [{ name, direction: skyDirection, color, size: 7 }] : [];
    }),
  ];
}

const CARDINALS = [
  { label: "N", azimuth: 0 },
  { label: "E", azimuth: 90 },
  { label: "S", azimuth: 180 },
  { label: "W", azimuth: 270 },
];

/**
 * The labels of the Home Sky: the Sun, the Moon, the planets and the
 * cardinal points. The camera is at Earth there.
 */
export function homeSkyLabels(layout: SceneLayout): SceneLabel[] {
  return [
    ...skyMarkers(layout).map(({ name, direction }) => ({
      id: `sky-${name}`,
      position: scale(direction, R * 0.98),
      text: name,
      offset: 16,
      priority: LABEL_PRIORITY.planet,
    })),
    ...CARDINALS.map(({ label, azimuth }) => ({
      id: `cardinal-${label}`,
      position: scale(horizonDirection(1.5, azimuth), R * 0.9),
      text: label,
      priority: LABEL_PRIORITY.cardinal,
    })),
  ];
}

/** The Sun, the Moon and the planets the eye can see, at their true places on the sky. */
function SolarSystemMarkers({ layout }: { layout: SceneLayout }) {
  const points = useMemo(
    () =>
      starPointData(
        skyMarkers(layout).map(({ direction, color, size }) => ({
          position: scale(direction, R * 0.98),
          color,
          size,
        })),
      ),
    [layout],
  );

  return <StarPoints points={points} renderOrder={1} />;
}

/** The ground hides most of what is below the horizon. */
function Horizon() {
  const ring = useMemo(() => {
    const points: number[] = [];
    for (let i = 0; i < 256; i++) points.push(...scale(horizonDirection(0, (i / 256) * 360), R * 0.9));
    return new Float32Array(points);
  }, []);

  return (
    <>
      <mesh renderOrder={2}>
        {/* The lower half of a sphere. */}
        <sphereGeometry args={[R * 0.9, 64, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        <meshBasicMaterial color="#03050a" side={BackSide} transparent opacity={0.88} depthWrite={false} />
      </mesh>
      <lineLoop renderOrder={3}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[ring, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color={[0.55, 0.65, 1]} transparent opacity={0.5} depthWrite={false} />
      </lineLoop>
    </>
  );
}

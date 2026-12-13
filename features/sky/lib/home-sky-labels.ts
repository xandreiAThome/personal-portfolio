import { LABEL_PRIORITY } from "@/features/journey/lib/label-overlap";
import { horizonAngles, horizonDirection } from "./coordinates";
import { SCALE, type SceneLayout } from "./layout";
import type { PlanetName } from "./planets";
import { scale, type Vec3 } from "./vector";

const R = SCALE.skyRadius;

const PLANET_COLORS: Partial<Record<PlanetName, Vec3>> = {
  Mercury: [1.2, 1.1, 1],
  Venus: [2.4, 2.3, 2],
  Mars: [2, 1, 0.6],
  Jupiter: [2.2, 2, 1.7],
  Saturn: [1.8, 1.6, 1.1],
};

const CARDINALS = [
  { label: "N", azimuth: 0 },
  { label: "E", azimuth: 90 },
  { label: "S", azimuth: 180 },
  { label: "W", azimuth: 270 },
] as const;

export interface HomeSkyMarker {
  name: string;
  direction: Vec3;
  color: Vec3;
  size: number;
}

export interface HomeSkyLabel {
  id: string;
  position: Vec3;
  text: string;
  offset?: number;
  priority: number;
}

/** The Sun, the Moon and the naked-eye planets in the Home Sky. */
export function homeSkyMarkers(
  layout: Pick<SceneLayout, "sun" | "moonSkyDirection" | "planets">,
): HomeSkyMarker[] {
  return [
    { name: "Sun", direction: layout.sun.skyDirection, color: [6, 4.5, 2.2], size: 26 },
    { name: "Moon", direction: layout.moonSkyDirection, color: [2.2, 2.2, 2.3], size: 18 },
    ...layout.planets.flatMap(({ name, skyDirection }) => {
      const color = PLANET_COLORS[name];
      return color ? [{ name, direction: skyDirection, color, size: 7 }] : [];
    }),
  ];
}

/** True when a Home Sky direction is at or above the 0° horizon (buildings do not hide labels). */
export function isAboveHorizon(direction: Vec3): boolean {
  return horizonAngles(direction).altitude >= 0;
}

/**
 * The labels of the Home Sky: the Sun, the Moon and the naked-eye planets
 * that are above the 0° horizon, plus the four cardinal points at 1.5° above
 * the horizon.
 */
export function buildHomeSkyLabels(
  layout: Pick<SceneLayout, "sun" | "moonSkyDirection" | "planets">,
): HomeSkyLabel[] {
  return [
    ...homeSkyMarkers(layout)
      .filter(({ direction }) => isAboveHorizon(direction))
      .map(({ name, direction }) => ({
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

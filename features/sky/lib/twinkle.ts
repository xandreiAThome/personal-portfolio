import { EARTH_RADIUS } from "@/features/journey/lib/earth-to-sun";
import { length, type Vec3 } from "./vector";

/** Below this height above the ground, in scene units, the stars twinkle at full strength. */
export const TWINKLE_FULL_ALTITUDE = 0.03;
/** At and above this height, the stars do not twinkle: the camera is above the air. */
export const TWINKLE_NONE_ALTITUDE = 0.25;

/**
 * How strongly the stars twinkle, from 0 to 1, for a camera at `cameraPosition`.
 * Stars twinkle because the air bends their light, so the twinkle is at full
 * strength on the ground at Manila and stops as the camera climbs out of the air.
 * The center of the Earth is the scene origin.
 */
export function twinkleStrength(cameraPosition: Vec3): number {
  const altitude = length(cameraPosition) - EARTH_RADIUS;
  const t = (TWINKLE_NONE_ALTITUDE - altitude) / (TWINKLE_NONE_ALTITUDE - TWINKLE_FULL_ALTITUDE);
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
}

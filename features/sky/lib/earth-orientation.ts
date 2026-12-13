import { MANILA, type Place } from "./place";
import type { Vec3 } from "./vector";

const RAD = Math.PI / 180;

/** The unit vector from Earth's center toward a place, with +x toward 0° E and +z toward the North Pole. */
function earthFixed({ latitude, longitude }: Place): Vec3 {
  const cosLat = Math.cos(latitude * RAD);
  return [cosLat * Math.cos(longitude * RAD), cosLat * Math.sin(longitude * RAD), Math.sin(latitude * RAD)];
}

const UP = earthFixed(MANILA);
const EAST: Vec3 = [-Math.sin(MANILA.longitude * RAD), Math.cos(MANILA.longitude * RAD), 0];
const NORTH: Vec3 = [
  -Math.sin(MANILA.latitude * RAD) * Math.cos(MANILA.longitude * RAD),
  -Math.sin(MANILA.latitude * RAD) * Math.sin(MANILA.longitude * RAD),
  Math.cos(MANILA.latitude * RAD),
];

const along = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The scene direction from Earth's center toward a place on the ground.
 *
 * The scene is the horizon frame of Manila (+y zenith, +x east, -z north),
 * and that frame turns with the ground. So a place always has the same scene
 * direction, at any time: Manila is at +y, under the Manila marker. Only the
 * Sun moves, so the line between day and night is true for the visit.
 */
export function geographicDirection(place: Place): Vec3 {
  const p = earthFixed(place);
  return [along(p, EAST), along(p, UP), -along(p, NORTH)];
}

/**
 * The scene directions of the local axes of a three.js `SphereGeometry` that
 * wears an equirectangular Earth map: +x is 0° E on the equator, +y is the
 * North Pole, and +z is 90° W on the equator. Use them as the columns of the
 * sphere's rotation.
 */
export function earthBasis(): { x: Vec3; y: Vec3; z: Vec3 } {
  return {
    x: geographicDirection({ latitude: 0, longitude: 0 }),
    y: geographicDirection({ latitude: 90, longitude: 0 }),
    z: geographicDirection({ latitude: 0, longitude: -90 }),
  };
}

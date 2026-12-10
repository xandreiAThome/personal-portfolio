import { AstroTime, Observer, Rotation_EQJ_HOR, RotateVector, Vector } from "astronomy-engine";
import type { Vec3 } from "@/lib/journey/progress";

export type { Vec3 };

/** A position on the sky: J2000 right ascension and declination, in degrees. */
export interface SkyPosition {
  ra: number;
  dec: number;
}

/** Where the Home Sky is seen from. */
export const MANILA = { latitude: 14.5995, longitude: 120.9842 } as const;

const MANILA_OBSERVER = new Observer(MANILA.latitude, MANILA.longitude, 0);
const RAD = Math.PI / 180;

/**
 * The rotation from J2000 equatorial vectors to scene vectors, as a row-major
 * 3×3 matrix.
 *
 * The scene is the horizon frame of Manila at one moment: +y is the zenith,
 * -z is north and +x is east, so the camera at Earth looks north by default
 * and the horizon is the plane y = 0. The scene keeps this frame for the
 * whole Journey, so every object keeps its true direction from Earth.
 */
export type SkyFrame = readonly number[];

/**
 * The J2000 equatorial unit vector toward a sky position: +x toward right
 * ascension 0, +y toward right ascension 6 h, +z toward the north celestial
 * pole. This is the frame of astronomy-engine's `Vector`.
 */
export function equatorialVector({ ra, dec }: SkyPosition): Vec3 {
  const cosDec = Math.cos(dec * RAD);
  return [cosDec * Math.cos(ra * RAD), cosDec * Math.sin(ra * RAD), Math.sin(dec * RAD)];
}

/** The scene frame for the sky above Manila at `date`. Includes precession and nutation. */
export function skyFrame(date: Date): SkyFrame {
  const rotation = Rotation_EQJ_HOR(date, MANILA_OBSERVER);
  // astronomy-engine's horizon frame: +x north, +y west, +z zenith.
  const columns = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const).map(([x, y, z]) => {
    const h = RotateVector(rotation, new Vector(x, y, z, new AstroTime(date)));
    return [-h.y, h.z, -h.x];
  });
  return [0, 1, 2].flatMap((row) => columns.map((column) => column[row]));
}

/** Turns a J2000 equatorial vector into a scene vector. */
export function toScene(frame: SkyFrame, [x, y, z]: Vec3): Vec3 {
  return [
    frame[0] * x + frame[1] * y + frame[2] * z,
    frame[3] * x + frame[4] * y + frame[5] * z,
    frame[6] * x + frame[7] * y + frame[8] * z,
  ];
}

/** The scene direction for an altitude and an azimuth (clockwise from north), in degrees. */
export function horizonDirection(altitude: number, azimuth: number): Vec3 {
  const cosAlt = Math.cos(altitude * RAD);
  return [
    cosAlt * Math.sin(azimuth * RAD),
    Math.sin(altitude * RAD),
    -cosAlt * Math.cos(azimuth * RAD),
  ];
}

/**
 * Where a sky position appears from Manila at `date`: the altitude above the
 * horizon and the azimuth clockwise from north, in degrees. Geometric, with no
 * atmospheric refraction.
 */
export function manilaHorizon(position: SkyPosition, date: Date) {
  const [x, y, z] = toScene(skyFrame(date), equatorialVector(position));
  const azimuth = (Math.atan2(x, -z) / RAD + 360) % 360;
  return { altitude: Math.asin(Math.max(-1, Math.min(1, y))) / RAD, azimuth };
}

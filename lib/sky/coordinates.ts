import { AstroTime, Observer, Refraction, Rotation_EQJ_HOR, RotateVector, Vector } from "astronomy-engine";
import { normalize, type Vec3 } from "./vector";

/** A position on the sky: J2000 right ascension and declination, in degrees. */
export interface SkyPosition {
  ra: number;
  dec: number;
}

/** Where the Home Sky is seen from. */
export const MANILA = { latitude: 14.5995, longitude: 120.9842 } as const;

export const MANILA_OBSERVER = new Observer(MANILA.latitude, MANILA.longitude, 0);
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
export type SkyFrame = readonly [
  number, number, number,
  number, number, number,
  number, number, number,
];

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
  const [a, b, c] = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const).map(([x, y, z]) => {
    const h = RotateVector(rotation, new Vector(x, y, z, new AstroTime(date)));
    return [-h.y, h.z, -h.x] as const;
  });
  // The scene vectors of the three axes are the columns of the matrix.
  return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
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

/** The altitude and the azimuth (clockwise from north) of a scene direction, in degrees. */
export function horizonAngles(direction: Vec3) {
  const [x, y, z] = normalize(direction);
  return {
    altitude: Math.asin(Math.max(-1, Math.min(1, y))) / RAD,
    azimuth: (Math.atan2(x, -z) / RAD + 360) % 360,
  };
}

/**
 * Where a scene direction appears from the ground: the air bends light, so an
 * object looks higher than it is, by about 0.5° at the horizon and nothing at
 * the zenith. Uses astronomy-engine's normal refraction, as planetarium apps
 * such as Stellarium do. Returns a unit vector.
 */
export function refract(direction: Vec3): Vec3 {
  const { altitude, azimuth } = horizonAngles(direction);
  return horizonDirection(altitude + Refraction("normal", altitude), azimuth);
}

/**
 * Where a sky position appears from Manila at `date`: the altitude above the
 * horizon and the azimuth clockwise from north, in degrees. The altitude
 * includes atmospheric refraction, as in the Home Sky.
 */
export function manilaHorizon(position: SkyPosition, date: Date) {
  return horizonAngles(refract(toScene(skyFrame(date), equatorialVector(position))));
}

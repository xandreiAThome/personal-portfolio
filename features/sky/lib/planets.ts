import { Body, Equator, GeoVector, HelioVector } from "astronomy-engine";
import { MANILA_OBSERVER } from "./coordinates";
import type { Vec3 } from "./vector";

export type PlanetName =
  | "Mercury"
  | "Venus"
  | "Earth"
  | "Mars"
  | "Jupiter"
  | "Saturn"
  | "Uranus"
  | "Neptune";

/** The orbital period of each planet, in days. */
const PERIOD_DAYS: Record<PlanetName, number> = {
  Mercury: 87.97,
  Venus: 224.7,
  Earth: 365.26,
  Mars: 686.98,
  Jupiter: 4332.6,
  Saturn: 10759,
  Uranus: 30687,
  Neptune: 60190,
};

const ORBIT_POINTS = 160;
const DAY_MS = 86_400_000;

export interface Planet {
  name: PlanetName;
  /** The position seen from Earth, in AU. Earth is at the origin. */
  position: Vec3;
  /** One full orbit, from the planet's place now, in the same frame as `position`. */
  orbit: Vec3[];
}

export interface SolarSystem {
  /** The Sun seen from Earth, in AU. */
  sun: Vec3;
  /** The Moon seen from Manila, in AU. */
  moon: Vec3;
  planets: Planet[];
}

const toVec3 = ({ x, y, z }: { x: number; y: number; z: number }): Vec3 => [x, y, z];

/**
 * The Sun, the Moon and the planets for `date`, as J2000 equatorial vectors
 * from Earth, in AU. A direction from these vectors is the true direction on
 * the sky, with light time and aberration.
 *
 * The Moon is so near that its place on the sky depends on where on Earth
 * you stand (up to about 1°, its parallax), so it is seen from Manila.
 */
export function solarSystem(date: Date): SolarSystem {
  const sun = toVec3(GeoVector(Body.Sun, date, true));
  const earth = HelioVector(Body.Earth, date);

  const planets = (Object.keys(PERIOD_DAYS) as PlanetName[]).map((name) => {
    const body = Body[name];
    const orbit = Array.from({ length: ORBIT_POINTS }, (_, i): Vec3 => {
      const when = new Date(date.getTime() + (i / ORBIT_POINTS) * PERIOD_DAYS[name] * DAY_MS);
      const p = HelioVector(body, when);
      return [p.x - earth.x, p.y - earth.y, p.z - earth.z];
    });
    const position: Vec3 = name === "Earth" ? [0, 0, 0] : toVec3(GeoVector(body, date, true));
    return { name, position, orbit };
  });

  const moon = toVec3(Equator(Body.Moon, date, MANILA_OBSERVER, false, true).vec);
  return { sun, moon, planets };
}

import type { CameraPose } from "@/features/journey/lib/progress";
import type { WaypointId } from "@/features/journey/lib/waypoints";
import {
  equatorialVector,
  horizonAngles,
  horizonDirection,
  refract,
  skyFrame,
  toScene,
  type SkyPosition,
} from "./coordinates";
import { solarSystem, type PlanetName } from "./planets";
import { add, cross, length, normalize, reject, scale, sub, type Vec3 } from "./vector";

/**
 * The scale of the scene. Each Waypoint has its own compressed distances, and
 * objects are enlarged (see docs/adr/0002). Directions from Earth are always
 * true.
 */
export const SCALE = {
  /** Scene units for 1 AU in the Solar System. Linear, so orbits keep their shape. */
  au: 12,
  /** The radius of the sphere of stars that is drawn around the camera. */
  skyRadius: 5000,
  /** Scene units for 1 light-year in the Milky Way. */
  galaxyPerLightYear: 0.2,
} as const;

/** How far from Earth a nearby star is drawn, in scene units, for its real distance in light-years. */
export function nearbyStarDistance(lightYears: number) {
  return 600 + 60 * lightYears;
}

/** A nearby star's scene position: its true direction from Earth, at a compressed distance. */
export function nearbyStarPosition(
  layout: Pick<SceneLayout, "direction">,
  star: SkyPosition & { distance: number },
): Vec3 {
  return scale(layout.direction(star), nearbyStarDistance(star.distance));
}

/** The real distance from Earth to a planet at the moment of `layout`, in kilometers. */
export function planetDistanceKm(layout: Pick<SceneLayout, "planets">, name: PlanetName): number | undefined {
  const planet = layout.planets.find((p) => p.name === name);
  return planet ? (length(planet.position) / SCALE.au) * AU_KM : undefined;
}

/** Where an Astrophoto object with an unknown distance is drawn, in scene units. */
const UNKNOWN_DEEP_SKY_DISTANCE = 3000;

/**
 * How far from Earth a deep-sky object is drawn, in scene units, for its
 * real distance in light-years. The scale is logarithmic, so the Pleiades
 * (444 light-years) and the Andromeda Galaxy (2.56 million) both fit inside
 * the sphere of stars.
 */
export function deepSkyDistance(lightYears: number | undefined) {
  if (lightYears === undefined) return UNKNOWN_DEEP_SKY_DISTANCE;
  const distance = 1200 + 700 * Math.log10(Math.max(lightYears, 100) / 100);
  return Math.min(distance, SCALE.skyRadius * 0.9);
}

/** A deep-sky object's scene position: its true direction from Earth, at a compressed distance. */
export function deepSkyPosition(
  layout: Pick<SceneLayout, "direction">,
  object: SkyPosition & { distance?: number },
): Vec3 {
  return scale(layout.direction(object), deepSkyDistance(object.distance));
}

/**
 * The camera at Earth, looking along the unit vector `direction`, with the
 * unit vector `north` (the north celestial pole) up on the screen. Used at
 * the Astrophotos Waypoint, so each object shows in its true direction.
 */
export function lookFromEarth(direction: Vec3, north: Vec3): CameraPose {
  // Near the pole, north is along the line of sight, so any right angle will do.
  const up = [north, [1, 0, 0] as const, [0, 1, 0] as const]
    .map((axis) => reject(axis, direction))
    .find((candidate) => length(candidate) > 0.05)!;
  return { position: [0, 0, 0], target: scale(direction, 1000), up: normalize(up) };
}

/** 1 AU in kilometers (exact IAU 2012 definition). */
export const AU_KM = 149_597_870.7;

/** The distance from the Sun to the center of the Milky Way. */
export const GALACTIC_CENTER_LIGHT_YEARS = 26_000;

/**
 * Canonical distance from the Sun to the Contact Hold camera, in light-years:
 * the wide Contact frame (`GALAXY_VIEW` in deep-sky-flight) at the start of
 * the Hold — `depth` 20,000 units out, with the Sun offset right -0.16 and up
 * 0.12 per unit of depth (so the camera is `depth * sqrt(1 + right^2 + up^2)`
 * units from the Sun), converted at the galaxy scale. The narrow framing sits
 * farther out for composition; this wide value is the one canonical readout
 * distance. A test in deep-sky-flight.test ties this to `galaxyHoldFrame`.
 */
export const CONTACT_CAMERA_LIGHT_YEARS =
  (20_000 * Math.sqrt(1 + 0.16 ** 2 + 0.12 ** 2)) / SCALE.galaxyPerLightYear;

/** J2000 positions of the galactic center (Sagittarius A*) and the north galactic pole. */
const GALACTIC_CENTER: SkyPosition = { ra: 266.405, dec: -28.936 };
const GALACTIC_NORTH_POLE: SkyPosition = { ra: 192.85948, dec: 27.12825 };
/**
 * J2000 position and Gaia DR2 distance (Kuhn et al. 2019, 1,740 pc) of the
 * Eagle Nebula (M16 / NGC 6611), home of the Pillars of Creation.
 */
export const PILLARS_OF_CREATION: SkyPosition & { distance: number } = {
  ra: 274.7007,
  dec: -13.8072,
  distance: 5680,
};
/** The north pole of the ecliptic, J2000: right ascension 18 h, declination 90° - obliquity. */
const ECLIPTIC_NORTH_POLE: SkyPosition = { ra: 270, dec: 90 - 23.4392911 };

const DEG = Math.PI / 180;

export interface ScenePlanet {
  name: PlanetName;
  /** Scene position, in the Solar System scale. */
  position: Vec3;
  /** Where the planet appears on the sky from Manila, with refraction, for the Home Sky. */
  skyDirection: Vec3;
  orbit: Vec3[];
}

/**
 * Everything the scene needs to place the sky for one moment, in scene
 * coordinates.
 *
 * A "sky direction" is where an object appears from the ground in Manila:
 * atmospheric refraction lifts it, most near the horizon, so the Home Sky
 * matches a planetarium app. Objects placed out in space use the true,
 * geometric direction.
 */
export interface SceneLayout {
  /** The true scene direction of a sky position, for objects placed in space. */
  direction: (position: SkyPosition) => Vec3;
  /** The scene direction where a sky position appears from Manila, for the Home Sky. */
  skyDirection: (position: SkyPosition) => Vec3;
  /** Unit vector toward the north celestial pole. */
  celestialNorth: Vec3;
  sun: { position: Vec3; skyDirection: Vec3 };
  /** True geometric direction of the Moon from Manila, for placing the 3D Moon in space. */
  moonDirection: Vec3;
  /** Refracted direction of the Moon as seen from the ground in Manila, for the Home Sky. */
  moonSkyDirection: Vec3;
  /** Real Earth–Moon distance at the moment of the visit, in kilometers. */
  moonDistanceKm: number;
  /** Real Earth–Sun distance at the moment of the visit, in kilometers. */
  sunDistanceKm: number;
  planets: ScenePlanet[];
  galaxy: {
    center: Vec3;
    /** Unit vector from the Sun toward the galactic center. */
    towardCenter: Vec3;
    /** Unit vector toward the north galactic pole. */
    north: Vec3;
  };
  /** The flat area where the Skill Constellation is drawn, at the About Waypoint. */
  skillPlane: { center: Vec3; right: Vec3; up: Vec3 };
  poses: Record<WaypointId, CameraPose>;
}

/** The scene for the sky above Manila at `date`. */
export function sceneLayout(date: Date): SceneLayout {
  const frame = skyFrame(date);
  const direction = (position: SkyPosition) => toScene(frame, equatorialVector(position));
  const fromAu = (v: Vec3) => scale(toScene(frame, v), SCALE.au);

  const system = solarSystem(date);
  const sun = fromAu(system.sun);
  const planets = system.planets.map(({ name, position, orbit }) => ({
    name,
    position: fromAu(position),
    skyDirection: refract(toScene(frame, position)),
    orbit: orbit.map(fromAu),
  }));

  const eclipticNorth = direction(ECLIPTIC_NORTH_POLE);
  // From the Sun toward Earth, in the plane of the ecliptic.
  const earthSide = normalize(reject(scale(sun, -1), eclipticNorth));
  // The Projects camera looks down on the ecliptic from 40°, from the Earth side.
  const overEcliptic = normalize(
    add(scale(eclipticNorth, Math.sin(40 * DEG)), scale(earthSide, Math.cos(40 * DEG))),
  );
  // The About camera sits 22° above the ecliptic so the planets fan across the
  // lower half while the sky north of the ecliptic opens cleanly for the Skill Constellation.
  const aboutOverEcliptic = normalize(
    add(scale(eclipticNorth, Math.sin(22 * DEG)), scale(earthSide, Math.cos(22 * DEG))),
  );
  const aboutPosition = add(sun, scale(aboutOverEcliptic, 115));
  const placedSkillPlane = skillPlane(aboutPosition, sun, eclipticNorth);
  // Skill Constellation Hold frames both the unobstructed Solar System (lower half)
  // and the Skill Constellation + its 3D heading centered north of the ecliptic.
  const aboutEndTarget = add(
    sun,
    scale(sub(placedSkillPlane.center, sun), 0.44),
  );

  const towardCenter = direction(GALACTIC_CENTER);
  const galacticNorth = normalize(reject(direction(GALACTIC_NORTH_POLE), towardCenter));
  const galacticCenter = scale(towardCenter, GALACTIC_CENTER_LIGHT_YEARS * SCALE.galaxyPerLightYear);
  // The Contact camera looks down on the disk from 55°, from beyond the Sun.
  const contactTarget = scale(galacticCenter, 0.5);
  const overDisk = normalize(
    add(scale(galacticNorth, Math.sin(55 * DEG)), scale(towardCenter, -Math.cos(55 * DEG))),
  );

  const sunSkyDirection = refract(sun);
  const celestialNorth = direction({ ra: 0, dec: 90 });
  const moonScene = toScene(frame, system.moon);
  const moonDirection = normalize(moonScene);

  return {
    direction,
    celestialNorth,
    skyDirection: (position) => refract(direction(position)),
    sun: { position: sun, skyDirection: sunSkyDirection },
    moonDirection,
    moonSkyDirection: refract(moonScene),
    moonDistanceKm: length(system.moon) * AU_KM,
    sunDistanceKm: length(system.sun) * AU_KM,
    planets,
    galaxy: { center: galacticCenter, towardCenter, north: galacticNorth },
    skillPlane: placedSkillPlane,
    poses: {
      home: { position: [0, 0, 0], target: homeTarget(sunSkyDirection), up: [0, 1, 0] },
      about: { position: aboutPosition, target: aboutEndTarget, up: eclipticNorth },
      projects: { position: scale(overEcliptic, 2600), target: [0, 0, 0], up: eclipticNorth },
      // In the live scene the camera flies out toward the Astrophoto in view. See `CameraRig` in journey-scene.tsx.
      astrophotos: lookFromEarth(towardCenter, celestialNorth),
      contact: {
        position: add(contactTarget, scale(overDisk, 16_000)),
        target: contactTarget,
        up: towardCenter,
      },
    },
  };
}

/**
 * Where the camera at Earth looks. At night: south, low enough to show the
 * horizon. In daytime: toward the Sun, high enough to show it.
 */
function homeTarget(sunDirection: Vec3): Vec3 {
  const sun = horizonAngles(sunDirection);
  if (sun.altitude <= 0) return horizonDirection(26, 180);
  return horizonDirection(Math.min(Math.max(sun.altitude - 12, 26), 60), sun.azimuth);
}

/**
 * A patch of sky centered cleanly north of the ecliptic plane above the Sun,
 * clear of every planet and planetary orbit so the Skill Constellation owns
 * the upper sky while the Solar System fans unobstructed across the lower half.
 */
function skillPlane(camera: Vec3, sun: Vec3, eclipticNorth: Vec3) {
  const toSun = normalize(sub(sun, camera));
  const right = normalize(cross(toSun, eclipticNorth));
  const screenUp = normalize(cross(right, toSun));
  const center = add(
    add(camera, scale(toSun, 225)),
    scale(screenUp, 112),
  );
  // Face the plane gently toward the Solar System camera so its figure reads without skew.
  const fromCamera = normalize(sub(center, camera));
  const planeRight = normalize(cross(fromCamera, eclipticNorth));
  const planeUp = normalize(cross(planeRight, fromCamera));
  return { center, right: planeRight, up: planeUp };
}

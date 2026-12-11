import { describe, expect, it } from "vitest";
import { horizonAngles } from "./coordinates";
import { SCALE, deepSkyDistance, lookFromEarth, sceneLayout } from "./layout";
import { angleBetween, dot, length, normalize, sub, type Vec3 } from "./vector";

describe("deepSkyDistance", () => {
  it("puts farther objects farther away, inside the sphere of stars", () => {
    const pleiades = deepSkyDistance(444);
    const orion = deepSkyDistance(1350);
    const andromeda = deepSkyDistance(2_560_000);

    expect(pleiades).toBeLessThan(orion);
    expect(orion).toBeLessThan(andromeda);
    expect(andromeda).toBeLessThan(SCALE.skyRadius);
  });

  it("puts an object with an unknown distance inside the sphere of stars", () => {
    expect(deepSkyDistance(undefined)).toBeGreaterThan(0);
    expect(deepSkyDistance(undefined)).toBeLessThan(SCALE.skyRadius);
  });
});

describe("lookFromEarth", () => {
  const north: Vec3 = [0, 0.4, -0.9];

  it("puts the camera at Earth, looking along the direction", () => {
    const direction = normalize([1, 0.2, 0.3]);

    const pose = lookFromEarth(direction, normalize(north));

    expect(pose.position).toEqual([0, 0, 0]);
    expect(angleBetween(pose.target, direction)).toBeCloseTo(0, 6);
  });

  it("keeps north up on the screen", () => {
    const direction = normalize([1, 0.2, 0.3]);

    const { up } = lookFromEarth(direction, normalize(north));

    expect(length(up)).toBeCloseTo(1, 6);
    expect(dot(up, direction)).toBeCloseTo(0, 6);
    expect(dot(up, normalize(north))).toBeGreaterThan(0);
  });

  it("still has an up direction when the camera looks at the pole", () => {
    const pole = normalize(north);

    const { up } = lookFromEarth(pole, pole);

    expect(length(up)).toBeCloseTo(1, 6);
    expect(dot(up, pole)).toBeCloseTo(0, 6);
  });
});

describe("skillPlane", () => {
  it("places the Skill Constellation in its own patch of sky well above the ecliptic and away from planets", () => {
    const layout = sceneLayout(new Date("2026-12-10T14:00:00Z"));
    const eclipticNorth = normalize(layout.poses.about.up);
    const fromSun = sub(layout.skillPlane.center, layout.sun.position);
    const heightAboveEcliptic = dot(fromSun, eclipticNorth);

    // Well north of the ecliptic plane (planets stay near height 0).
    expect(heightAboveEcliptic).toBeGreaterThan(50);

    // And the ray from the About camera to the Skill Constellation stays above the ecliptic.
    const ray = sub(layout.skillPlane.center, layout.poses.about.position);
    expect(dot(ray, eclipticNorth)).toBeGreaterThan(0);

    // Away from every planet in 3D space.
    for (const planet of layout.planets) {
      expect(length(sub(layout.skillPlane.center, planet.position))).toBeGreaterThan(60);
    }
  });
});

describe("sceneLayout Moon direction and visit-date distances", () => {
  it("keeps true geometric moonDirection unrefracted while moonSkyDirection includes refraction near the horizon", () => {
    // At 2026-12-10T10:00:00Z the Moon is ~4.16° above the Manila horizon, where refraction lifts it by ~0.18°.
    const layout = sceneLayout(new Date("2026-12-10T10:00:00Z"));
    const trueAlt = horizonAngles(layout.moonDirection).altitude;
    const refractedAlt = horizonAngles(layout.moonSkyDirection).altitude;

    expect(length(layout.moonDirection)).toBeCloseTo(1, 6);
    expect(trueAlt).toBeGreaterThan(3.5);
    expect(trueAlt).toBeLessThan(4.5);
    expect(refractedAlt - trueAlt).toBeGreaterThan(0.15);
    expect(refractedAlt - trueAlt).toBeLessThan(0.3);
  });

  it("computes real visit-date Earth–Moon and Earth–Sun distances in km", () => {
    // 2026-12-10T14:00:00Z: Moon near apogee (~410,818 km), Earth near perihelion (~147.33M km).
    const winter = sceneLayout(new Date("2026-12-10T14:00:00Z"));
    expect(winter.moonDistanceKm).toBeGreaterThan(405_000);
    expect(winter.moonDistanceKm).toBeLessThan(415_000);
    expect(winter.sunDistanceKm).toBeGreaterThan(147_000_000);
    expect(winter.sunDistanceKm).toBeLessThan(148_000_000);

    // 2026-07-06T12:00:00Z: Earth near aphelion (~152.1M km).
    const summer = sceneLayout(new Date("2026-07-06T12:00:00Z"));
    expect(summer.sunDistanceKm).toBeGreaterThan(151_500_000);
    expect(summer.sunDistanceKm).toBeLessThan(152_600_000);
  });
});

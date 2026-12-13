import { describe, expect, it } from "vitest";
import { horizonAngles } from "./coordinates";
import { earthBasis, geographicDirection } from "./earth-orientation";
import { sceneLayout } from "./layout";
import { MANILA } from "./place";
import { angleBetween, cross, dot, type Vec3 } from "./vector";

const DEG = 180 / Math.PI;

const expectVec = (actual: Vec3, expected: Vec3) =>
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 9));

describe("geographicDirection", () => {
  it("puts Manila at the scene zenith, under the Manila marker", () => {
    expectVec(geographicDirection(MANILA), [0, 1, 0]);
  });

  it("puts the North Pole toward the north celestial pole of the scene", () => {
    const pole = geographicDirection({ latitude: 90, longitude: 0 });
    // The scene's celestial north is the J2000 pole. Precession moves the
    // pole of date about 0.4° away from it by 2026.
    for (const date of ["2026-01-01T00:00:00Z", "2026-12-10T14:00:00Z"]) {
      const { celestialNorth } = sceneLayout(new Date(date));
      expect(angleBetween(pole, celestialNorth) * DEG).toBeLessThan(0.5);
    }
  });

  it("puts the equator below Manila due south, 14.6° from the zenith", () => {
    const { altitude, azimuth } = horizonAngles(
      geographicDirection({ latitude: 0, longitude: MANILA.longitude }),
    );
    expect(altitude).toBeCloseTo(90 - MANILA.latitude, 9);
    expect(azimuth).toBeCloseTo(180, 9);
  });

  it("puts places east of Manila on the east side of the scene (+x)", () => {
    const east = geographicDirection({ latitude: MANILA.latitude, longitude: MANILA.longitude + 30 });
    expect(east[0]).toBeGreaterThan(0);
  });
});

describe("earthBasis", () => {
  it("gives a right-handed orthonormal basis", () => {
    const { x, y, z } = earthBasis();
    expect(dot(x, y)).toBeCloseTo(0, 12);
    expect(dot(y, z)).toBeCloseTo(0, 12);
    expect(dot(z, x)).toBeCloseTo(0, 12);
    expectVec(cross(x, y), z);
  });

  it("maps the axes of a three.js sphere to Greenwich, the North Pole and 90° W", () => {
    // three.js SphereGeometry puts u = 0.5 (longitude 0 in an equirectangular
    // map) on +x, the top of the map on +y, and u = 0.25 (90° W) on +z.
    const { x, y, z } = earthBasis();
    expectVec(x, geographicDirection({ latitude: 0, longitude: 0 }));
    expectVec(y, geographicDirection({ latitude: 90, longitude: 0 }));
    expectVec(z, geographicDirection({ latitude: 0, longitude: -90 }));
  });
});

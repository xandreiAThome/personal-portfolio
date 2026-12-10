import { describe, expect, it } from "vitest";
import { SCALE, deepSkyDistance, lookFromEarth } from "./layout";
import { angleBetween, dot, length, normalize, type Vec3 } from "./vector";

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

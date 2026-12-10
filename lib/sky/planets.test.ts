import { describe, expect, it } from "vitest";
import { solarSystem } from "./planets";
import type { Vec3 } from "./coordinates";

const DEG = 180 / Math.PI;
const length = ([x, y, z]: Vec3) => Math.hypot(x, y, z);
const angleBetween = (a: Vec3, b: Vec3) =>
  Math.acos((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (length(a) * length(b))) * DEG;

describe("solarSystem", () => {
  it("puts the Sun at right ascension 0 and declination 0 at the March equinox, 1 AU away", () => {
    // The March equinox of 2026 is at 14:46 UTC on 20 March (USNO).
    const { sun } = solarSystem(new Date("2026-03-20T14:46:00Z"));

    // J2000 coordinates: precession since 2000 moves the equinox by about 0.36°.
    const [x, y, z] = sun;
    const ra = ((Math.atan2(y, x) * DEG + 360) % 360 + 180) % 360 - 180;
    const dec = Math.asin(z / length(sun)) * DEG;
    expect(Math.abs(ra)).toBeLessThan(0.5);
    expect(Math.abs(dec)).toBeLessThan(0.3);
    expect(length(sun)).toBeCloseTo(0.996, 2);
  });

  it("puts Jupiter opposite the Sun on the night of its opposition", () => {
    // Jupiter's opposition of 2026 is on 10 January.
    const { sun, planets } = solarSystem(new Date("2026-01-10T08:00:00Z"));
    const jupiter = planets.find((p) => p.name === "Jupiter")!;

    expect(angleBetween(sun, jupiter.position)).toBeGreaterThan(178);
  });

  it("draws each orbit around the Sun, through the planet", () => {
    const { sun, planets } = solarSystem(new Date("2026-12-10T14:00:00Z"));
    const mars = planets.find((p) => p.name === "Mars")!;

    const distances = mars.orbit.map(([x, y, z]) => length([x - sun[0], y - sun[1], z - sun[2]]));
    // Mars is 1.38 to 1.67 AU from the Sun.
    expect(Math.min(...distances)).toBeGreaterThan(1.37);
    expect(Math.max(...distances)).toBeLessThan(1.68);
    expect(mars.orbit[0]).toEqual(mars.position.map((v) => expect.closeTo(v, 2)));
  });
});

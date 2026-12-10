import { describe, expect, it } from "vitest";
import { equatorialVector, manilaHorizon, skyFrame, toScene } from "./coordinates";

// J2000 positions from the HYG database, in degrees.
const POLARIS = { ra: 37.9463, dec: 89.2641 };
const SIRIUS = { ra: 101.2872, dec: -16.7161 };

/** The difference between two azimuths, in degrees, from -180 to 180. */
const azimuthDifference = (a: number, b: number) => ((a - b + 540) % 360) - 180;

describe("manilaHorizon", () => {
  it("puts Polaris about 14.6° above the north horizon at any time of day", () => {
    const start = Date.parse("2026-12-10T00:00:00Z");
    for (let hour = 0; hour < 24; hour += 3) {
      const { altitude, azimuth } = manilaHorizon(POLARIS, new Date(start + hour * 3600_000));
      expect(altitude).toBeGreaterThan(14.6 - 1);
      expect(altitude).toBeLessThan(14.6 + 1);
      expect(Math.abs(azimuthDifference(azimuth, 0))).toBeLessThan(1);
    }
  });

  it("puts Polaris 14.6° above the horizon on average over a day, the latitude of Manila", () => {
    const start = Date.parse("2026-12-10T00:00:00Z");
    const altitudes = Array.from({ length: 144 }, (_, i) =>
      manilaHorizon(POLARIS, new Date(start + i * 600_000)).altitude,
    );
    const mean = altitudes.reduce((sum, altitude) => sum + altitude, 0) / altitudes.length;

    expect(Math.abs(mean - 14.6)).toBeLessThan(0.1);
  });

  it("lifts a star near the horizon by atmospheric refraction, as a planetarium app does", () => {
    // Sirius rises at 19:45 Manila time on 10 December 2026. Its geometric
    // altitude is 0.34°. Normal refraction (Saemundsson's formula, which
    // astronomy-engine and Stellarium use) lifts it by 0.44° to 0.78°.
    const { altitude, azimuth } = manilaHorizon(SIRIUS, new Date("2026-12-10T11:45:00Z"));

    expect(Math.abs(altitude - 0.78)).toBeLessThan(0.03);
    expect(Math.abs(azimuthDifference(azimuth, 107.41))).toBeLessThan(0.05);
  });

  it("puts Sirius at altitude 30.46° and azimuth 119.90° at 22:00 Manila time on 10 December 2026", () => {
    // Reference values from Meeus, "Astronomical Algorithms": rigorous
    // precession (chapter 21) and mean sidereal time (chapter 12).
    const { altitude, azimuth } = manilaHorizon(SIRIUS, new Date("2026-12-10T14:00:00Z"));

    expect(Math.abs(altitude - 30.46)).toBeLessThan(0.5);
    expect(Math.abs(azimuthDifference(azimuth, 119.9))).toBeLessThan(0.5);
  });
});

describe("toScene with skyFrame", () => {
  it("turns a sky position into a scene direction with +y at the zenith, -z north and +x east", () => {
    const frame = skyFrame(new Date("2026-12-10T14:00:00Z"));

    // Sirius, at altitude 30.46° and azimuth 119.90° (east-southeast).
    const [x, y, z] = toScene(frame, equatorialVector(SIRIUS));
    expect(x).toBeCloseTo(0.749, 2);
    expect(y).toBeCloseTo(0.507, 2);
    expect(z).toBeCloseTo(0.429, 2);
  });
});

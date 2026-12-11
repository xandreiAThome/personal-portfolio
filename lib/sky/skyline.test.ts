import { describe, expect, it } from "vitest";
import {
  DEFAULT_SKYLINE_SEED,
  generateSkyline,
  MANILA_BAY_RANGE,
  SKYLINE_MAX_HEIGHT_DEG,
  skylineProfile,
  skylineWindows,
} from "./skyline";

describe("skylineProfile", () => {
  it("leaves Manila Bay open with zero density and zero height", () => {
    for (const az of [200, 215, 260, 300, 320]) {
      const profile = skylineProfile(az);
      expect(profile.density).toBe(0);
      expect(profile.maxHeightDeg).toBe(0);
    }
    expect(MANILA_BAY_RANGE).toEqual({ start: 200, end: 320 });
  });

  it("caps height at 3° and peaks around Makati and BGC, with a secondary cluster at Ortigas", () => {
    const makati = skylineProfile(140);
    const bgc = skylineProfile(128);
    const ortigas = skylineProfile(100);
    const lowRise = skylineProfile(30);

    expect(makati.maxHeightDeg).toBeLessThanOrEqual(SKYLINE_MAX_HEIGHT_DEG);
    expect(bgc.maxHeightDeg).toBeLessThanOrEqual(SKYLINE_MAX_HEIGHT_DEG);
    expect(makati.maxHeightDeg).toBeGreaterThan(2.2);
    expect(bgc.maxHeightDeg).toBeGreaterThan(2.2);
    expect(makati.density).toBeGreaterThan(lowRise.density);
    expect(bgc.density).toBeGreaterThan(lowRise.density);

    expect(ortigas.maxHeightDeg).toBeGreaterThan(lowRise.maxHeightDeg);
    expect(ortigas.maxHeightDeg).toBeLessThan(makati.maxHeightDeg);
    expect(lowRise.maxHeightDeg).toBeGreaterThanOrEqual(0.5);
    expect(lowRise.maxHeightDeg).toBeLessThanOrEqual(1.3);
  });

  it("normalizes out-of-range azimuths modulo 360°", () => {
    expect(skylineProfile(-220)).toEqual(skylineProfile(140));
    expect(skylineProfile(500)).toEqual(skylineProfile(140));
    expect(skylineProfile(600)).toEqual(skylineProfile(240));
  });
});

describe("generateSkyline", () => {
  it("gives the exact same Skyline for the same seed and varies with a different seed", () => {
    const a = generateSkyline(DEFAULT_SKYLINE_SEED);
    const b = generateSkyline(DEFAULT_SKYLINE_SEED);
    const other = generateSkyline(DEFAULT_SKYLINE_SEED + 7);

    expect(a.length).toBeGreaterThan(80);
    expect(a).toEqual(b);
    expect(a).not.toEqual(other);
  });

  it("places no building inside Manila Bay and keeps every building at most 3° tall", () => {
    const buildings = generateSkyline(DEFAULT_SKYLINE_SEED);

    for (const b of buildings) {
      expect(b.azimuthDeg).toBeGreaterThanOrEqual(0);
      expect(b.azimuthDeg).toBeLessThan(360);
      expect(b.widthDeg).toBeGreaterThan(0);
      expect(b.heightDeg).toBeGreaterThan(0);
      expect(b.heightDeg).toBeLessThanOrEqual(SKYLINE_MAX_HEIGHT_DEG);

      const left = b.azimuthDeg - b.widthDeg / 2;
      const right = b.azimuthDeg + b.widthDeg / 2;
      const overlapsBay = right > MANILA_BAY_RANGE.start && left < MANILA_BAY_RANGE.end;
      expect(overlapsBay).toBe(false);
    }
  });

  it("places the tallest buildings in the Makati and BGC directions", () => {
    const buildings = generateSkyline(DEFAULT_SKYLINE_SEED);
    const inMakatiBgc = (az: number) => az >= 118 && az <= 154;

    const maxMakatiBgc = Math.max(
      ...buildings.filter((b) => inMakatiBgc(b.azimuthDeg)).map((b) => b.heightDeg),
    );
    const maxElsewhere = Math.max(
      ...buildings.filter((b) => !inMakatiBgc(b.azimuthDeg)).map((b) => b.heightDeg),
    );
    const tallest = buildings.reduce((best, b) => (b.heightDeg > best.heightDeg ? b : best));

    expect(inMakatiBgc(tallest.azimuthDeg)).toBe(true);
    expect(maxMakatiBgc).toBeGreaterThan(2.3);
    expect(maxMakatiBgc).toBeGreaterThan(maxElsewhere + 0.5);
  });
});

describe("skylineWindows", () => {
  const buildings = generateSkyline(DEFAULT_SKYLINE_SEED);

  it("places every window on a building face and never over Manila Bay", () => {
    const windows = skylineWindows(buildings, 1, DEFAULT_SKYLINE_SEED);
    expect(windows.length).toBeGreaterThan(40);

    for (const w of windows) {
      expect(w.azimuthDeg).toBeGreaterThanOrEqual(0);
      expect(w.azimuthDeg).toBeLessThan(360);
      expect(w.azimuthDeg < MANILA_BAY_RANGE.start || w.azimuthDeg > MANILA_BAY_RANGE.end).toBe(true);
      expect(w.altitudeDeg).toBeGreaterThan(0);
      expect(w.altitudeDeg).toBeLessThan(SKYLINE_MAX_HEIGHT_DEG);
      expect(w.brightness).toBeGreaterThan(0);
      expect(w.brightness).toBeLessThanOrEqual(1);

      const onBuilding = buildings.some((b) => {
        const diff = Math.abs(w.azimuthDeg - b.azimuthDeg);
        const angularDiff = Math.min(diff, 360 - diff);
        return angularDiff <= b.widthDeg / 2 + 1e-9 && w.altitudeDeg < b.heightDeg;
      });
      expect(onBuilding).toBe(true);
    }
  });

  it("is deterministic for a given seed and scales count down with lower qualityShare", () => {
    const full = skylineWindows(buildings, 1, DEFAULT_SKYLINE_SEED);
    const fullAgain = skylineWindows(buildings, 1, DEFAULT_SKYLINE_SEED);
    const half = skylineWindows(buildings, 0.5, DEFAULT_SKYLINE_SEED);
    const quarter = skylineWindows(buildings, 0.25, DEFAULT_SKYLINE_SEED);
    const none = skylineWindows(buildings, 0, DEFAULT_SKYLINE_SEED);

    expect(full).toEqual(fullAgain);
    expect(none).toHaveLength(0);
    expect(quarter.length).toBeGreaterThan(0);
    expect(quarter.length).toBeLessThan(half.length);
    expect(half.length).toBeLessThan(full.length);
    // Reducing quality drops a subset without reshuffling the surviving windows.
    expect(full.slice(0, half.length)).toEqual(half);
  });
});

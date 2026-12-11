import { describe, expect, it } from "vitest";
import {
  DEFAULT_SKYLINE_SEED,
  generateSkyline,
  MANILA_BAY_RANGE,
  projectBuildingHeightDeg,
  resolveSkylineStrips,
  SKYLINE_MAX_HEIGHT_DEG,
  skylineBeacons,
  skylineGlowStrength,
  skylineProfile,
  skylineWindows,
  type SkylineBuilding,
} from "./skyline";

describe("projectBuildingHeightDeg", () => {
  it("compresses distance gently per ADR 0002 so distant CBDs stay prominent and caps at 3°", () => {
    const malateCondo = projectBuildingHeightDeg(160, 2.2);
    const makatiTower = projectBuildingHeightDeg(259, 6.6);
    const bgcGrandHyatt = projectBuildingHeightDeg(318, 8.8);
    const extreme = projectBuildingHeightDeg(500, 1.0);

    expect(malateCondo).toBeGreaterThan(1.5);
    expect(malateCondo).toBeLessThan(2.3);
    expect(makatiTower).toBeGreaterThan(malateCondo);
    expect(bgcGrandHyatt).toBeGreaterThanOrEqual(makatiTower);
    expect(bgcGrandHyatt).toBeLessThanOrEqual(SKYLINE_MAX_HEIGHT_DEG);
    expect(extreme).toBe(SKYLINE_MAX_HEIGHT_DEG);
  });
});

describe("skylineProfile and skylineGlowStrength", () => {
  it("leaves Manila Bay open with zero density, height, and glow", () => {
    for (const az of [200, 215, 260, 300, 320]) {
      const profile = skylineProfile(az);
      expect(profile.density).toBe(0);
      expect(profile.maxHeightDeg).toBe(0);
      expect(skylineGlowStrength(az)).toBe(0);
    }
    expect(MANILA_BAY_RANGE).toEqual({ start: 200, end: 320 });
  });

  it("reflects real Makati/BGC and Ortigas clusters and normalizes azimuths modulo 360°", () => {
    const makati = skylineProfile(140);
    const bgc = skylineProfile(126);
    const ortigas = skylineProfile(105);

    expect(makati.maxHeightDeg).toBeGreaterThan(2.2);
    expect(makati.maxHeightDeg).toBeLessThanOrEqual(SKYLINE_MAX_HEIGHT_DEG);
    expect(bgc.maxHeightDeg).toBeGreaterThan(2.2);
    expect(ortigas.maxHeightDeg).toBeGreaterThan(1.5);
    expect(skylineGlowStrength(140)).toBeGreaterThan(0.5);
    expect(skylineGlowStrength(198)).toBeLessThan(skylineGlowStrength(140));

    expect(skylineProfile(-220)).toEqual(skylineProfile(140));
    expect(skylineProfile(500)).toEqual(skylineProfile(140));
    expect(skylineProfile(600)).toEqual(skylineProfile(240));
  });
});

describe("generateSkyline", () => {
  it("combines baked OSM Manila buildings with a deterministic low-rise base", () => {
    const a = generateSkyline(DEFAULT_SKYLINE_SEED);
    const b = generateSkyline(DEFAULT_SKYLINE_SEED);
    const other = generateSkyline(DEFAULT_SKYLINE_SEED + 7);

    expect(a.length).toBeGreaterThan(1000);
    expect(a).toEqual(b);
    expect(a).not.toEqual(other);
  });

  it("places no building inside Manila Bay and keeps every building at most 3° tall with positive distance", () => {
    const buildings = generateSkyline(DEFAULT_SKYLINE_SEED);

    for (const b of buildings) {
      expect(b.azimuthDeg).toBeGreaterThanOrEqual(0);
      expect(b.azimuthDeg).toBeLessThan(360);
      expect(b.widthDeg).toBeGreaterThan(0);
      expect(b.heightDeg).toBeGreaterThan(0);
      expect(b.heightDeg).toBeLessThanOrEqual(SKYLINE_MAX_HEIGHT_DEG);
      expect(b.distanceKm).toBeGreaterThan(0);

      const left = b.azimuthDeg - b.widthDeg / 2;
      const right = b.azimuthDeg + b.widthDeg / 2;
      const overlapsBay = right > MANILA_BAY_RANGE.start && left < MANILA_BAY_RANGE.end;
      expect(overlapsBay).toBe(false);
    }
  });

  it("places the tallest real tower in the Makati/BGC direction", () => {
    const buildings = generateSkyline(DEFAULT_SKYLINE_SEED);
    const inMakatiBgc = (az: number) => az >= 118 && az <= 155;
    const tallest = buildings.reduce((best, b) => (b.heightDeg > best.heightDeg ? b : best));

    expect(inMakatiBgc(tallest.azimuthDeg)).toBe(true);
    expect(tallest.heightDeg).toBeGreaterThan(2.7);
  });
});

describe("resolveSkylineStrips", () => {
  it("clips distant towers cleanly above nearer foreground buildings with zero overlap", () => {
    const near: SkylineBuilding = { azimuthDeg: 140, widthDeg: 2, heightDeg: 1.2, distanceKm: 2.0 };
    const farTall: SkylineBuilding = { azimuthDeg: 140, widthDeg: 1, heightDeg: 2.8, distanceKm: 8.5 };
    const farHidden: SkylineBuilding = { azimuthDeg: 140, widthDeg: 1, heightDeg: 0.9, distanceKm: 9.0 };

    const strips = resolveSkylineStrips([farTall, farHidden, near]);
    const center = strips.filter((s) => s.startAzDeg <= 140 && s.endAzDeg >= 140);

    expect(center).toHaveLength(2);
    expect(center[0]).toMatchObject({ bottomDeg: 0, topDeg: 1.2, distanceKm: 2.0 });
    expect(center[1]).toMatchObject({ bottomDeg: 1.2, topDeg: 2.8, distanceKm: 8.5 });
  });

  it("produces no strips inside Manila Bay for the full Manila skyline", () => {
    const strips = resolveSkylineStrips(generateSkyline(DEFAULT_SKYLINE_SEED));
    expect(strips.length).toBeGreaterThan(1000);

    for (const s of strips) {
      const mid = (s.startAzDeg + s.endAzDeg) / 2;
      expect(mid < MANILA_BAY_RANGE.start || mid > MANILA_BAY_RANGE.end).toBe(true);
      expect(s.topDeg).toBeGreaterThan(s.bottomDeg);
      expect(s.topDeg).toBeLessThanOrEqual(SKYLINE_MAX_HEIGHT_DEG);
    }
  });
});

describe("skylineWindows and skylineBeacons", () => {
  const buildings = generateSkyline(DEFAULT_SKYLINE_SEED);

  it("places every window on an exposed building face and never over Manila Bay", () => {
    const windows = skylineWindows(buildings, 1, DEFAULT_SKYLINE_SEED);
    expect(windows.length).toBeGreaterThan(120);

    for (const w of windows) {
      expect(w.azimuthDeg).toBeGreaterThanOrEqual(0);
      expect(w.azimuthDeg).toBeLessThan(360);
      expect(w.azimuthDeg < MANILA_BAY_RANGE.start || w.azimuthDeg > MANILA_BAY_RANGE.end).toBe(true);
      expect(w.altitudeDeg).toBeGreaterThan(0);
      expect(w.altitudeDeg).toBeLessThan(SKYLINE_MAX_HEIGHT_DEG);
      expect(w.brightness).toBeGreaterThan(0);
      expect(w.brightness).toBeLessThanOrEqual(1);
      expect(w.distanceKm).toBeGreaterThan(0);
    }
  });

  it("is deterministic for a given seed and scales window count down with qualityShare", () => {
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
    expect(full.slice(0, half.length)).toEqual(half);
  });

  it("places static red aviation beacons only on the tallest exposed spires outside Manila Bay", () => {
    const beacons = skylineBeacons(buildings);
    expect(beacons.length).toBeGreaterThan(8);
    expect(beacons.length).toBeLessThan(60);

    for (const beacon of beacons) {
      expect(beacon.azimuthDeg < MANILA_BAY_RANGE.start || beacon.azimuthDeg > MANILA_BAY_RANGE.end).toBe(true);
      expect(beacon.altitudeDeg).toBeGreaterThanOrEqual(2.0);
      expect(beacon.altitudeDeg).toBeLessThanOrEqual(SKYLINE_MAX_HEIGHT_DEG + 0.05);
      expect(beacon.distanceKm).toBeGreaterThan(0);
    }
  });
});

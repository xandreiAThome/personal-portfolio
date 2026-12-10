import { describe, expect, it } from "vitest";
import { deepSkyReadout, formatManilaTime, lightYearRange } from "./readout";

describe("lightYearRange", () => {
  it("gives the nearest and the farthest distance, to one decimal", () => {
    expect(lightYearRange([5.948, 4.227, 9.69])).toBe("4.2 – 9.7 light-years");
  });

  it("gives one distance when all the stars are as far", () => {
    expect(lightYearRange([4.227])).toBe("4.2 light-years");
  });
});

describe("formatManilaTime", () => {
  it("gives the local time in Manila, which is UTC+8 all year", () => {
    expect(formatManilaTime(new Date("2026-12-10T14:05:00Z"))).toMatch(/^10:05\sPM$/);
    expect(formatManilaTime(new Date("2026-06-30T23:30:00Z"))).toMatch(/^7:30\sAM$/);
  });
});

describe("deepSkyReadout", () => {
  it("gives the object name and its distance with thousands separators", () => {
    expect(deepSkyReadout("M42", 1350)).toBe("M42 · 1,350 light-years");
  });

  it("gives a distance of a million light-years or more in millions", () => {
    expect(deepSkyReadout("M31", 2_560_000)).toBe("M31 · 2.56 million light-years");
  });

  it("gives the object name alone when the distance is not known", () => {
    expect(deepSkyReadout("NGC 281", undefined)).toBe("NGC 281");
  });
});

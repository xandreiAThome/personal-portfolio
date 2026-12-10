import { describe, expect, it } from "vitest";
import { formatManilaTime, lightYearRange } from "./readout";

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

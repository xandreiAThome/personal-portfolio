import { describe, expect, it } from "vitest";
import { astrophotoReadout, catalogNames, deepSkyReadout, formatManilaTime, lightYearRange } from "./readout";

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
    expect(deepSkyReadout({ label: "M42", distance: { lightYears: 1350 } })).toBe("M42 · 1,350 light-years");
  });

  it("gives a distance of a million light-years or more in millions", () => {
    expect(deepSkyReadout({ label: "M31", distance: { lightYears: 2_560_000 } })).toBe("M31 · 2.56 million light-years");
  });

  it("gives the object name alone when the distance is not known", () => {
    expect(deepSkyReadout({ label: "NGC 281" })).toBe("NGC 281");
  });
});

describe("catalogNames", () => {
  it("gives the Messier name, then the catalog name", () => {
    expect(catalogNames({ label: "M42", name: "NGC 1976" })).toEqual(["M42", "NGC 1976"]);
  });

  it("gives the name once when the object has no Messier name", () => {
    expect(catalogNames({ label: "NGC 7000", name: "NGC 7000" })).toEqual(["NGC 7000"]);
  });
});

describe("astrophotoReadout", () => {
  const orionNebula = { label: "M42", distance: { lightYears: 1350 } };

  it("names the object of the photo and its distance", () => {
    expect(astrophotoReadout({ target: orionNebula })).toBe("M42 · 1,350 light-years");
  });

  it("names what the photo's own distance is measured to", () => {
    expect(
      astrophotoReadout({
        distance: { label: "Sgr A*" },
        target: { label: "M8", distance: { lightYears: 26700 } },
      }),
    ).toBe("Sgr A* · 26,700 light-years");
  });
});

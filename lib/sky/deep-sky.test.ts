import { describe, expect, it } from "vitest";
import { DEEP_SKY_DISTANCES, findDeepSkyObject } from "./deep-sky";

describe("findDeepSkyObject", () => {
  it("finds a Messier object at the position of its NGC entry", () => {
    // M42 is NGC 1976: RA 05h35m16.48s, Dec -05°23'22.8" (J2000).
    expect(findDeepSkyObject("M42")).toMatchObject({
      name: "NGC 1976",
      messier: 42,
      ra: expect.closeTo(83.8187, 3),
      dec: expect.closeTo(-5.3897, 3),
    });
  });

  it("finds an NGC object at its own position, whatever the spacing, case and zeros", () => {
    // NGC 7000: RA 20h59m17.14s, Dec +44°31'43.6" (J2000).
    const expected = {
      name: "NGC 7000",
      messier: null,
      commonName: "North America Nebula",
      ra: expect.closeTo(314.8214, 3),
      dec: expect.closeTo(44.5288, 3),
    };
    expect(findDeepSkyObject("NGC 7000")).toMatchObject(expected);
    expect(findDeepSkyObject(" ngc7000 ")).toMatchObject(expected);
    expect(findDeepSkyObject("NGC 224")).toEqual(findDeepSkyObject("NGC0224"));
  });

  it("finds the Messier objects that OpenNGC lists only in its addendum", () => {
    // The Pleiades: RA 03h47m28.6s, Dec +24°06'19".
    expect(findDeepSkyObject("M45")).toMatchObject({
      name: "Mel 22",
      commonName: "Pleiades",
      ra: expect.closeTo(56.8692, 3),
      dec: expect.closeTo(24.1053, 3),
    });
    expect(findDeepSkyObject("M 40")).toMatchObject({ name: "M40", messier: 40 });
  });

  it("labels an object by its Messier name if it has one, else by its catalog name", () => {
    expect(findDeepSkyObject("NGC 1976")?.label).toBe("M42");
    expect(findDeepSkyObject("m 45")?.label).toBe("M45");
    expect(findDeepSkyObject("ngc7000")?.label).toBe("NGC 7000");
  });

  it("follows a duplicate designation to its main entry", () => {
    expect(findDeepSkyObject("IC 11")?.name).toBe("NGC 281");
    // OpenNGC takes M102 to be a duplicate of M101.
    expect(findDeepSkyObject("M102")?.name).toBe("NGC 5457");
  });

  it("gives the distance from the distance table, with its source", () => {
    // Menten et al. 2007: 414 pc to the Orion Nebula, which is 1,350 light-years.
    expect(findDeepSkyObject("M42")).toMatchObject({
      distance: { lightYears: 1350, source: expect.stringContaining("Menten") },
    });
    // The Andromeda Galaxy, 785 kpc (McConnachie et al. 2005).
    expect(findDeepSkyObject("M31")?.distance?.lightYears).toBe(2_560_000);
  });

  it("gives no distance for an object that is not in the distance table", () => {
    expect(findDeepSkyObject("NGC 281")?.distance).toBeUndefined();
  });

  it("has a distance table where every row names a catalog object and cites a source", () => {
    for (const [name, row] of Object.entries(DEEP_SKY_DISTANCES)) {
      expect(findDeepSkyObject(name)?.name, name).toBe(name);
      expect(row.source, name).toContain(row.cite.split(" ")[0]);
      expect(row.url, name).toMatch(/^https:\/\//);
    }
  });

  it("finds nothing for a name that is not in the catalog", () => {
    expect(findDeepSkyObject("M111")).toBeUndefined();
    expect(findDeepSkyObject("Vulcan")).toBeUndefined();
  });
});

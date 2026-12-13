import { describe, expect, it } from "vitest";
import { assignStars, findNearbyStar, type NearbyStar } from "./stars";

const star = (name: string, distance: number): NearbyStar => ({
  name,
  ra: 0,
  dec: 0,
  distance,
  mag: 1,
  ci: 0.5,
});

// Sorted by distance, like data/sky/nearby-stars.json.
const catalog = [star("Proxima", 4.2), star("Barnard", 6), star("Wolf", 7.8), star("Sirius", 8.6)];

describe("assignStars", () => {
  it("gives the Projects the nearest stars, in `order`", () => {
    const projects = [{ order: 3 }, { order: 1 }, { order: 2 }];

    expect(assignStars(projects, catalog).map((s) => s.name)).toEqual([
      "Wolf",
      "Proxima",
      "Barnard",
    ]);
  });

  it("uses the `star` field of a Project, and skips that star for the others", () => {
    const projects = [{ order: 1 }, { order: 2, star: "proxima" }, { order: 3 }];

    expect(assignStars(projects, catalog).map((s) => s.name)).toEqual([
      "Barnard",
      "Proxima",
      "Wolf",
    ]);
  });
});

describe("findNearbyStar", () => {
  it("finds a star of the real catalog by name, ignoring case and spaces at the ends", () => {
    expect(findNearbyStar(" sirius ")).toMatchObject({ name: "Sirius" });
    expect(findNearbyStar("Vulcan")).toBeUndefined();
  });
});

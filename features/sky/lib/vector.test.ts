import { describe, expect, it } from "vitest";
import { turnToward } from "./vector";

describe("turnToward", () => {
  it("turns a unit vector part of the way to another, along the great circle", () => {
    const halfway = turnToward([1, 0, 0], [0, 1, 0], 0.5);

    expect(halfway[0]).toBeCloseTo(Math.SQRT1_2, 6);
    expect(halfway[1]).toBeCloseTo(Math.SQRT1_2, 6);
    expect(halfway[2]).toBeCloseTo(0, 6);
  });

  it("stays put at 0 and arrives at 1", () => {
    expect(turnToward([1, 0, 0], [0, 0, 1], 0)).toEqual([1, 0, 0]);
    const arrived = turnToward([1, 0, 0], [0, 0, 1], 1);
    expect(arrived[2]).toBeCloseTo(1, 6);
  });

  it("can turn to the opposite direction", () => {
    const turned = turnToward([1, 0, 0], [-1, 0, 0], 0.5);

    expect(Math.hypot(...turned)).toBeCloseTo(1, 6);
    expect(turned[0]).toBeCloseTo(0, 6);
  });
});

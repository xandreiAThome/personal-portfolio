import { describe, expect, it } from "vitest";
import { MANILA, formatCoordinates } from "./place";

describe("formatCoordinates", () => {
  it("gives the latitude and the longitude of Manila, north and east", () => {
    expect(formatCoordinates(MANILA)).toBe("14.5995° N · 120.9842° E");
  });

  it("gives a place south of the equator and west of Greenwich as S and W", () => {
    expect(formatCoordinates({ latitude: -33.8568, longitude: -70.6483 })).toBe(
      "33.8568° S · 70.6483° W",
    );
  });
});

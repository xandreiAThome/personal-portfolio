import { describe, expect, it } from "vitest";
import { EARTH_RADIUS, EARTH_SURFACE_POS } from "@/features/journey/lib/earth-to-sun";
import { TWINKLE_FULL_ALTITUDE, TWINKLE_NONE_ALTITUDE, twinkleStrength } from "./twinkle";

const atAltitude = (altitude: number): [number, number, number] => [0, EARTH_RADIUS + altitude, 0];

describe("twinkleStrength", () => {
  it("is full on the ground at Manila, the Hero pose", () => {
    expect(twinkleStrength(EARTH_SURFACE_POS)).toBe(1);
  });

  it("is full up to the full-strength altitude", () => {
    expect(twinkleStrength(atAltitude(TWINKLE_FULL_ALTITUDE))).toBe(1);
  });

  it("is zero above the air", () => {
    expect(twinkleStrength(atAltitude(TWINKLE_NONE_ALTITUDE))).toBe(0);
    expect(twinkleStrength([0, 0, 5])).toBe(0);
  });

  it("falls smoothly while the camera climbs", () => {
    const low = twinkleStrength(atAltitude(0.08));
    const high = twinkleStrength(atAltitude(0.2));
    expect(low).toBeGreaterThan(high);
    expect(low).toBeLessThan(1);
    expect(high).toBeGreaterThan(0);
  });

  it("does not depend on the direction of the camera from the Earth", () => {
    expect(twinkleStrength([EARTH_RADIUS + 0.1, 0, 0])).toBeCloseTo(twinkleStrength(atAltitude(0.1)));
  });
});

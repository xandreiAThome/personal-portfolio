import { describe, expect, it } from "vitest";
import { dot, length, normalize, sub, type Vec3 } from "@/features/sky/lib/vector";
import { visibleGlobePoint, type Globe } from "./globe-point";

const globe: Globe = { center: [0, 0, 0], radius: 1 };
const camera: Vec3 = [0, 0, 10];
const HORIZON_COS = globe.radius / 10;

/** The cosine of the angle between the point's surface normal and the line to the camera. */
const facing = (point: Vec3) =>
  dot(normalize(sub(point, globe.center)), normalize(sub(camera, globe.center)));

describe("visibleGlobePoint", () => {
  it("keeps a point on the face toward the camera, even close to the horizon limb", () => {
    const centered: Vec3 = [0, 0.6, 0.8];
    expect(visibleGlobePoint(centered, globe, camera)).toEqual({ point: centered, onFarSide: false });

    // Just inside the true horizon limb (cos = 0.2 > 0.1): still physically visible, so keep exact point.
    const nearLimb: Vec3 = [0, Math.sqrt(1 - 0.2 * 0.2), 0.2];
    expect(visibleGlobePoint(nearLimb, globe, camera)).toEqual({ point: nearLimb, onFarSide: false });
  });

  it("moves a point on the far side to the true horizon edge, on the point's side", () => {
    const point: Vec3 = [0, 0.6, -0.8];
    const marked = visibleGlobePoint(point, globe, camera);
    expect(marked.onFarSide).toBe(true);
    expect(length(marked.point)).toBeCloseTo(1, 6);
    expect(facing(marked.point)).toBeCloseTo(HORIZON_COS, 6);
    // Toward the hidden point: up, like it.
    expect(marked.point[0]).toBeCloseTo(0, 6);
    expect(marked.point[1]).toBeGreaterThan(0.99);
  });

  it("moves a point just past the horizon to the same horizon point as a deeper one on its side", () => {
    const nearEdge = visibleGlobePoint([0.995, 0, -0.0999], globe, camera);
    const deep = visibleGlobePoint([0.6, 0, -0.8], globe, camera);
    expect(nearEdge.onFarSide).toBe(true);
    expect(deep.onFarSide).toBe(true);
    expect(nearEdge.point[0]).toBeCloseTo(deep.point[0], 6);
    expect(nearEdge.point[2]).toBeCloseTo(deep.point[2], 6);
  });

  it("meets the visible point continuously right at the horizon limb", () => {
    const atHorizon: Vec3 = [Math.sqrt(1 - HORIZON_COS * HORIZON_COS), 0, HORIZON_COS];
    const justBehind: Vec3 = [Math.sqrt(1 - (HORIZON_COS - 1e-6) ** 2), 0, HORIZON_COS - 1e-6];
    const front = visibleGlobePoint(atHorizon, globe, camera);
    const back = visibleGlobePoint(justBehind, globe, camera);
    expect(front.onFarSide).toBe(false);
    expect(back.onFarSide).toBe(true);
    expect(back.point[0]).toBeCloseTo(front.point[0], 5);
    expect(back.point[2]).toBeCloseTo(front.point[2], 5);
  });

  it("picks a horizon point for a point exactly behind the globe", () => {
    const marked = visibleGlobePoint([0, 0, -1], globe, camera);
    expect(marked.onFarSide).toBe(true);
    expect(length(marked.point)).toBeCloseTo(1, 6);
    expect(facing(marked.point)).toBeCloseTo(HORIZON_COS, 6);
  });

  it("works for a globe away from the origin", () => {
    const moved: Globe = { center: [5, 5, 5], radius: 2 };
    const marked = visibleGlobePoint([5, 5, 3], moved, [5, 5, 25]);
    expect(marked.onFarSide).toBe(true);
    expect(length(sub(marked.point, moved.center))).toBeCloseTo(2, 6);
    expect(marked.point[2]).toBeGreaterThan(5);
  });

  it("keeps the point when the camera is inside the globe", () => {
    const point: Vec3 = [0, 0, -1];
    expect(visibleGlobePoint(point, globe, [0, 0, 0.5])).toEqual({ point, onFarSide: false });
  });
});

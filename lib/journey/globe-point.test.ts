import { describe, expect, it } from "vitest";
import { dot, length, normalize, sub, type Vec3 } from "@/lib/sky/vector";
import { GLOBE_EDGE_INSET, visibleGlobePoint, type Globe } from "./globe-point";

const globe: Globe = { center: [0, 0, 0], radius: 1 };
const camera: Vec3 = [0, 0, 10];

/** The cosine of the angle between the point's surface normal and the line to the camera. */
const facing = (point: Vec3) =>
  dot(normalize(sub(point, globe.center)), normalize(sub(camera, globe.center)));

describe("visibleGlobePoint", () => {
  it("keeps a point on the face toward the camera", () => {
    const point: Vec3 = [0, 0.6, 0.8];
    expect(visibleGlobePoint(point, globe, camera)).toEqual(point);
  });

  it("moves a point on the far side to the visible edge, on the point's side", () => {
    const point: Vec3 = [0, 0.6, -0.8];
    const marked = visibleGlobePoint(point, globe, camera);
    expect(length(marked)).toBeCloseTo(1, 6);
    // Just inside the visible edge, so the mark sits on the globe.
    expect(facing(marked)).toBeCloseTo(globe.radius / 10 + GLOBE_EDGE_INSET, 6);
    // Toward the hidden point: up, like it.
    expect(marked[0]).toBeCloseTo(0, 6);
    expect(marked[1]).toBeGreaterThan(0.9);
  });

  it("moves a point just past the edge to the same edge point as a deeper one on its side", () => {
    const nearEdge = visibleGlobePoint([0.995, 0, -0.0999], globe, camera);
    const deep = visibleGlobePoint([0.6, 0, -0.8], globe, camera);
    expect(nearEdge[0]).toBeCloseTo(deep[0], 6);
    expect(nearEdge[2]).toBeCloseTo(deep[2], 6);
  });

  it("picks an edge point for a point exactly behind the globe", () => {
    const marked = visibleGlobePoint([0, 0, -1], globe, camera);
    expect(length(marked)).toBeCloseTo(1, 6);
    expect(facing(marked)).toBeCloseTo(globe.radius / 10 + GLOBE_EDGE_INSET, 6);
  });

  it("works for a globe away from the origin", () => {
    const moved: Globe = { center: [5, 5, 5], radius: 2 };
    const marked = visibleGlobePoint([5, 5, 3], moved, [5, 5, 25]);
    expect(length(sub(marked, moved.center))).toBeCloseTo(2, 6);
    expect(marked[2]).toBeGreaterThan(5);
  });

  it("keeps the point when the camera is inside the globe", () => {
    const point: Vec3 = [0, 0, -1];
    expect(visibleGlobePoint(point, globe, [0, 0, 0.5])).toEqual(point);
  });
});

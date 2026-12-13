import { describe, expect, it } from "vitest";
import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { anchoredRect, leaderOrigin, projectedPlaneRect } from "./label-obstacles";

const SIZE = { width: 1440, height: 900 };

/** A camera at the origin looking down -Z, as three.js sets it up. */
function cameraAtOrigin() {
  const camera = new PerspectiveCamera(60, SIZE.width / SIZE.height, 0.5, 1000);
  camera.updateMatrixWorld();
  return camera;
}

function planeAt(position: [number, number, number], quaternion = new Quaternion()) {
  return new Matrix4().compose(new Vector3(...position), quaternion, new Vector3(1, 1, 1));
}

describe("projectedPlaneRect", () => {
  it("gives the screen box of a plane that faces the camera", () => {
    // At 10 units, a 60 degree field of view shows 2 * 10 * tan(30 deg) = 11.547 units
    // over 900 px: 77.94 px per unit.
    const rect = projectedPlaneRect(
      planeAt([0, 0, -10]),
      { left: -1, right: 1, bottom: -0.5, top: 0.5 },
      cameraAtOrigin(),
      SIZE,
    );

    expect(rect).not.toBeNull();
    expect(rect!.left).toBeCloseTo(642.06, 1);
    expect(rect!.right).toBeCloseTo(797.94, 1);
    expect(rect!.top).toBeCloseTo(411.03, 1);
    expect(rect!.bottom).toBeCloseTo(488.97, 1);
  });

  it("covers every corner of a tilted plane", () => {
    // Turned 60 degrees about the vertical axis: the near edge is taller on screen than the far edge.
    const turned = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 3);
    const rect = projectedPlaneRect(
      planeAt([0, 0, -10], turned),
      { left: -2, right: 2, bottom: -1, top: 1 },
      cameraAtOrigin(),
      SIZE,
    )!;

    // The edge at local x = -2 comes 1.73 units nearer (z = -8.27) and 1 unit left. With a
    // focal length of 450 / tan(30 deg) = 779.4 px, its half height is 1 / 8.27 * 779.4 = 94.3 px
    // and its x is 720 - 94.3 = 625.7 px.
    expect(rect.top).toBeCloseTo(450 - 94.3, 0);
    expect(rect.bottom).toBeCloseTo(450 + 94.3, 0);
    expect(rect.left).toBeCloseTo(625.7, 0);
  });

  it("gives nothing for a plane behind the camera", () => {
    const rect = projectedPlaneRect(
      planeAt([0, 0, 10]),
      { left: -1, right: 1, bottom: -0.5, top: 0.5 },
      cameraAtOrigin(),
      SIZE,
    );

    expect(rect).toBeNull();
  });
});

describe("anchoredRect", () => {
  it("gives the screen box of a flat Plate drawn around its projected anchor", () => {
    // A 400 x 300 px Plate drawn at half size around (720, 450).
    expect(anchoredRect({ x: 720, y: 450 }, 400, 300, 0.5)).toEqual({
      left: 620,
      top: 375,
      right: 820,
      bottom: 525,
    });
  });

  it("gives the screen box of a flat Plate that hangs from its projected anchor", () => {
    expect(anchoredRect({ x: 720, y: 450 }, 400, 300, 0.5, "top")).toEqual({
      left: 620,
      top: 450,
      right: 820,
      bottom: 600,
    });
  });
});

describe("leaderOrigin", () => {
  const rect = { left: 100, top: 200, right: 400, bottom: 500 };

  it("leaves the side that faces the target, level with it, a gap out from the edge", () => {
    expect(leaderOrigin(rect, { x: 900, y: 300 }, 10)).toEqual({ x: 410, y: 300 });
  });

  it("leaves the nearest corner for a target off to the side and above", () => {
    const origin = leaderOrigin(rect, { x: 700, y: -100 }, 0)!;
    expect(origin).toEqual({ x: 400, y: 200 });
  });

  it("moves the gap along the line to the target", () => {
    const origin = leaderOrigin(rect, { x: 700, y: -100 }, 10)!;
    const away = Math.hypot(origin.x - 400, origin.y - 200);
    expect(away).toBeCloseTo(10, 6);
    expect(origin.x).toBeGreaterThan(400);
    expect(origin.y).toBeLessThan(200);
  });

  it("draws no line for a target on or near the box", () => {
    expect(leaderOrigin(rect, { x: 250, y: 300 }, 10)).toBeNull();
    expect(leaderOrigin(rect, { x: 405, y: 300 }, 10)).toBeNull();
  });
});

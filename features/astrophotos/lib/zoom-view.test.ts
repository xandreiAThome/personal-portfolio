import { describe, expect, it } from "vitest";
import { fitView, panBy, zoomAt, type ZoomFrame } from "./zoom-view";

// A 4000 × 2000 photo in an 800 × 800 viewer: it fits at scale 0.2, 800 × 400 on screen.
const frame: ZoomFrame = { image: { width: 4000, height: 2000 }, box: { width: 800, height: 800 } };

describe("fitView", () => {
  it("shows the whole image, centered", () => {
    expect(fitView(frame)).toEqual({ scale: 0.2, x: 0, y: 0 });
  });
});

describe("zoomAt", () => {
  it("keeps the point of the image under the pointer in place", () => {
    // The pointer is 100 px right of and 50 px above the center of the box.
    const view = zoomAt(fitView(frame), { x: 100, y: -50 }, 0.8, frame);

    // That point is 500, -250 image pixels from the center of the image, before and after.
    expect(view.scale).toBe(0.8);
    expect((100 - view.x) / view.scale).toBeCloseTo(500, 6);
    expect((-50 - view.y) / view.scale).toBeCloseTo(-250, 6);
  });

  it("does not zoom out past the whole image, or in past 2 screen pixels for each image pixel", () => {
    expect(zoomAt(fitView(frame), { x: 0, y: 0 }, 0.05, frame).scale).toBe(0.2);
    expect(zoomAt(fitView(frame), { x: 0, y: 0 }, 9, frame).scale).toBe(2);
  });

  it("centers the image again when it is smaller than the box", () => {
    const zoomedIn = zoomAt(fitView(frame), { x: 300, y: 0 }, 1, frame);

    expect(zoomAt(zoomedIn, { x: 300, y: 0 }, 0.2, frame)).toEqual({ scale: 0.2, x: 0, y: 0 });
  });
});

describe("panBy", () => {
  it("moves the image with the pointer", () => {
    const view = { scale: 1, x: 0, y: 0 };

    expect(panBy(view, { x: 30, y: -20 }, frame)).toEqual({ scale: 1, x: 30, y: -20 });
  });

  it("stops at the edges of the image, and does not move an image that fits", () => {
    // At scale 1 the image is 4000 × 2000: it can move 1600 px left or right, 600 px up or down.
    expect(panBy({ scale: 1, x: 0, y: 0 }, { x: 5000, y: -5000 }, frame)).toEqual({
      scale: 1,
      x: 1600,
      y: -600,
    });
    expect(panBy(fitView(frame), { x: 50, y: 50 }, frame)).toEqual(fitView(frame));
  });
});

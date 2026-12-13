import { describe, expect, it } from "vitest";
import { LABEL_PRIORITY, resolveLabelOverlaps } from "./label-overlap";

describe("resolveLabelOverlaps", () => {
  it("fades out the lower-priority label when two labels overlap (planet beats skill)", () => {
    const visible = resolveLabelOverlaps([
      { id: "skill-react", x: 300, y: 200, width: 60, height: 16, priority: LABEL_PRIORITY.skill },
      { id: "solar-Mars", x: 310, y: 204, width: 50, height: 16, priority: LABEL_PRIORITY.planet },
    ]);

    expect(visible.has("solar-Mars")).toBe(true);
    expect(visible.has("skill-react")).toBe(false);
  });

  it("keeps both labels when they do not overlap", () => {
    const visible = resolveLabelOverlaps([
      { id: "solar-Mars", x: 100, y: 200, width: 50, height: 16, priority: LABEL_PRIORITY.planet },
      { id: "skill-react", x: 300, y: 200, width: 60, height: 16, priority: LABEL_PRIORITY.skill },
    ]);

    expect(visible.has("solar-Mars")).toBe(true);
    expect(visible.has("skill-react")).toBe(true);
  });

  it("allows a third label to remain visible when the middle overlapping label was already hidden", () => {
    const visible = resolveLabelOverlaps([
      { id: "planet", x: 100, y: 100, width: 60, height: 16, priority: LABEL_PRIORITY.planet },
      { id: "skill-mid", x: 145, y: 100, width: 60, height: 16, priority: LABEL_PRIORITY.skill },
      { id: "skill-far", x: 195, y: 100, width: 60, height: 16, priority: LABEL_PRIORITY.skill },
    ]);

    // `skill-mid` overlaps `planet` and is hidden; `skill-far` does not overlap `planet`, so it stays visible.
    expect(visible.has("planet")).toBe(true);
    expect(visible.has("skill-mid")).toBe(false);
    expect(visible.has("skill-far")).toBe(true);
  });

  it("breaks ties deterministically by input order when priorities are equal", () => {
    const visible = resolveLabelOverlaps([
      { id: "skill-first", x: 200, y: 200, width: 70, height: 16, priority: LABEL_PRIORITY.skill },
      { id: "skill-second", x: 215, y: 200, width: 70, height: 16, priority: LABEL_PRIORITY.skill },
    ]);

    expect(visible.has("skill-first")).toBe(true);
    expect(visible.has("skill-second")).toBe(false);
  });

  it("hides labels that fall outside the viewport safe bounds or collide with chrome obstacle rects", () => {
    const visible = resolveLabelOverlaps(
      [
        { id: "in-nav", x: 600, y: 36, width: 60, height: 16, priority: LABEL_PRIORITY.skill },
        { id: "at-rail", x: 375, y: 400, width: 50, height: 16, priority: LABEL_PRIORITY.skill },
        { id: "in-readout", x: 260, y: 110, width: 70, height: 16, priority: LABEL_PRIORITY.skill },
        { id: "clear-sky", x: 180, y: 260, width: 60, height: 16, priority: LABEL_PRIORITY.skill },
      ],
      4,
      {
        safeBounds: { left: 12, top: 72, right: 346, bottom: 820 },
        avoidRects: [{ left: 150, top: 64, right: 380, bottom: 140 }],
      },
    );

    expect(visible.has("in-nav")).toBe(false);
    expect(visible.has("at-rail")).toBe(false);
    expect(visible.has("in-readout")).toBe(false);
    expect(visible.has("clear-sky")).toBe(true);
  });
});

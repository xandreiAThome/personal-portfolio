import { describe, expect, it } from "vitest";
import {
  blendByWaypoint,
  cameraPose,
  currentWaypoint,
  journeyProgress,
  sectionHoldRanges,
} from "./progress";

// Three Sections. Each hold range is the scroll range where the camera holds
// at that Section's Waypoint.
const holdRanges = [
  { start: 0, end: 0 },
  { start: 1000, end: 1400 },
  { start: 2400, end: 2400 },
];

const waypoints = [
  { position: [0, 0, 0], target: [0, 1, -10], up: [0, 1, 0] },
  { position: [50, 10, -100], target: [60, 0, -150], up: [0, 1, 0] },
  { position: [-200, 300, -900], target: [0, 0, -1500], up: [1, 0, 0] },
] as const;

describe("journeyProgress", () => {
  it("returns the two Waypoints and a local value of 0.5 halfway along the flight between them", () => {
    // The flight from Waypoint 1 to Waypoint 2 runs from the end of hold
    // range 1 (1400) to the start of hold range 2 (2400).
    expect(journeyProgress(1900, holdRanges)).toEqual({ from: 1, to: 2, t: 0.5 });
  });
});

describe("currentWaypoint", () => {
  it("is the Waypoint the camera left until it is halfway to the next one", () => {
    expect(currentWaypoint(journeyProgress(1800, holdRanges))).toBe(1);
    expect(currentWaypoint(journeyProgress(2000, holdRanges))).toBe(2);
  });
});

describe("sectionHoldRanges", () => {
  it("holds at each Waypoint while its Section fills the screen", () => {
    const sections = [
      { top: 0, height: 800 },
      { top: 800, height: 800 },
      { top: 1600, height: 2000 },
      { top: 3600, height: 900 },
    ];
    expect(sectionHoldRanges(sections, 800, 3900)).toEqual([
      { start: 0, end: 0 },
      { start: 800, end: 800 },
      { start: 1600, end: 2800 },
      { start: 3600, end: 3700 },
    ]);
  });

  it("ends the last hold range at the bottom of the page when the last Section is short", () => {
    const sections = [
      { top: 0, height: 800 },
      { top: 800, height: 300 },
    ];
    expect(sectionHoldRanges(sections, 800, 300)).toEqual([
      { start: 0, end: 0 },
      { start: 300, end: 300 },
    ]);
  });
});

describe("cameraPose", () => {
  it("puts the camera at the first Waypoint at progress 0", () => {
    expect(cameraPose(waypoints, journeyProgress(0, holdRanges))).toEqual(waypoints[0]);
  });

  it("puts the camera at the last Waypoint at the end of the page", () => {
    expect(cameraPose(waypoints, journeyProgress(2400, holdRanges))).toEqual(waypoints[2]);
  });

  it("holds the camera at a Waypoint while its Section fills the screen", () => {
    expect(cameraPose(waypoints, journeyProgress(1200, holdRanges))).toEqual(waypoints[1]);
  });

  it("turns the camera's up direction halfway between two Waypoints' up directions halfway along the flight", () => {
    const { up } = cameraPose(waypoints, journeyProgress(1900, holdRanges));

    expect(up[0]).toBeCloseTo(Math.SQRT1_2);
    expect(up[1]).toBeCloseTo(Math.SQRT1_2);
    expect(up[2]).toBeCloseTo(0);
  });
});

describe("blendByWaypoint", () => {
  it("gives the value of the Waypoint the camera holds at", () => {
    expect(blendByWaypoint([1, 0, 0.5], journeyProgress(1200, holdRanges))).toBe(0);
  });

  it("eases from one Waypoint's value to the next one's, like the camera", () => {
    // A quarter of the flight from Waypoint 0 to Waypoint 1, eased: 0.15625.
    expect(blendByWaypoint([1, 0, 0.5], { from: 0, to: 1, t: 0.25 })).toBeCloseTo(0.84375);
  });
});

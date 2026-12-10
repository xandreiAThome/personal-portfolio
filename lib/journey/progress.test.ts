import { describe, expect, it } from "vitest";
import { cameraPose, currentWaypoint, journeyProgress, sectionStops } from "./progress";

// Three Sections. Each Stop is the scroll range where the camera holds at
// that Section's Waypoint.
const stops = [
  { start: 0, end: 0 },
  { start: 1000, end: 1400 },
  { start: 2400, end: 2400 },
];

const waypoints = [
  { position: [0, 0, 0], target: [0, 1, -10] },
  { position: [50, 10, -100], target: [60, 0, -150] },
  { position: [-200, 300, -900], target: [0, 0, -1500] },
] as const;

describe("journeyProgress", () => {
  it("returns the two Waypoints and a local value of 0.5 halfway between two Section positions", () => {
    expect(journeyProgress(1900, stops)).toEqual({ from: 1, to: 2, t: 0.5 });
  });
});

describe("currentWaypoint", () => {
  it("is the Waypoint the camera left until it is halfway to the next one", () => {
    expect(currentWaypoint(journeyProgress(1800, stops))).toBe(1);
    expect(currentWaypoint(journeyProgress(2000, stops))).toBe(2);
  });
});

describe("sectionStops", () => {
  it("holds at each Waypoint while its Section fills the screen", () => {
    const sections = [
      { top: 0, height: 800 },
      { top: 800, height: 800 },
      { top: 1600, height: 2000 },
      { top: 3600, height: 900 },
    ];
    expect(sectionStops(sections, 800, 3900)).toEqual([
      { start: 0, end: 0 },
      { start: 800, end: 800 },
      { start: 1600, end: 2800 },
      { start: 3600, end: 3700 },
    ]);
  });

  it("ends the last Stop at the bottom of the page when the last Section is short", () => {
    const sections = [
      { top: 0, height: 800 },
      { top: 800, height: 300 },
    ];
    expect(sectionStops(sections, 800, 300)).toEqual([
      { start: 0, end: 0 },
      { start: 300, end: 300 },
    ]);
  });
});

describe("cameraPose", () => {
  it("puts the camera at the first Waypoint at progress 0", () => {
    expect(cameraPose(waypoints, journeyProgress(0, stops))).toEqual(waypoints[0]);
  });

  it("puts the camera at the last Waypoint at the end of the page", () => {
    expect(cameraPose(waypoints, journeyProgress(2400, stops))).toEqual(waypoints[2]);
  });

  it("holds the camera at a Waypoint while its Section fills the screen", () => {
    expect(cameraPose(waypoints, journeyProgress(1200, stops))).toEqual(waypoints[1]);
  });
});

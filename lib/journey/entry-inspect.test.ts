import { describe, expect, it } from "vitest";
import {
  blendCameraPoses,
  createIdleInspect,
  entryPlateState,
  INSPECT_DURATIONS_MS,
  inspectFlightCaption,
  inspectReadout,
  introPlateState,
  sampleInspect,
  settleInspectIfElapsed,
  startDepartInspect,
  startEnterInspect,
  startExitInspect,
  startSwitchInspect,
  wrapEntryIndex,
} from "./entry-inspect";
import { buildTimeline, sampleTimeline } from "./timeline";

describe("wrapEntryIndex", () => {
  it("wraps forward and backward cleanly across entry bounds", () => {
    expect(wrapEntryIndex(0, 1, 7)).toBe(1);
    expect(wrapEntryIndex(6, 1, 7)).toBe(0);
    expect(wrapEntryIndex(0, -1, 7)).toBe(6);
    expect(wrapEntryIndex(3, -1, 7)).toBe(2);
    expect(wrapEntryIndex(0, 1, 1)).toBe(0);
  });
});

describe("entry inspection transitions and Plate states", () => {
  const timeline = buildTimeline({ projectCount: 3, astrophotoCount: 2 });
  const projectsSample = sampleTimeline(timeline, timeline.holdOf("projects")!.start + 0.5);
  const toProjectsSample = sampleTimeline(timeline, timeline.flightById("flight-about-to-projects")!.start + 0.9 * 2.5);

  it("shows the Section Intro Plate at its vertical Hold and hides it when entering an entry", () => {
    const idle = sampleInspect(createIdleInspect(), 1000);
    expect(introPlateState(projectsSample, idle, "projects")).toEqual({ opacity: 1, faceWeight: 1 });
    expect(introPlateState(projectsSample, idle, "astrophotos")).toEqual({ opacity: 0, faceWeight: 0 });
    expect(introPlateState(toProjectsSample, idle, "projects").opacity).toBeGreaterThan(0);

    // Entering Project #1: Intro tilts away early, Project #1 turns in near arrival.
    const entering = startEnterInspect("projects", 1, 1000);
    const early = sampleInspect(entering, 1000 + INSPECT_DURATIONS_MS.enter * 0.12);
    expect(introPlateState(projectsSample, early, "projects").opacity).toBeGreaterThan(0);
    expect(introPlateState(projectsSample, early, "projects").opacity).toBeLessThan(1);
    expect(entryPlateState(early, "projects", 1)).toEqual({ opacity: 0, faceWeight: 0 });

    const late = sampleInspect(entering, 1000 + INSPECT_DURATIONS_MS.enter * 0.85);
    expect(introPlateState(projectsSample, late, "projects")).toEqual({ opacity: 0, faceWeight: 0 });
    expect(entryPlateState(late, "projects", 1).opacity).toBeGreaterThan(0);
    expect(entryPlateState(late, "projects", 0)).toEqual({ opacity: 0, faceWeight: 0 });

    // Settled at Project #1: Intro hidden, only Project #1 faces visitor at opacity 1.
    const settled = sampleInspect(entering, 1000 + INSPECT_DURATIONS_MS.enter + 50);
    expect(introPlateState(projectsSample, settled, "projects")).toEqual({ opacity: 0, faceWeight: 0 });
    expect(entryPlateState(settled, "projects", 1)).toEqual({ opacity: 1, faceWeight: 1 });
    expect(entryPlateState(settled, "projects", 0)).toEqual({ opacity: 0, faceWeight: 0 });
  });

  it("hands over smoothly when switching entries and brings the Intro back on exit", () => {
    const switching = startSwitchInspect("projects", 1, 2, 2000);
    const early = sampleInspect(switching, 2000 + INSPECT_DURATIONS_MS.switch * 0.15);
    expect(entryPlateState(early, "projects", 1).opacity).toBeGreaterThan(0);
    expect(entryPlateState(early, "projects", 2)).toEqual({ opacity: 0, faceWeight: 0 });

    const late = sampleInspect(switching, 2000 + INSPECT_DURATIONS_MS.switch * 0.85);
    expect(entryPlateState(late, "projects", 1)).toEqual({ opacity: 0, faceWeight: 0 });
    expect(entryPlateState(late, "projects", 2).opacity).toBeGreaterThan(0);

    // Exiting back to Intro: Project #2 tilts away early, Intro returns near end.
    const exiting = startExitInspect("projects", 2, 4000);
    const exitEarly = sampleInspect(exiting, 4000 + INSPECT_DURATIONS_MS.exit * 0.15);
    expect(entryPlateState(exitEarly, "projects", 2).opacity).toBeGreaterThan(0);
    expect(introPlateState(projectsSample, exitEarly, "projects")).toEqual({ opacity: 0, faceWeight: 0 });

    const exitLate = sampleInspect(exiting, 4000 + INSPECT_DURATIONS_MS.exit * 0.85);
    expect(entryPlateState(exitLate, "projects", 2)).toEqual({ opacity: 0, faceWeight: 0 });
    expect(introPlateState(projectsSample, exitLate, "projects").opacity).toBeGreaterThan(0);

    const settled = settleInspectIfElapsed(exiting, 4000 + INSPECT_DURATIONS_MS.exit + 10);
    expect(settled).toEqual(createIdleInspect());
  });

  it("keeps the Intro hidden and fades out the entry during a vertical departure", () => {
    const pose = { position: [0, 0, 10] as const, target: [0, 0, 0] as const, up: [0, 1, 0] as const };
    const departing = startDepartInspect("projects", 0, 5000, pose);
    const early = sampleInspect(departing, 5000 + INSPECT_DURATIONS_MS.depart * 0.1);
    expect(entryPlateState(early, "projects", 0).opacity).toBeGreaterThan(0);
    expect(introPlateState(projectsSample, early, "projects")).toEqual({ opacity: 0, faceWeight: 0 });

    const done = sampleInspect(departing, 5000 + INSPECT_DURATIONS_MS.depart + 10);
    expect(done.section).toBeNull();
    expect(done.transition).toBeNull();
  });
});

describe("inspectReadout and inspectFlightCaption", () => {
  const distances = {
    projectStars: [
      { name: "Proxima Centauri", distance: 4.227 },
      { name: "Sirius", distance: 8.601 },
    ],
    astrophotoTargets: [
      { objectName: "Great Orion Nebula", distance: 1350 },
      { objectName: "Rosette Nebula" },
    ],
  };

  it("reports the star distance and name while settled on a Project, and interpolates during switch", () => {
    const settled = sampleInspect(startEnterInspect("projects", 1, 0), 2000);
    expect(inspectReadout(settled, distances)).toEqual({ value: "8.6 light-years", detail: "Sirius" });
    expect(inspectFlightCaption(settled, distances)).toBeNull();

    const switching = sampleInspect(startSwitchInspect("projects", 0, 1, 0), INSPECT_DURATIONS_MS.switch * 0.5);
    expect(inspectReadout(switching, distances)).toEqual({ value: "6.6 light-years", detail: null });
    expect(inspectFlightCaption(switching, distances)).toMatchObject({
      title: "Sirius",
      detail: "8.6 light-years",
    });
  });

  it("handles Astrophoto objects with known and unknown distances", () => {
    const settledKnown = sampleInspect(startEnterInspect("astrophotos", 0, 0), 2000);
    expect(inspectReadout(settledKnown, distances)).toEqual({
      value: "1,350 light-years",
      detail: "Great Orion Nebula",
    });

    const settledUnknown = sampleInspect(startEnterInspect("astrophotos", 1, 0), 2000);
    expect(inspectReadout(settledUnknown, distances)).toEqual({
      value: "Rosette Nebula",
      detail: null,
    });

    const enteringUnknown = sampleInspect(startEnterInspect("astrophotos", 1, 0), INSPECT_DURATIONS_MS.enter * 0.45);
    expect(inspectFlightCaption(enteringUnknown, distances)).toMatchObject({
      title: "Rosette Nebula",
      detail: "",
    });
  });

  it("blends camera poses cleanly at endpoints and across 180-degree turns", () => {
    const a = { position: [10, 0, 0] as const, target: [0, 0, 0] as const, up: [0, 1, 0] as const };
    const b = { position: [0, 0, 20] as const, target: [0, 0, 0] as const, up: [0, 1, 0] as const };
    expect(blendCameraPoses(a, b, 0).position).toEqual([10, 0, 0]);
    expect(blendCameraPoses(a, b, 1).position).toEqual([0, 0, 20]);

    // Anti-parallel look directions: quaternion slerp rotates continuously without NaN or collapse.
    const facingPosZ = { position: [0, 0, 0] as const, target: [0, 0, 10] as const, up: [0, 1, 0] as const };
    const facingNegZ = { position: [0, 0, 100] as const, target: [0, 0, 90] as const, up: [0, 1, 0] as const };
    const mid = blendCameraPoses(facingPosZ, facingNegZ, 0.5);
    expect(mid.position).toEqual([0, 0, 50]);
    const dir = [mid.target[0] - mid.position[0], mid.target[1] - mid.position[1], mid.target[2] - mid.position[2]];
    expect(Math.hypot(...dir)).toBeCloseTo(100, 3);
    expect(dir.every(Number.isFinite)).toBe(true);
  });
});

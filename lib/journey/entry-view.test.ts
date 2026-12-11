import { describe, expect, it } from "vitest";
import {
  blendCameraPoses,
  createIdleEntryView,
  currentEntry,
  ENTRY_SCROLL_QUIET_MS,
  entryPlateState,
  entryScrollHint,
  entryScrollTarget,
  gateEntryScroll,
  ENTRY_FLIGHT_MS,
  entryFlightCaption,
  entryReadout,
  introPlateState,
  isExitingEntry,
  isInEntry,
  sampleEntryView,
  entryViewSection,
  settleEntryView,
  settleEntryViewIfElapsed,
  startLeaveEntry,
  startOpenEntry,
  startCloseEntry,
  startSwitchEntry,
  wrapEntryIndex,
} from "./entry-view";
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

describe("entryScrollTarget", () => {
  it("steps to the next Entry on scroll down and to the previous one on scroll up", () => {
    expect(entryScrollTarget(0, 7, 1)).toEqual({ kind: "entry", index: 1 });
    expect(entryScrollTarget(3, 7, 1)).toEqual({ kind: "entry", index: 4 });
    expect(entryScrollTarget(3, 7, -1)).toEqual({ kind: "entry", index: 2 });
    expect(entryScrollTarget(6, 7, -1)).toEqual({ kind: "entry", index: 5 });
  });

  it("goes on to the next section from the last Entry, without wrapping", () => {
    expect(entryScrollTarget(6, 7, 1)).toEqual({ kind: "next-section" });
  });

  it("goes back to the Intro Hold from the first Entry, without wrapping", () => {
    expect(entryScrollTarget(0, 7, -1)).toEqual({ kind: "intro" });
  });

  it("treats a single Entry as both the first and the last", () => {
    expect(entryScrollTarget(0, 1, 1)).toEqual({ kind: "next-section" });
    expect(entryScrollTarget(0, 1, -1)).toEqual({ kind: "intro" });
  });
});

describe("entryScrollHint", () => {
  it("names the next Entry, with the scroll gesture for desktop or phone", () => {
    const hint = { section: "projects", index: 0, count: 7, nextSectionLabel: "Astrophotos" } as const;
    expect(entryScrollHint({ ...hint, touch: false })).toBe("Scroll for next project");
    expect(entryScrollHint({ ...hint, touch: true })).toBe("Swipe up for next project");
    expect(entryScrollHint({ ...hint, section: "astrophotos", touch: false })).toBe("Scroll for next photo");
  });

  it("names the next section on the last Entry", () => {
    const last = { section: "astrophotos", index: 2, count: 3, nextSectionLabel: "Contact" } as const;
    expect(entryScrollHint({ ...last, touch: false })).toBe("Scroll to Contact");
    expect(entryScrollHint({ ...last, touch: true })).toBe("Swipe up to Contact");
  });
});

describe("gateEntryScroll", () => {
  it("takes a scroll step when idle and stays busy for the step's Flight", () => {
    expect(gateEntryScroll(0, 1000, 1050)).toEqual({ step: true, busyUntilMs: 2050 });
  });

  it("ignores scroll input while busy, so one gesture moves one Entry", () => {
    const gate = gateEntryScroll(2050, 1500, 1050);
    expect(gate.step).toBe(false);
    expect(gate.busyUntilMs).toBe(2050);
  });

  it("stays busy while trackpad momentum keeps scrolling past the end of the Flight", () => {
    const late = gateEntryScroll(2050, 2000, 1050);
    expect(late).toEqual({ step: false, busyUntilMs: 2000 + ENTRY_SCROLL_QUIET_MS });
    const later = gateEntryScroll(late.busyUntilMs, 2100, 1050);
    expect(later).toEqual({ step: false, busyUntilMs: 2100 + ENTRY_SCROLL_QUIET_MS });
  });

  it("takes the next step once the scroll input has been quiet after the Flight", () => {
    expect(gateEntryScroll(2350, 2350, 1050).step).toBe(true);
  });
});

describe("Entry view Flights and Plate states", () => {
  const timeline = buildTimeline({ projectCount: 3, astrophotoCount: 2 });
  const projectsSample = sampleTimeline(timeline, timeline.holdOf("projects")!.start + 0.5);
  const toProjectsSample = sampleTimeline(timeline, timeline.flightById("flight-about-to-projects")!.start + 0.9 * 2.5);

  it("shows the Section Intro Plate at its vertical Hold and hides it when entering an entry", () => {
    const idle = sampleEntryView(createIdleEntryView(), 1000);
    expect(introPlateState(projectsSample, idle, "projects")).toEqual({ opacity: 1, faceWeight: 1 });
    expect(introPlateState(projectsSample, idle, "astrophotos")).toEqual({ opacity: 0, faceWeight: 0 });
    expect(introPlateState(toProjectsSample, idle, "projects").opacity).toBeGreaterThan(0);

    // Entering Project #1: Intro tilts away early, Project #1 turns in near arrival.
    const entering = startOpenEntry("projects", 1, 1000);
    const early = sampleEntryView(entering, 1000 + ENTRY_FLIGHT_MS.enter * 0.12);
    expect(introPlateState(projectsSample, early, "projects").opacity).toBeGreaterThan(0);
    expect(introPlateState(projectsSample, early, "projects").opacity).toBeLessThan(1);
    expect(entryPlateState(early, "projects", 1)).toEqual({ opacity: 0, faceWeight: 0 });

    const late = sampleEntryView(entering, 1000 + ENTRY_FLIGHT_MS.enter * 0.85);
    expect(introPlateState(projectsSample, late, "projects")).toEqual({ opacity: 0, faceWeight: 0 });
    expect(entryPlateState(late, "projects", 1).opacity).toBeGreaterThan(0);
    expect(entryPlateState(late, "projects", 0)).toEqual({ opacity: 0, faceWeight: 0 });

    // Settled at Project #1: Intro hidden, only Project #1 faces visitor at opacity 1.
    const settled = sampleEntryView(entering, 1000 + ENTRY_FLIGHT_MS.enter + 50);
    expect(introPlateState(projectsSample, settled, "projects")).toEqual({ opacity: 0, faceWeight: 0 });
    expect(entryPlateState(settled, "projects", 1)).toEqual({ opacity: 1, faceWeight: 1 });
    expect(entryPlateState(settled, "projects", 0)).toEqual({ opacity: 0, faceWeight: 0 });
  });

  it("hands over smoothly when switching entries and brings the Intro back on exit", () => {
    const switching = startSwitchEntry("projects", 1, 2, 2000);
    const early = sampleEntryView(switching, 2000 + ENTRY_FLIGHT_MS.switch * 0.15);
    expect(entryPlateState(early, "projects", 1).opacity).toBeGreaterThan(0);
    expect(entryPlateState(early, "projects", 2)).toEqual({ opacity: 0, faceWeight: 0 });

    const late = sampleEntryView(switching, 2000 + ENTRY_FLIGHT_MS.switch * 0.85);
    expect(entryPlateState(late, "projects", 1)).toEqual({ opacity: 0, faceWeight: 0 });
    expect(entryPlateState(late, "projects", 2).opacity).toBeGreaterThan(0);

    // Exiting back to Intro: Project #2 tilts away early, Intro returns near end.
    const exiting = startCloseEntry("projects", 2, 4000);
    const exitEarly = sampleEntryView(exiting, 4000 + ENTRY_FLIGHT_MS.exit * 0.15);
    expect(entryPlateState(exitEarly, "projects", 2).opacity).toBeGreaterThan(0);
    expect(introPlateState(projectsSample, exitEarly, "projects")).toEqual({ opacity: 0, faceWeight: 0 });

    const exitLate = sampleEntryView(exiting, 4000 + ENTRY_FLIGHT_MS.exit * 0.85);
    expect(entryPlateState(exitLate, "projects", 2)).toEqual({ opacity: 0, faceWeight: 0 });
    expect(introPlateState(projectsSample, exitLate, "projects").opacity).toBeGreaterThan(0);

    const settled = settleEntryViewIfElapsed(exiting, 4000 + ENTRY_FLIGHT_MS.exit + 10);
    expect(settled).toEqual(createIdleEntryView());
  });

  it("keeps the Intro hidden and fades out the entry during a vertical departure", () => {
    const pose = { position: [0, 0, 10] as const, target: [0, 0, 0] as const, up: [0, 1, 0] as const };
    const departing = startLeaveEntry("projects", 0, 5000, pose);
    const early = sampleEntryView(departing, 5000 + ENTRY_FLIGHT_MS.depart * 0.1);
    expect(entryPlateState(early, "projects", 0).opacity).toBeGreaterThan(0);
    expect(introPlateState(projectsSample, early, "projects")).toEqual({ opacity: 0, faceWeight: 0 });

    const done = sampleEntryView(departing, 5000 + ENTRY_FLIGHT_MS.depart + 10);
    expect(done.section).toBeNull();
    expect(done.flight).toBeNull();
  });
});

describe("entryReadout and entryFlightCaption", () => {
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
    const settled = sampleEntryView(startOpenEntry("projects", 1, 0), 2000);
    expect(entryReadout(settled, distances)).toEqual({ value: "8.6 light-years", detail: "Sirius" });
    expect(entryFlightCaption(settled, distances)).toBeNull();

    const switching = sampleEntryView(startSwitchEntry("projects", 0, 1, 0), ENTRY_FLIGHT_MS.switch * 0.5);
    expect(entryReadout(switching, distances)).toEqual({ value: "6.6 light-years", detail: null });
    expect(entryFlightCaption(switching, distances)).toMatchObject({
      title: "Sirius",
      detail: "8.6 light-years",
    });
  });

  it("handles Astrophoto objects with known and unknown distances", () => {
    const settledKnown = sampleEntryView(startOpenEntry("astrophotos", 0, 0), 2000);
    expect(entryReadout(settledKnown, distances)).toEqual({
      value: "1,350 light-years",
      detail: "Great Orion Nebula",
    });

    const settledUnknown = sampleEntryView(startOpenEntry("astrophotos", 1, 0), 2000);
    expect(entryReadout(settledUnknown, distances)).toEqual({
      value: "Rosette Nebula",
      detail: null,
    });

    const enteringUnknown = sampleEntryView(startOpenEntry("astrophotos", 1, 0), ENTRY_FLIGHT_MS.enter * 0.45);
    expect(entryFlightCaption(enteringUnknown, distances)).toMatchObject({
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

describe("Entry view queries", () => {
  const pose = { position: [0, 0, 10] as const, target: [0, 0, 0] as const, up: [0, 1, 0] as const };

  it("settles an elapsed Flight and stores the settled state", () => {
    const ref = { current: startOpenEntry("projects", 2, 1000) };

    const flying = settleEntryView(ref, 1000 + ENTRY_FLIGHT_MS.enter / 2);
    expect(flying.flight?.kind).toBe("enter");

    const settled = settleEntryView(ref, 1000 + ENTRY_FLIGHT_MS.enter + 1);
    expect(settled).toEqual({ section: "projects", index: 2, flight: null });
    expect(ref.current).toBe(settled);
  });

  it("counts an Entry as open from the start of the Flight into it until the visitor leaves it", () => {
    expect(isInEntry(createIdleEntryView())).toBe(false);
    expect(isInEntry(startOpenEntry("projects", 1, 0))).toBe(true);
    expect(isInEntry(startSwitchEntry("astrophotos", 0, 1, 0))).toBe(true);
    expect(isInEntry(startCloseEntry("projects", 1, 0))).toBe(false);
    expect(isInEntry(startLeaveEntry("projects", 1, 0, pose))).toBe(false);
  });

  it("tells the Flight back to the Intro from the other Flights", () => {
    expect(isExitingEntry(startCloseEntry("projects", 1, 0))).toBe(true);
    expect(isExitingEntry(startOpenEntry("projects", 1, 0))).toBe(false);
    expect(isExitingEntry(startLeaveEntry("projects", 1, 0, pose))).toBe(false);
    expect(isExitingEntry(createIdleEntryView())).toBe(false);
  });

  it("gives the entry the camera is at, flying to, or flying back from", () => {
    expect(currentEntry(createIdleEntryView())).toBeNull();
    expect(currentEntry({ section: "projects", index: 3, flight: null })).toEqual({ section: "projects", index: 3 });
    expect(currentEntry(startSwitchEntry("astrophotos", 0, 2, 0))).toEqual({ section: "astrophotos", index: 2 });
    expect(currentEntry(startCloseEntry("projects", 4, 0))).toEqual({ section: "projects", index: 4 });
    expect(currentEntry(startLeaveEntry("astrophotos", 1, 0, pose))).toEqual({ section: "astrophotos", index: 1 });
  });

  it("gives the Section whose Hold the Entry view keeps, but not during a departure", () => {
    expect(entryViewSection(createIdleEntryView())).toBeNull();
    expect(entryViewSection(startOpenEntry("projects", 0, 0))).toBe("projects");
    expect(entryViewSection(startCloseEntry("astrophotos", 0, 0))).toBe("astrophotos");
    expect(entryViewSection(startLeaveEntry("projects", 0, 0, pose))).toBeNull();
  });
});

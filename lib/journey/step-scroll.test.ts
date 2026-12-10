import { describe, expect, it } from "vitest";
import { buildTimeline } from "./timeline";
import {
  buildControlledStops,
  canScrollInDirection,
  completeFlight,
  createStepScrollState,
  flightDurationSec,
  flightEasing,
  handleStepGesture,
  requestDirectFlight,
  resolveActiveStop,
  shouldBypassStepScroll,
  syncStopFromScroll,
} from "./step-scroll";

describe("step-scroll stops and flight durations", () => {
  const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

  it("orders Hero, About, Skill Constellation, and Projects stops at their exact scroll positions", () => {
    const stops = buildControlledStops({
      timeline,
      viewportHeight: 900,
      projectsTopPx: 4950,
      maxScrollPx: 10_000,
    });

    expect(stops).toEqual([
      { id: "home", targetPx: 0 },
      { id: "about", targetPx: 3150 }, // 3.5 * 900
      { id: "skills", targetPx: 4050 }, // 4.5 * 900
      { id: "projects", targetPx: 4950 },
    ]);
  });

  it("uses tuned durations for adjacent stops and caps direct multi-stop jumps", () => {
    expect(flightDurationSec("home", "about")).toBeCloseTo(3.0, 2);
    expect(flightDurationSec("about", "home")).toBeCloseTo(3.0, 2);
    expect(flightDurationSec("about", "skills")).toBeCloseTo(1.1, 2);
    expect(flightDurationSec("skills", "about")).toBeCloseTo(1.1, 2);
    expect(flightDurationSec("skills", "projects")).toBeCloseTo(1.4, 2);
    expect(flightDurationSec("projects", "skills")).toBeCloseTo(1.4, 2);

    // Direct jumps stay capped between 1.6s and 2.6s.
    for (const [from, to] of [
      ["home", "projects"],
      ["projects", "home"],
      ["home", "skills"],
      ["about", "projects"],
      ["home", "contact"],
      ["contact", "home"],
    ] as const) {
      const duration = flightDurationSec(from, to);
      expect(duration).toBeGreaterThanOrEqual(1.6);
      expect(duration).toBeLessThanOrEqual(2.6);
    }
  });
});

describe("step-scroll state machine transitions", () => {
  const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });
  const stops = buildControlledStops({
    timeline,
    viewportHeight: 900,
    projectsTopPx: 4950,
    maxScrollPx: 10_000,
  });

  it("steps cleanly forward and backward across Hero -> About -> Skill Constellation -> Projects", () => {
    let state = createStepScrollState();

    // Home -> About
    const step1 = handleStepGesture(state, stops, { direction: 1, scrollY: 0, nowMs: 1000 });
    expect(step1.action).toBe("fly");
    if (step1.action !== "fly") return;
    expect(step1.toId).toBe("about");
    expect(step1.targetPx).toBe(3150);
    expect(step1.durationSec).toBeCloseTo(3.0, 2);

    // Arrive at About
    state = completeFlight(step1.state, stops, 4000);
    expect(state.stopIndex).toBe(1);
    expect(state.flight).toBeNull();

    // After settle cooldown: About -> Skill Constellation
    const step2 = handleStepGesture(state, stops, { direction: 1, scrollY: 3150, nowMs: 4500 });
    expect(step2.action).toBe("fly");
    if (step2.action !== "fly") return;
    expect(step2.toId).toBe("skills");
    expect(step2.targetPx).toBe(4050);
    expect(step2.durationSec).toBeCloseTo(1.1, 2);

    // Arrive at Skills, wait past cooldown -> Projects
    state = completeFlight(step2.state, stops, 5600);
    const step3 = handleStepGesture(state, stops, { direction: 1, scrollY: 4050, nowMs: 6000 });
    expect(step3.action).toBe("fly");
    if (step3.action !== "fly") return;
    expect(step3.toId).toBe("projects");
    expect(step3.targetPx).toBe(4950);
    expect(step3.durationSec).toBeCloseTo(1.4, 2);

    // Arrive at Projects, then step UP back to Skills
    state = completeFlight(step3.state, stops, 7400);
    const back1 = handleStepGesture(state, stops, { direction: -1, scrollY: 4950, nowMs: 7500 });
    expect(back1.action).toBe("fly");
    if (back1.action !== "fly") return;
    expect(back1.toId).toBe("skills");
    expect(back1.targetPx).toBe(4050);
    expect(back1.durationSec).toBeCloseTo(1.4, 2);
  });

  it("provides a smooth monotonic ease-in-out curve for timed flights", () => {
    expect(flightEasing(0)).toBe(0);
    expect(flightEasing(0.5)).toBeCloseTo(0.5, 5);
    expect(flightEasing(1)).toBe(1);
    // Monotonically increasing and gentle near endpoints.
    expect(flightEasing(0.1)).toBeLessThan(0.05);
    expect(flightEasing(0.9)).toBeGreaterThan(0.95);
    let prev = 0;
    for (let i = 1; i <= 20; i++) {
      const val = flightEasing(i / 20);
      expect(val).toBeGreaterThan(prev);
      prev = val;
    }
  });

  it("ignores same-direction inertia during a flight and for 350ms after arrival", () => {
    const start = handleStepGesture(createStepScrollState(), stops, {
      direction: 1,
      scrollY: 0,
      nowMs: 1000,
    });
    expect(start.action).toBe("fly");
    if (start.action !== "fly") return;

    // Mid-flight same-direction wheel burst -> ignored, flight stays intact.
    const duringFlight = handleStepGesture(start.state, stops, {
      direction: 1,
      scrollY: 1200,
      nowMs: 2200,
    });
    expect(duringFlight.action).toBe("ignore");
    expect(duringFlight.state.flight?.toId).toBe("about");

    // Arrives at t = 4000ms. Same-direction event at 4200ms (200ms later) -> ignored.
    const arrived = completeFlight(start.state, stops, 4000);
    const duringCooldown = handleStepGesture(arrived, stops, {
      direction: 1,
      scrollY: 3150,
      nowMs: 4200,
    });
    expect(duringCooldown.action).toBe("ignore");
    expect(duringCooldown.state.flight).toBeNull();

    // Still ignored at 349ms after arrival.
    const edgeCooldown = handleStepGesture(arrived, stops, {
      direction: 1,
      scrollY: 3150,
      nowMs: 4349,
    });
    expect(edgeCooldown.action).toBe("ignore");

    // Opposite direction during cooldown IS allowed (deliberate reversal, not inertia).
    const oppositeDuringCooldown = handleStepGesture(arrived, stops, {
      direction: -1,
      scrollY: 3150,
      nowMs: 4150,
    });
    expect(oppositeDuringCooldown.action).toBe("fly");
    if (oppositeDuringCooldown.action === "fly") {
      expect(oppositeDuringCooldown.toId).toBe("home");
    }

    // At 350ms after arrival, same-direction advances cleanly to Skill Constellation.
    const afterCooldown = handleStepGesture(arrived, stops, {
      direction: 1,
      scrollY: 3150,
      nowMs: 4350,
    });
    expect(afterCooldown.action).toBe("fly");
    if (afterCooldown.action === "fly") {
      expect(afterCooldown.toId).toBe("skills");
    }
  });

  it("also protects against same-direction inertia right after arriving at Projects", () => {
    const start = handleStepGesture(createStepScrollState(2), stops, {
      direction: 1,
      scrollY: 4050,
      nowMs: 1000,
    });
    expect(start.action).toBe("fly");
    if (start.action !== "fly") return;

    const arrivedAtProjects = completeFlight(start.state, stops, 2400);
    // 100ms after landing at #projects, leftover trackpad momentum is absorbed.
    const inertia = handleStepGesture(arrivedAtProjects, stops, {
      direction: 1,
      scrollY: 4950,
      nowMs: 2500,
    });
    expect(inertia.action).toBe("ignore");

    // Once cooldown clears, scrolling down passes through to free scroll.
    const freeDown = handleStepGesture(arrivedAtProjects, stops, {
      direction: 1,
      scrollY: 4950,
      nowMs: 2800,
    });
    expect(freeDown.action).toBe("pass-through");
  });

  it("reverses smoothly back to the origin stop when scrolling in the opposite direction mid-flight", () => {
    // Launch Home -> About (3.0s) at t = 1000ms.
    const outbound = handleStepGesture(createStepScrollState(0), stops, {
      direction: 1,
      scrollY: 0,
      nowMs: 1000,
    });
    expect(outbound.action).toBe("fly");
    if (outbound.action !== "fly") return;

    // Halfway through (t = 2500ms, 50% elapsed), scroll UP -> reverse back to Home.
    const reversed = handleStepGesture(outbound.state, stops, {
      direction: -1,
      scrollY: 1575,
      nowMs: 2500,
    });
    expect(reversed.action).toBe("fly");
    if (reversed.action !== "fly") return;
    expect(reversed.toId).toBe("home");
    expect(reversed.targetPx).toBe(0);
    // Proportional to elapsed progress (~1.5s, strictly shorter than full 3.0s).
    expect(reversed.durationSec).toBeGreaterThan(0.8);
    expect(reversed.durationSec).toBeLessThan(2.0);
    expect(reversed.state.flight?.fromId).toBe("about");
    expect(reversed.state.flight?.toId).toBe("home");

    // Reversing a second time mid-return flies back toward About.
    const reversedAgain = handleStepGesture(reversed.state, stops, {
      direction: 1,
      scrollY: 750,
      nowMs: 3100,
    });
    expect(reversedAgain.action).toBe("fly");
    if (reversedAgain.action !== "fly") return;
    expect(reversedAgain.toId).toBe("about");
    expect(reversedAgain.targetPx).toBe(3150);
  });

  it("interrupts active flights and cooldowns immediately on direct navigation jumps", () => {
    // Mid-flight Home -> About: clicking "Projects" interrupts immediately.
    const inFlight = handleStepGesture(createStepScrollState(0), stops, {
      direction: 1,
      scrollY: 0,
      nowMs: 1000,
    });
    expect(inFlight.action).toBe("fly");
    if (inFlight.action !== "fly") return;

    const directJump = requestDirectFlight(inFlight.state, stops, {
      targetId: "projects",
      scrollY: 1100,
      nowMs: 1800,
    });
    expect(directJump).not.toBeNull();
    expect(directJump!.targetPx).toBe(4950);
    expect(directJump!.durationSec).toBeGreaterThanOrEqual(1.6);
    expect(directJump!.durationSec).toBeLessThanOrEqual(2.6);
    expect(directJump!.state.flight?.direct).toBe(true);
    expect(directJump!.state.flight?.toId).toBe("projects");

    // During settle cooldown after arriving at Projects, clicking Skill Constellation works immediately.
    const arrived = completeFlight(directJump!.state, stops, 4200);
    const jumpToSkills = requestDirectFlight(arrived, stops, {
      targetId: "skills",
      scrollY: 4950,
      nowMs: 4250,
    });
    expect(jumpToSkills).not.toBeNull();
    expect(jumpToSkills!.targetPx).toBe(4050);
    expect(jumpToSkills!.durationSec).toBeCloseTo(1.4, 2);
  });

  it("releases into free scroll below Projects and intercepts upward scroll at the top of #projects", () => {
    let state = createStepScrollState(3);
    // Scrolled into Projects (well past projectsTop + 6): both up and down pass through.
    state = syncStopFromScroll(state, stops, 5600, 1000);
    expect(
      handleStepGesture(state, stops, { direction: 1, scrollY: 5600, nowMs: 1100 }).action,
    ).toBe("pass-through");
    expect(
      handleStepGesture(state, stops, { direction: -1, scrollY: 5600, nowMs: 1200 }).action,
    ).toBe("pass-through");

    // Back at the top edge of #projects (scrollY = projectsTop + 6): scrolling UP intercepts to Skill Constellation.
    const backUp = handleStepGesture(state, stops, { direction: -1, scrollY: 4956, nowMs: 1300 });
    expect(backUp.action).toBe("fly");
    if (backUp.action !== "fly") return;
    expect(backUp.toId).toBe("skills");
    expect(backUp.targetPx).toBe(4050);

    // At projectsTop + 7 (just outside tolerance): still free scroll.
    const outsideEdge = handleStepGesture(state, stops, {
      direction: -1,
      scrollY: 4957,
      nowMs: 1300,
    });
    expect(outsideEdge.action).toBe("pass-through");
  });

  it("syncs active stop smoothly from native scrollbar drags without disturbing an active flight", () => {
    // Dragged scrollbar to near About Hold while idle -> syncs stopIndex to 1 ("about").
    const idle = createStepScrollState(0);
    const syncedAbout = syncStopFromScroll(idle, stops, 3120, 1000);
    expect(syncedAbout.stopIndex).toBe(1);

    // Dragged scrollbar to near Skill Constellation -> syncs stopIndex to 2 ("skills").
    const syncedSkills = syncStopFromScroll(syncedAbout, stops, 4020, 1200);
    expect(syncedSkills.stopIndex).toBe(2);

    // During an active flight, scroll updates do NOT overwrite stopIndex or cancel the flight.
    const flying = handleStepGesture(createStepScrollState(0), stops, {
      direction: 1,
      scrollY: 0,
      nowMs: 2000,
    });
    if (flying.action !== "fly") return;
    const midSync = syncStopFromScroll(flying.state, stops, 2500, 3000);
    expect(midSync.flight?.toId).toBe("about");
  });
});

describe("step-scroll pass-through guards and active stop resolution", () => {
  const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

  it("bypasses step-scroll in static mode, when a dialog is open, or in interactive controls", () => {
    // Active in live mode with no dialog or form focus.
    expect(
      shouldBypassStepScroll({
        sceneMode: "live",
        hasOpenDialog: false,
        kind: "wheel",
      }),
    ).toBe(false);

    // Disabled in static accessible mode or before scene mode resolves.
    expect(
      shouldBypassStepScroll({
        sceneMode: "static",
        hasOpenDialog: false,
        kind: "wheel",
      }),
    ).toBe(true);
    expect(
      shouldBypassStepScroll({
        sceneMode: "pending",
        hasOpenDialog: false,
        kind: "wheel",
      }),
    ).toBe(true);

    // Disabled when any dialog/modal is open.
    expect(
      shouldBypassStepScroll({
        sceneMode: "live",
        hasOpenDialog: true,
        kind: "wheel",
      }),
    ).toBe(true);

    // Disabled when focus is inside form controls or contenteditable.
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
      expect(
        shouldBypassStepScroll({
          sceneMode: "live",
          hasOpenDialog: false,
          kind: "keyboard",
          key: "ArrowDown",
          targetTagName: tagName,
        }),
      ).toBe(true);
    }
    expect(
      shouldBypassStepScroll({
        sceneMode: "live",
        hasOpenDialog: false,
        kind: "keyboard",
        key: "ArrowDown",
        targetIsContentEditable: true,
      }),
    ).toBe(true);

    // Space on a button or link must activate the control rather than scroll.
    expect(
      shouldBypassStepScroll({
        sceneMode: "live",
        hasOpenDialog: false,
        kind: "keyboard",
        key: " ",
        targetTagName: "BUTTON",
      }),
    ).toBe(true);
    expect(
      shouldBypassStepScroll({
        sceneMode: "live",
        hasOpenDialog: false,
        kind: "keyboard",
        key: " ",
        targetTagName: "A",
      }),
    ).toBe(true);

    // ArrowDown on a button is still allowed to step-scroll.
    expect(
      shouldBypassStepScroll({
        sceneMode: "live",
        hasOpenDialog: false,
        kind: "keyboard",
        key: "ArrowDown",
        targetTagName: "BUTTON",
      }),
    ).toBe(false);

    // Ancestor scrollable container in gesture direction bypasses step-scroll.
    expect(
      shouldBypassStepScroll({
        sceneMode: "live",
        hasOpenDialog: false,
        kind: "wheel",
        hasScrollableAncestor: true,
      }),
    ).toBe(true);
  });

  it("detects when an inner scrollable container can still scroll in the gesture direction", () => {
    // Overflowing mobile About caption at top: can scroll DOWN, cannot scroll UP.
    expect(canScrollInDirection({ scrollTop: 0, scrollHeight: 500, clientHeight: 300 }, 1)).toBe(true);
    expect(canScrollInDirection({ scrollTop: 0, scrollHeight: 500, clientHeight: 300 }, -1)).toBe(false);

    // Scrolled to middle: can scroll both directions.
    expect(canScrollInDirection({ scrollTop: 100, scrollHeight: 500, clientHeight: 300 }, 1)).toBe(true);
    expect(canScrollInDirection({ scrollTop: 100, scrollHeight: 500, clientHeight: 300 }, -1)).toBe(true);

    // Scrolled to bottom: cannot scroll DOWN, can scroll UP.
    expect(canScrollInDirection({ scrollTop: 200, scrollHeight: 500, clientHeight: 300 }, 1)).toBe(false);
    expect(canScrollInDirection({ scrollTop: 200, scrollHeight: 500, clientHeight: 300 }, -1)).toBe(true);

    // Non-overflowing container: cannot scroll either way.
    expect(canScrollInDirection({ scrollTop: 0, scrollHeight: 300, clientHeight: 300 }, 1)).toBe(false);
    expect(canScrollInDirection({ scrollTop: 0, scrollHeight: 300, clientHeight: 300 }, -1)).toBe(false);
  });

  it("resolves activeStop across Home, About, Skill Constellation, and lower Waypoints", () => {
    expect(resolveActiveStop(timeline, 0, "home")).toBe("home");
    expect(resolveActiveStop(timeline, 1.8, "home")).toBe("home");
    expect(resolveActiveStop(timeline, 2.8, "about")).toBe("about");
    expect(resolveActiveStop(timeline, 3.5, "about")).toBe("about");
    expect(resolveActiveStop(timeline, 3.9, "about")).toBe("about");
    // Past midpoint of About Hold (4.0..4.5) and while leaving About -> Skill Constellation.
    expect(resolveActiveStop(timeline, 4.1, "about")).toBe("skills");
    expect(resolveActiveStop(timeline, 4.5, "about")).toBe("skills");
    expect(resolveActiveStop(timeline, 4.8, "about")).toBe("skills");
    // Once Projects / Astrophotos / Contact take over:
    expect(resolveActiveStop(timeline, 5.5, "projects")).toBe("projects");
    expect(resolveActiveStop(timeline, 8.0, "astrophotos")).toBe("astrophotos");
    expect(resolveActiveStop(timeline, 11.0, "contact")).toBe("contact");
  });
});

import { describe, expect, it } from "vitest";
import { buildTimeline } from "./timeline";
import {
  buildControlledStops,
  canScrollInDirection,
  completeFlight,
  flightTargetOf,
  itemHoldId,
  itemIndexIn,
  parseItemHoldId,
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

  it("orders Hero, About, Skill Constellation, one stop per Project Hold and one per Astrophoto Hold", () => {
    const stops = buildControlledStops({
      timeline,
      viewportHeight: 900,
      maxScrollPx: 30_000,
    });

    expect(stops).toEqual([
      { id: "home", targetPx: 0 },
      { id: "about", targetPx: 2250 }, // 2.5 * 900 (hold-about.start)
      { id: "skills", targetPx: 5400 }, // 6.0 * 900 (hold-skills.start)
      { id: "projects-0", targetPx: 8550 }, // 9.5 * 900 (hold-projects-0.start)
      { id: "projects-1", targetPx: 9900 }, // 11.0 * 900
      { id: "projects-2", targetPx: 11250 },
      { id: "projects-3", targetPx: 12600 },
      { id: "projects-4", targetPx: 13950 },
      { id: "projects-5", targetPx: 15300 },
      { id: "projects-6", targetPx: 16650 }, // 18.5 * 900 (last Project Hold)
      { id: "astrophotos-0", targetPx: 19800 }, // 22.0 * 900 (hold-astrophotos-0.start)
      { id: "astrophotos-1", targetPx: 21150 }, // 23.5 * 900
      { id: "astrophotos-2", targetPx: 22500 }, // 25.0 * 900 (last Astrophoto Hold)
    ]);
  });

  it("stops where Contact begins when there are no Astrophotos, so the Flight to the Milky Way is a step too", () => {
    const stops = buildControlledStops({
      timeline: buildTimeline({ projectCount: 2, astrophotoCount: 0 }),
      viewportHeight: 900,
      maxScrollPx: 30_000,
    });

    expect(stops.map((stop) => stop.id)).toEqual([
      "home",
      "about",
      "skills",
      "projects-0",
      "projects-1",
      "contact",
    ]);
    expect(stops.at(-1)!.targetPx).toBe(13050); // 14.5 * 900 (hold-contact.start)
  });

  it("maps the Projects and Astrophotos Waypoints to their first item", () => {
    expect(flightTargetOf("projects")).toBe("projects-0");
    expect(flightTargetOf("projects-3")).toBe("projects-3");
    expect(flightTargetOf("astrophotos")).toBe("astrophotos-0");
    expect(flightTargetOf("astrophotos-2")).toBe("astrophotos-2");
    expect(flightTargetOf("skills")).toBe("skills");
    expect(flightTargetOf("home")).toBe("home");
    expect(flightTargetOf("contact")).toBe("contact");
  });

  it("reads the Project or Astrophoto that a Hold id names", () => {
    expect(parseItemHoldId(itemHoldId("projects", 3))).toEqual({ waypoint: "projects", index: 3 });
    expect(parseItemHoldId("astrophotos-12")).toEqual({ waypoint: "astrophotos", index: 12 });
    expect(parseItemHoldId("projects")).toBeNull();
    expect(parseItemHoldId("skills")).toBeNull();
    expect(itemIndexIn("astrophotos-2", "astrophotos")).toBe(2);
    expect(itemIndexIn("astrophotos-2", "projects")).toBeNull();
  });

  it("uses tuned durations for adjacent stops and caps direct multi-stop jumps", () => {
    expect(flightDurationSec("home", "about")).toBeCloseTo(2.6, 2);
    expect(flightDurationSec("about", "home")).toBeCloseTo(2.6, 2);
    expect(flightDurationSec("about", "skills")).toBeCloseTo(3.6, 2);
    expect(flightDurationSec("skills", "about")).toBeCloseTo(3.6, 2);
    expect(flightDurationSec("skills", "projects-0")).toBeCloseTo(1.4, 2);
    expect(flightDurationSec("projects-0", "skills")).toBeCloseTo(1.4, 2);
    expect(flightDurationSec("skills", "projects")).toBeCloseTo(1.4, 2);
    // A short Flight between two neighbouring Project stars.
    expect(flightDurationSec("projects-2", "projects-3")).toBeCloseTo(1.2, 2);
    expect(flightDurationSec("projects-3", "projects-2")).toBeCloseTo(1.2, 2);
    // The long Flight out to the deep sky, a short Flight between two objects, and the Flight to the Milky Way.
    expect(flightDurationSec("projects-6", "astrophotos-0")).toBeCloseTo(1.8, 2);
    expect(flightDurationSec("astrophotos-0", "projects-6")).toBeCloseTo(1.8, 2);
    expect(flightDurationSec("astrophotos-0", "astrophotos-1")).toBeCloseTo(1.2, 2);
    expect(flightDurationSec("projects-1", "contact")).toBeCloseTo(2.0, 2);

    // Direct jumps stay capped between 1.6s and 2.6s.
    for (const [from, to] of [
      ["home", "projects"],
      ["projects", "home"],
      ["home", "projects-6"],
      ["projects-1", "projects-5"],
      ["projects-6", "about"],
      ["home", "skills"],
      ["about", "projects"],
      ["home", "contact"],
      ["contact", "home"],
      ["home", "astrophotos-2"],
      ["astrophotos-0", "astrophotos-2"],
      ["skills", "astrophotos"],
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
    maxScrollPx: 30_000,
  });

  it("steps cleanly forward and backward across Hero -> About -> Skill Constellation -> first Project", () => {
    let state = createStepScrollState();

    // Home -> About
    const step1 = handleStepGesture(state, stops, { direction: 1, scrollY: 0, nowMs: 1000 });
    expect(step1.action).toBe("fly");
    if (step1.action !== "fly") return;
    expect(step1.toId).toBe("about");
    expect(step1.targetPx).toBe(2250);
    expect(step1.durationSec).toBeCloseTo(2.6, 2);

    // Arrive at About
    state = completeFlight(step1.state, stops, 3600);
    expect(state.stopIndex).toBe(1);
    expect(state.flight).toBeNull();

    // After settle cooldown: About -> Skill Constellation (Moon flyby to Solar System)
    const step2 = handleStepGesture(state, stops, { direction: 1, scrollY: 2250, nowMs: 4100 });
    expect(step2.action).toBe("fly");
    if (step2.action !== "fly") return;
    expect(step2.toId).toBe("skills");
    expect(step2.targetPx).toBe(5400);
    expect(step2.durationSec).toBeCloseTo(3.6, 2);

    // Arrive at Skills, wait past cooldown -> Projects
    state = completeFlight(step2.state, stops, 7700);
    const step3 = handleStepGesture(state, stops, { direction: 1, scrollY: 5400, nowMs: 8200 });
    expect(step3.action).toBe("fly");
    if (step3.action !== "fly") return;
    expect(step3.toId).toBe("projects-0");
    expect(step3.targetPx).toBe(8550);
    expect(step3.durationSec).toBeCloseTo(1.4, 2);

    // Arrive at the first Project, then step UP back to Skills
    state = completeFlight(step3.state, stops, 9600);
    const back1 = handleStepGesture(state, stops, { direction: -1, scrollY: 8550, nowMs: 9700 });
    expect(back1.action).toBe("fly");
    if (back1.action !== "fly") return;
    expect(back1.toId).toBe("skills");
    expect(back1.targetPx).toBe(5400);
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

    // Arrives at t = 3600ms. Same-direction event at 3800ms (200ms later) -> ignored.
    const arrived = completeFlight(start.state, stops, 3600);
    const duringCooldown = handleStepGesture(arrived, stops, {
      direction: 1,
      scrollY: 2250,
      nowMs: 3800,
    });
    expect(duringCooldown.action).toBe("ignore");
    expect(duringCooldown.state.flight).toBeNull();

    // Still ignored at 349ms after arrival.
    const edgeCooldown = handleStepGesture(arrived, stops, {
      direction: 1,
      scrollY: 2250,
      nowMs: 3949,
    });
    expect(edgeCooldown.action).toBe("ignore");

    // Opposite direction during cooldown IS allowed (deliberate reversal, not inertia).
    const oppositeDuringCooldown = handleStepGesture(arrived, stops, {
      direction: -1,
      scrollY: 2250,
      nowMs: 3750,
    });
    expect(oppositeDuringCooldown.action).toBe("fly");
    if (oppositeDuringCooldown.action === "fly") {
      expect(oppositeDuringCooldown.toId).toBe("home");
    }

    // At 350ms after arrival, same-direction advances cleanly to Skill Constellation.
    const afterCooldown = handleStepGesture(arrived, stops, {
      direction: 1,
      scrollY: 2250,
      nowMs: 3950,
    });
    expect(afterCooldown.action).toBe("fly");
    if (afterCooldown.action === "fly") {
      expect(afterCooldown.toId).toBe("skills");
    }
  });

  it("steps from star to star through the Project Holds, absorbing inertia after each arrival", () => {
    const start = handleStepGesture(createStepScrollState(2), stops, {
      direction: 1,
      scrollY: 5400,
      nowMs: 1000,
    });
    expect(start.action).toBe("fly");
    if (start.action !== "fly") return;

    const arrivedAtFirst = completeFlight(start.state, stops, 2400);
    // 100ms after landing at the first Project, leftover trackpad momentum is absorbed.
    const inertia = handleStepGesture(arrivedAtFirst, stops, {
      direction: 1,
      scrollY: 8550,
      nowMs: 2500,
    });
    expect(inertia.action).toBe("ignore");

    // Once cooldown clears, scrolling down flies the short Flight to the next star.
    const next = handleStepGesture(arrivedAtFirst, stops, {
      direction: 1,
      scrollY: 8550,
      nowMs: 2800,
    });
    expect(next.action).toBe("fly");
    if (next.action !== "fly") return;
    expect(next.toId).toBe("projects-1");
    expect(next.targetPx).toBe(9900);
    expect(next.durationSec).toBeCloseTo(1.2, 2);

    // At the last Project, scrolling down flies on to the first deep-sky object.
    const atLastProject = createStepScrollState(stops.length - 4);
    const outward = handleStepGesture(atLastProject, stops, { direction: 1, scrollY: 16650, nowMs: 5000 });
    expect(outward.action).toBe("fly");
    if (outward.action !== "fly") return;
    expect(outward.toId).toBe("astrophotos-0");
    expect(outward.targetPx).toBe(19800);

    // At the last Astrophoto, scrolling down passes through to free scroll.
    const atLast = createStepScrollState(stops.length - 1);
    expect(
      handleStepGesture(atLast, stops, { direction: 1, scrollY: 22500, nowMs: 5000 }).action,
    ).toBe("pass-through");
  });

  it("reverses smoothly back to the origin stop when scrolling in the opposite direction mid-flight", () => {
    // Launch Home -> About (2.6s) at t = 1000ms.
    const outbound = handleStepGesture(createStepScrollState(0), stops, {
      direction: 1,
      scrollY: 0,
      nowMs: 1000,
    });
    expect(outbound.action).toBe("fly");
    if (outbound.action !== "fly") return;

    // Halfway through (scrollY = 1125, 50% of 2250), scroll UP -> reverse back to Home.
    const reversed = handleStepGesture(outbound.state, stops, {
      direction: -1,
      scrollY: 1125,
      nowMs: 2300,
    });
    expect(reversed.action).toBe("fly");
    if (reversed.action !== "fly") return;
    expect(reversed.toId).toBe("home");
    expect(reversed.targetPx).toBe(0);
    // Proportional to elapsed progress (~1.3s, strictly shorter than full 2.6s).
    expect(reversed.durationSec).toBeGreaterThan(0.9);
    expect(reversed.durationSec).toBeLessThan(1.8);
    expect(reversed.state.flight?.fromId).toBe("about");
    expect(reversed.state.flight?.toId).toBe("home");

    // Reversing a second time mid-return flies back toward About.
    const reversedAgain = handleStepGesture(reversed.state, stops, {
      direction: 1,
      scrollY: 750,
      nowMs: 2400,
    });
    expect(reversedAgain.action).toBe("fly");
    if (reversedAgain.action !== "fly") return;
    expect(reversedAgain.toId).toBe("about");
    expect(reversedAgain.targetPx).toBe(2250);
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
      targetId: "projects-0",
      scrollY: 1100,
      nowMs: 1800,
    });
    expect(directJump).not.toBeNull();
    expect(directJump!.targetPx).toBe(8550);
    expect(directJump!.durationSec).toBeGreaterThanOrEqual(1.6);
    expect(directJump!.durationSec).toBeLessThanOrEqual(2.6);
    expect(directJump!.state.flight?.direct).toBe(true);
    expect(directJump!.state.flight?.toId).toBe("projects-0");

    // During settle cooldown after arriving at Projects, clicking Skill Constellation works immediately.
    const arrived = completeFlight(directJump!.state, stops, 4200);
    const jumpToSkills = requestDirectFlight(arrived, stops, {
      targetId: "skills",
      scrollY: 8550,
      nowMs: 4250,
    });
    expect(jumpToSkills).not.toBeNull();
    expect(jumpToSkills!.targetPx).toBe(5400);
    expect(jumpToSkills!.durationSec).toBeCloseTo(1.4, 2);
  });

  it("releases into free scroll below the last Astrophoto and intercepts upward scroll at its Hold", () => {
    let state = createStepScrollState(3);
    // Scrolled past the last Astrophoto Hold (well past its stop + 6): both up and down pass through.
    state = syncStopFromScroll(state, stops, 23300, 1000);
    expect(
      handleStepGesture(state, stops, { direction: 1, scrollY: 23300, nowMs: 1100 }).action,
    ).toBe("pass-through");
    expect(
      handleStepGesture(state, stops, { direction: -1, scrollY: 23300, nowMs: 1200 }).action,
    ).toBe("pass-through");

    // Back at the last Astrophoto Hold (stop + 6): scrolling UP flies to the Astrophoto before it.
    const backUp = handleStepGesture(state, stops, { direction: -1, scrollY: 22506, nowMs: 1300 });
    expect(backUp.action).toBe("fly");
    if (backUp.action !== "fly") return;
    expect(backUp.toId).toBe("astrophotos-1");
    expect(backUp.targetPx).toBe(21150);

    // At stop + 7 (just outside tolerance): still free scroll.
    const outsideEdge = handleStepGesture(state, stops, {
      direction: -1,
      scrollY: 22507,
      nowMs: 1300,
    });
    expect(outsideEdge.action).toBe("pass-through");
  });

  it("syncs active stop smoothly from native scrollbar drags without disturbing an active flight", () => {
    // Dragged scrollbar to near About Hold while idle -> syncs stopIndex to 1 ("about").
    const idle = createStepScrollState(0);
    const syncedAbout = syncStopFromScroll(idle, stops, 2220, 1000);
    expect(syncedAbout.stopIndex).toBe(1);

    // Dragged scrollbar to near Skill Constellation -> syncs stopIndex to 2 ("skills").
    const syncedSkills = syncStopFromScroll(syncedAbout, stops, 5380, 1200);
    expect(syncedSkills.stopIndex).toBe(2);

    // During an active flight, scroll updates do NOT overwrite stopIndex or cancel the flight.
    const flying = handleStepGesture(createStepScrollState(0), stops, {
      direction: 1,
      scrollY: 0,
      nowMs: 2000,
    });
    if (flying.action !== "fly") return;
    const midSync = syncStopFromScroll(flying.state, stops, 1500, 3000);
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

  it("resolves activeStop across Home, About (Earth orbit), Skill Constellation (Solar System), and lower Waypoints", () => {
    expect(resolveActiveStop(timeline, 0, "home")).toBe("home");
    expect(resolveActiveStop(timeline, 1.5, "home")).toBe("home");
    expect(resolveActiveStop(timeline, 2.0, "about")).toBe("about");
    expect(resolveActiveStop(timeline, 2.5, "about")).toBe("about");
    expect(resolveActiveStop(timeline, 3.5, "about")).toBe("about");
    expect(resolveActiveStop(timeline, 4.5, "about")).toBe("about");
    // Past midpoint of flight-about-to-skills (4.75..6.0) and during hold-skills (6.0..7.0).
    expect(resolveActiveStop(timeline, 5.0, "about")).toBe("skills");
    expect(resolveActiveStop(timeline, 6.0, "about")).toBe("skills");
    expect(resolveActiveStop(timeline, 7.0, "about")).toBe("skills");
    // The Project in view: the second half of the Flight from the Sun, each Hold, and the nearer star on short Flights.
    expect(resolveActiveStop(timeline, 8.5, "projects")).toBe("projects-0");
    expect(resolveActiveStop(timeline, 9.5, "projects")).toBe("projects-0");
    expect(resolveActiveStop(timeline, 10.6, "projects")).toBe("projects-0");
    expect(resolveActiveStop(timeline, 10.9, "projects")).toBe("projects-1");
    expect(resolveActiveStop(timeline, 18.5, "projects")).toBe("projects-6");
    // The Astrophoto in view: the second half of the Flight out to the deep sky, each Hold, and the nearer object.
    expect(resolveActiveStop(timeline, 20.0, "projects")).toBe("projects-6");
    expect(resolveActiveStop(timeline, 21.0, "astrophotos")).toBe("astrophotos-0");
    expect(resolveActiveStop(timeline, 22.0, "astrophotos")).toBe("astrophotos-0");
    expect(resolveActiveStop(timeline, 23.3, "astrophotos")).toBe("astrophotos-1");
    expect(resolveActiveStop(timeline, 25.5, "astrophotos")).toBe("astrophotos-2");
    // Once Contact takes over:
    expect(resolveActiveStop(timeline, 28.5, "contact")).toBe("contact");
  });
});

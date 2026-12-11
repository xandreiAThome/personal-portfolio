import { describe, expect, it } from "vitest";
import { buildTimeline } from "./timeline";
import {
  buildControlledStops,
  canScrollInDirection,
  completeFlight,
  createStepScrollState,
  flightDurationSec,
  flightEasing,
  flightTargetOf,
  handleStepGesture,
  itemHoldId,
  itemIndexIn,
  parseItemHoldId,
  requestDirectFlight,
  resolveActiveStop,
  shouldBypassStepScroll,
  syncStopFromScroll,
  timelineFlightEasing,
} from "./step-scroll";

describe("step-scroll stops and flight durations", () => {
  const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

  it("orders only section-level vertical stops: Hero, About, Skill Constellation, Projects Intro, Astrophotos Intro, Contact", () => {
    const stops = buildControlledStops({
      timeline,
      viewportHeight: 900,
      maxScrollPx: 30_000,
    });

    expect(stops).toEqual([
      { id: "home", targetPx: 0 },
      { id: "about", targetPx: 2250 }, // 2.5 * 900
      { id: "skills", targetPx: 5400 }, // 6.0 * 900
      { id: "projects", targetPx: 8550 }, // 9.5 * 900
      { id: "astrophotos", targetPx: 11700 }, // 13.0 * 900
      { id: "contact", targetPx: 14850 }, // 16.5 * 900
    ]);
  });

  it("flies straight from the Projects Intro to Contact when there are no Astrophotos", () => {
    const stops = buildControlledStops({
      timeline: buildTimeline({ projectCount: 2, astrophotoCount: 0 }),
      viewportHeight: 900,
      maxScrollPx: 30_000,
    });

    expect(stops.map((stop) => stop.id)).toEqual([
      "home",
      "about",
      "skills",
      "projects",
      "contact",
    ]);
    expect(stops.at(-1)!.targetPx).toBe(11700); // 13.0 * 900 (hold-contact.start)
  });

  it("maps entry ids back to their owning section Intro stop for vertical Flights", () => {
    expect(flightTargetOf("projects")).toBe("projects");
    expect(flightTargetOf("projects-3")).toBe("projects");
    expect(flightTargetOf("astrophotos")).toBe("astrophotos");
    expect(flightTargetOf("astrophotos-2")).toBe("astrophotos");
    expect(flightTargetOf("skills")).toBe("skills");
    expect(flightTargetOf("home")).toBe("home");
    expect(flightTargetOf("contact")).toBe("contact");
  });

  it("reads the Project or Astrophoto that an entry id names", () => {
    expect(parseItemHoldId(itemHoldId("projects", 3))).toEqual({ waypoint: "projects", index: 3 });
    expect(parseItemHoldId("astrophotos-12")).toEqual({ waypoint: "astrophotos", index: 12 });
    expect(parseItemHoldId("projects")).toBeNull();
    expect(parseItemHoldId("skills")).toBeNull();
    expect(itemIndexIn("astrophotos-2", "astrophotos")).toBe(2);
    expect(itemIndexIn("astrophotos-2", "projects")).toBeNull();
  });

  it("uses tuned durations for adjacent vertical stops and caps direct multi-stop jumps", () => {
    expect(flightDurationSec("home", "about")).toBeCloseTo(1.6, 2);
    expect(flightDurationSec("about", "home")).toBeCloseTo(1.6, 2);
    expect(flightDurationSec("about", "skills")).toBeCloseTo(2.0, 2);
    expect(flightDurationSec("skills", "about")).toBeCloseTo(2.0, 2);
    expect(flightDurationSec("skills", "projects")).toBeCloseTo(1.8, 2);
    expect(flightDurationSec("projects", "skills")).toBeCloseTo(1.8, 2);
    expect(flightDurationSec("projects", "astrophotos")).toBeCloseTo(1.8, 2);
    expect(flightDurationSec("astrophotos", "projects")).toBeCloseTo(1.8, 2);
    expect(flightDurationSec("projects", "contact")).toBeCloseTo(2.0, 2);
    expect(flightDurationSec("astrophotos", "contact")).toBeCloseTo(2.0, 2);
    expect(flightDurationSec("contact", "astrophotos")).toBeCloseTo(2.0, 2);

    // Direct jumps stay capped between 1.6s and 2.6s.
    for (const [from, to] of [
      ["home", "projects"],
      ["projects", "home"],
      ["home", "skills"],
      ["about", "projects"],
      ["home", "contact"],
      ["contact", "home"],
      ["home", "astrophotos"],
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

  it("steps cleanly across Hero -> About -> Skill Constellation -> Projects Intro -> Astrophotos Intro -> Contact", () => {
    let state = createStepScrollState();

    // Home -> About
    const step1 = handleStepGesture(state, stops, { direction: 1, scrollY: 0, nowMs: 1000 });
    expect(step1.action).toBe("fly");
    if (step1.action !== "fly") return;
    expect(step1.toId).toBe("about");
    expect(step1.targetPx).toBe(2250);
    state = completeFlight(step1.state, stops, 3600);

    // About -> Skills
    const step2 = handleStepGesture(state, stops, { direction: 1, scrollY: 2250, nowMs: 4100 });
    expect(step2.action).toBe("fly");
    if (step2.action !== "fly") return;
    expect(step2.toId).toBe("skills");
    expect(step2.targetPx).toBe(5400);
    state = completeFlight(step2.state, stops, 7700);

    // Skills -> Projects Intro
    const step3 = handleStepGesture(state, stops, { direction: 1, scrollY: 5400, nowMs: 8200 });
    expect(step3.action).toBe("fly");
    if (step3.action !== "fly") return;
    expect(step3.toId).toBe("projects");
    expect(step3.targetPx).toBe(8550);
    expect(step3.durationSec).toBeCloseTo(1.8, 2);
    state = completeFlight(step3.state, stops, 10000);

    // Projects Intro -> Astrophotos Intro (no per-project vertical stops!)
    const step4 = handleStepGesture(state, stops, { direction: 1, scrollY: 8550, nowMs: 10500 });
    expect(step4.action).toBe("fly");
    if (step4.action !== "fly") return;
    expect(step4.toId).toBe("astrophotos");
    expect(step4.targetPx).toBe(11700);
    state = completeFlight(step4.state, stops, 12300);

    // Astrophotos Intro -> Contact at the Milky Way
    const step5 = handleStepGesture(state, stops, { direction: 1, scrollY: 11700, nowMs: 13000 });
    expect(step5.action).toBe("fly");
    if (step5.action !== "fly") return;
    expect(step5.toId).toBe("contact");
    expect(step5.targetPx).toBe(14850);
    expect(step5.durationSec).toBeCloseTo(2.0, 2);
    state = completeFlight(step5.state, stops, 15000);

    // Contact is the last stop: the rest of its Hold scrolls natively.
    const step6 = handleStepGesture(state, stops, { direction: 1, scrollY: 14850, nowMs: 15500 });
    expect(step6.action).toBe("pass-through");
  });

  it("provides a smooth monotonic ease-in-out curve with quick takeoff and cushioned landing", () => {
    expect(flightEasing(0)).toBe(0);
    expect(flightEasing(1)).toBe(1);
    // Quick takeoff reaches cruise promptly, while landing eases down smoothly.
    expect(flightEasing(0.1)).toBeGreaterThan(0.05);
    expect(flightEasing(0.1)).toBeLessThan(0.1);
    expect(flightEasing(0.5)).toBeGreaterThan(0.5);
    expect(flightEasing(0.5)).toBeLessThan(0.6);
    expect(flightEasing(0.9)).toBeGreaterThan(0.95);
    let prev = 0;
    for (let i = 1; i <= 20; i++) {
      const val = flightEasing(i / 20);
      expect(val).toBeGreaterThan(prev);
      prev = val;
    }
  });

  it("compresses Hold spans in timelineFlightEasing to eliminate forward wind-up delay and upward tails", () => {
    // Home (0.0) -> About (2.5): hold-home [0..1] is 40% of scroll distance,
    // so exiting hold-home (scrollScreens >= 1.0, p >= 0.4) should happen quickly.
    const homeToAbout = timelineFlightEasing(timeline, 0, 2.5);
    expect(homeToAbout(0)).toBe(0);
    expect(homeToAbout(1)).toBe(1);
    expect(homeToAbout(0.1)).toBeGreaterThan(0.4); // already lifted off into flight-home-to-about by 10% of duration

    // About (2.5) -> Skills (6.0): exits hold-about [2.5..3.5] (p >= 1/3.5) by 10% of duration.
    const aboutToSkills = timelineFlightEasing(timeline, 2.5, 6.0);
    expect(aboutToSkills(0.1)).toBeGreaterThan(1 / 3.5);

    // Reverse: About (2.5) -> Home (0.0) enters flight immediately and keeps destination Hold compact.
    const aboutToHome = timelineFlightEasing(timeline, 2.5, 0);
    expect(aboutToHome(0)).toBe(0);
    expect(aboutToHome(1)).toBe(1);
    // Still inside flight-home-to-about (p < 0.6) through 80% of duration instead of lingering in hold-home.
    expect(aboutToHome(0.8)).toBeLessThan(0.6);

    // Multi-stop direct jump (Home -> Projects) and free-scroll target stay strictly monotonic.
    for (const easing of [
      homeToAbout,
      aboutToSkills,
      aboutToHome,
      timelineFlightEasing(timeline, 0, 9.5),
      timelineFlightEasing(timeline, 0, 20),
      timelineFlightEasing(timeline, 20, 0),
      timelineFlightEasing(timeline, 13, 14),
      timelineFlightEasing(timeline, 2.5, 2.5),
    ]) {
      expect(easing(0)).toBe(0);
      expect(easing(1)).toBe(1);
      let prev = 0;
      for (let i = 1; i <= 40; i++) {
        const val = easing(i / 40);
        expect(val).toBeGreaterThan(prev);
        prev = val;
      }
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

    const duringFlight = handleStepGesture(start.state, stops, {
      direction: 1,
      scrollY: 1200,
      nowMs: 1800,
    });
    expect(duringFlight.action).toBe("ignore");

    const arrived = completeFlight(start.state, stops, 2600);
    expect(
      handleStepGesture(arrived, stops, { direction: 1, scrollY: 2250, nowMs: 2949 }).action,
    ).toBe("ignore");

    // Opposite direction during cooldown IS allowed.
    const opposite = handleStepGesture(arrived, stops, { direction: -1, scrollY: 2250, nowMs: 2750 });
    expect(opposite.action).toBe("fly");
    if (opposite.action === "fly") expect(opposite.toId).toBe("home");

    // Past 350ms cooldown, same-direction advances cleanly.
    const afterCooldown = handleStepGesture(arrived, stops, { direction: 1, scrollY: 2250, nowMs: 2950 });
    expect(afterCooldown.action).toBe("fly");
    if (afterCooldown.action === "fly") expect(afterCooldown.toId).toBe("skills");
  });

  it("reverses smoothly back to the origin stop when scrolling in the opposite direction mid-flight", () => {
    const outbound = handleStepGesture(createStepScrollState(0), stops, {
      direction: 1,
      scrollY: 0,
      nowMs: 1000,
    });
    expect(outbound.action).toBe("fly");
    if (outbound.action !== "fly") return;

    const reversed = handleStepGesture(outbound.state, stops, {
      direction: -1,
      scrollY: 1125,
      nowMs: 1800,
    });
    expect(reversed.action).toBe("fly");
    if (reversed.action !== "fly") return;
    expect(reversed.toId).toBe("home");
    expect(reversed.targetPx).toBe(0);
    expect(reversed.durationSec).toBeGreaterThan(0.6);
    expect(reversed.durationSec).toBeLessThan(1.2);
  });

  it("interrupts active flights and cooldowns immediately on direct navigation jumps", () => {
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
    expect(directJump!.targetPx).toBe(8550);
    expect(directJump!.durationSec).toBeGreaterThanOrEqual(1.6);
    expect(directJump!.durationSec).toBeLessThanOrEqual(2.6);
    expect(directJump!.state.flight?.toId).toBe("projects");

    const arrived = completeFlight(directJump!.state, stops, 4200);
    const jumpToSkills = requestDirectFlight(arrived, stops, {
      targetId: "skills",
      scrollY: 8550,
      nowMs: 4250,
    });
    expect(jumpToSkills).not.toBeNull();
    expect(jumpToSkills!.targetPx).toBe(5400);
    expect(jumpToSkills!.durationSec).toBeCloseTo(1.8, 2);
  });

  it("scrolls natively through the rest of the Contact Hold and flies back up from its start", () => {
    let state = createStepScrollState(5);
    state = syncStopFromScroll(state, stops, 15300, 1000);
    expect(
      handleStepGesture(state, stops, { direction: 1, scrollY: 15300, nowMs: 1100 }).action,
    ).toBe("pass-through");
    expect(
      handleStepGesture(state, stops, { direction: -1, scrollY: 15300, nowMs: 1200 }).action,
    ).toBe("pass-through");

    const backUp = handleStepGesture(state, stops, { direction: -1, scrollY: 14856, nowMs: 1300 });
    expect(backUp.action).toBe("fly");
    if (backUp.action !== "fly") return;
    expect(backUp.toId).toBe("astrophotos");
    expect(backUp.targetPx).toBe(11700);
    expect(backUp.durationSec).toBeCloseTo(2.0, 2);

    expect(
      handleStepGesture(state, stops, { direction: -1, scrollY: 14857, nowMs: 1300 }).action,
    ).toBe("pass-through");
  });

  it("syncs active stop smoothly from native scrollbar drags without disturbing an active flight", () => {
    const idle = createStepScrollState(0);
    expect(syncStopFromScroll(idle, stops, 2220, 1000).stopIndex).toBe(1);
    expect(syncStopFromScroll(idle, stops, 5380, 1200).stopIndex).toBe(2);
    expect(syncStopFromScroll(idle, stops, 8550, 1300).stopIndex).toBe(3);

    const flying = handleStepGesture(createStepScrollState(0), stops, {
      direction: 1,
      scrollY: 0,
      nowMs: 2000,
    });
    if (flying.action !== "fly") return;
    expect(syncStopFromScroll(flying.state, stops, 1500, 3000).flight?.toId).toBe("about");
  });
});

describe("step-scroll pass-through guards and active stop resolution", () => {
  const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

  it("bypasses step-scroll in static mode, when a dialog is open, or in interactive controls", () => {
    expect(shouldBypassStepScroll({ sceneMode: "live", hasOpenDialog: false, kind: "wheel" })).toBe(false);
    expect(shouldBypassStepScroll({ sceneMode: "static", hasOpenDialog: false, kind: "wheel" })).toBe(true);
    expect(shouldBypassStepScroll({ sceneMode: "pending", hasOpenDialog: false, kind: "wheel" })).toBe(true);
    expect(shouldBypassStepScroll({ sceneMode: "live", hasOpenDialog: true, kind: "wheel" })).toBe(true);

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
        key: " ",
        targetTagName: "BUTTON",
      }),
    ).toBe(true);
    expect(
      shouldBypassStepScroll({
        sceneMode: "live",
        hasOpenDialog: false,
        kind: "keyboard",
        key: "ArrowDown",
        targetTagName: "BUTTON",
      }),
    ).toBe(false);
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
    expect(canScrollInDirection({ scrollTop: 0, scrollHeight: 500, clientHeight: 300 }, 1)).toBe(true);
    expect(canScrollInDirection({ scrollTop: 0, scrollHeight: 500, clientHeight: 300 }, -1)).toBe(false);
    expect(canScrollInDirection({ scrollTop: 100, scrollHeight: 500, clientHeight: 300 }, 1)).toBe(true);
    expect(canScrollInDirection({ scrollTop: 100, scrollHeight: 500, clientHeight: 300 }, -1)).toBe(true);
    expect(canScrollInDirection({ scrollTop: 200, scrollHeight: 500, clientHeight: 300 }, 1)).toBe(false);
    expect(canScrollInDirection({ scrollTop: 200, scrollHeight: 500, clientHeight: 300 }, -1)).toBe(true);
    expect(canScrollInDirection({ scrollTop: 0, scrollHeight: 300, clientHeight: 300 }, 1)).toBe(false);
  });

  it("resolves vertical activeStop across Home, About, Skill Constellation, Projects Intro, Astrophotos Intro, and Contact", () => {
    expect(resolveActiveStop(timeline, 0, "home")).toBe("home");
    expect(resolveActiveStop(timeline, 3.0, "about")).toBe("about");
    expect(resolveActiveStop(timeline, 5.0, "about")).toBe("skills");
    expect(resolveActiveStop(timeline, 6.5, "about")).toBe("skills");
    expect(resolveActiveStop(timeline, 9.5, "projects")).toBe("projects");
    expect(resolveActiveStop(timeline, 13.0, "astrophotos")).toBe("astrophotos");
    expect(resolveActiveStop(timeline, 16.5, "contact")).toBe("contact");
  });
});

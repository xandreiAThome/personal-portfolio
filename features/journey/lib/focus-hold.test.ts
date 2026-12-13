import { describe, expect, it } from "vitest";
import { buildTimeline } from "./timeline";
import { buildControlledStops } from "./step-scroll";
import { focusFlight, tabRedirect } from "./focus-hold";

const stops = buildControlledStops({
  timeline: buildTimeline({ projectCount: 3, astrophotoCount: 3 }),
  viewportHeight: 900,
  maxScrollPx: 30_000,
});

describe("keyboard focus on a Plate", () => {
  it("gives the scroll position of the Plate's Hold", () => {
    expect(focusFlight({ plateStop: "contact", cameraStop: "home", stops })).toEqual({
      stopId: "contact",
      targetPx: 14850, // hold-contact starts at 16.5 screens
    });
    expect(focusFlight({ plateStop: "home", cameraStop: "contact", stops })).toEqual({
      stopId: "home",
      targetPx: 0,
    });
    expect(focusFlight({ plateStop: "astrophotos", cameraStop: "projects", stops })).toEqual({
      stopId: "astrophotos",
      targetPx: 11700, // the Astrophotos Intro Hold starts at 13 screens
    });
  });

  it("gives an entry Plate the scroll position of its Section's Intro Hold, from where the camera enters the entry", () => {
    expect(focusFlight({ plateStop: "projects-2", cameraStop: "about", stops })).toEqual({
      stopId: "projects-2",
      targetPx: 8550, // the Projects Intro Hold starts at 9.5 screens
    });
    expect(focusFlight({ plateStop: "projects-2", cameraStop: "projects-1", stops })).toEqual({
      stopId: "projects-2",
      targetPx: 8550,
    });
  });

  it("does not fly when the camera already holds at, or flies to, the Plate's Hold", () => {
    expect(focusFlight({ plateStop: "contact", cameraStop: "contact", stops })).toBeNull();
    expect(focusFlight({ plateStop: "projects-2", cameraStop: "projects-2", stops })).toBeNull();
  });

  it("does not fly to a Section that is not on the page", () => {
    const noPhotos = buildControlledStops({
      timeline: buildTimeline({ projectCount: 3, astrophotoCount: 0 }),
      viewportHeight: 900,
      maxScrollPx: 30_000,
    });
    expect(focusFlight({ plateStop: "astrophotos-0", cameraStop: "home", stops: noPhotos })).toBeNull();
  });
});

describe("Tab into the Journey", () => {
  // The stops of the Plate controls, in reading (DOM) order.
  const controls = [
    "home", "home", // Explore Projects, View Resume
    "projects", "projects", // the Intro index rows
    "projects-0", "projects-1",
    "astrophotos",
    "astrophotos-0",
    "contact", "contact", "contact", // form fields and links
  ] as const;

  it("at the Contact Hold, goes from the navigation to the contact form, not to the Hero buttons", () => {
    expect(
      tabRedirect({ controls, targetStop: "home", fromStop: null, cameraStop: "contact", backward: false }),
    ).toBe(8);
  });

  it("goes backward from past the page to the last control of the Hold the visitor is at", () => {
    expect(
      tabRedirect({ controls, targetStop: "contact", fromStop: null, cameraStop: "home", backward: true }),
    ).toBe(1);
  });

  it("leaves focus that reaches the Hold the visitor is at", () => {
    expect(
      tabRedirect({ controls, targetStop: "contact", fromStop: null, cameraStop: "contact", backward: false }),
    ).toBeNull();
  });

  it("follows reading order out of the Hold the visitor is at, so the camera flies on with the focus", () => {
    expect(
      tabRedirect({ controls, targetStop: "projects-0", fromStop: "projects", cameraStop: "projects", backward: false }),
    ).toBeNull();
    expect(
      tabRedirect({ controls, targetStop: "projects", fromStop: "projects-0", cameraStop: "projects-0", backward: true }),
    ).toBeNull();
  });

  it("follows reading order from a control outside the Plates onto the next Hold, such as the Hero scroll cue", () => {
    expect(
      tabRedirect({ controls, targetStop: "projects", fromStop: null, cameraStop: "home", backward: false }),
    ).toBeNull();
    expect(
      tabRedirect({ controls, targetStop: "home", fromStop: null, cameraStop: "projects", backward: true }),
    ).toBeNull();
  });

  it("goes from focus left behind at a later Hold back to the Hold the visitor scrolled to", () => {
    expect(
      tabRedirect({ controls, targetStop: "projects", fromStop: "projects", cameraStop: "home", backward: false }),
    ).toBe(0);
  });

  it("goes from focus left behind at an earlier Hold to the Hold the visitor scrolled to", () => {
    expect(
      tabRedirect({ controls, targetStop: "projects", fromStop: "home", cameraStop: "astrophotos-0", backward: false }),
    ).toBe(7);
  });

  it("at a Hold with no controls, goes to the next control in reading order, or the one before it going backward", () => {
    expect(
      tabRedirect({ controls, targetStop: "home", fromStop: null, cameraStop: "about", backward: false }),
    ).toBe(2);
    expect(
      tabRedirect({ controls, targetStop: "contact", fromStop: null, cameraStop: "skills", backward: true }),
    ).toBe(1);
  });
});

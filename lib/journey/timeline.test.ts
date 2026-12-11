import { describe, expect, it } from "vitest";
import {
  anchoredStretchEnd,
  buildTimeline,
  flightAt,
  isAboutHold,
  isAboutToSkillsFlight,
  isEarthToSunFlight,
  isHoldAt,
  isHomeToAboutFlight,
  isSkillsHold,
  sampleTimeline,
} from "./timeline";
import { loadAstrophotos } from "@/lib/content";

describe("buildTimeline", () => {
  it("computes contiguous section-level Holds and Flights regardless of Project/Astrophoto count", () => {
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

    expect(timeline.spans.map((s) => s.id)).toEqual([
      "hold-home",
      "flight-home-to-about",
      "hold-about",
      "flight-about-to-skills",
      "hold-skills",
      "flight-about-to-projects",
      "hold-projects",
      "flight-projects-to-astrophotos",
      "hold-astrophotos",
      "flight-astrophotos-to-contact",
      "hold-contact",
    ]);

    expect(timeline.holdOf("about")?.id).toBe("hold-about");
    expect(timeline.holdById("hold-skills")?.start).toBe(6);
    expect(timeline.holdOf("projects")).toMatchObject({ start: 9.5, end: 10.5 });
    expect(timeline.holdOf("astrophotos")).toMatchObject({ start: 13.0, end: 14.0 });
    expect(timeline.flightBetween("home", "about")?.id).toBe("flight-home-to-about");
    expect(timeline.flightById("flight-about-to-skills")?.length).toBe(2.5);

    // Every span connects seamlessly to the next.
    for (let i = 1; i < timeline.spans.length; i++) {
      expect(timeline.spans[i].start).toBeCloseTo(timeline.spans[i - 1].end, 10);
    }

    // 6 Holds (6) + 1 orbit Flight (1.5) + 4 long Flights (10) = 17.5 screens.
    expect(timeline.totalScreens).toBeCloseTo(17.5, 10);
    expect(timeline.spans.at(-1)).toMatchObject({
      kind: "hold",
      waypoint: "contact",
      end: 17.5,
    });
  });

  it("keeps the exact same scroll length whether there are 2 or 20 Projects", () => {
    const small = buildTimeline({ projectCount: 2, astrophotoCount: 1 });
    const large = buildTimeline({ projectCount: 20, astrophotoCount: 12 });
    expect(small.totalScreens).toBe(large.totalScreens);
    expect(small.spans).toEqual(large.spans);
  });

  it("omits the Astrophotos Hold and flies straight from Projects to Contact when there are no Astrophotos", () => {
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 0 });
    const holdIds = timeline.spans.filter((s) => s.kind === "hold").map((s) => s.id);

    expect(holdIds).toEqual([
      "hold-home",
      "hold-about",
      "hold-skills",
      "hold-projects",
      "hold-contact",
    ]);
    // 5 Holds (5) + 1 orbit Flight (1.5) + 3 long Flights (7.5) = 14.0 screens.
    expect(timeline.totalScreens).toBeCloseTo(14.0, 10);
  });
});

describe("flightAt", () => {
  it("tells each vertical Flight apart, and returns null during Holds", () => {
    const withPhotos = buildTimeline({ projectCount: 2, astrophotoCount: 2 });
    const kinds = withPhotos.spans.flatMap((span) =>
      span.kind === "flight" ? [flightAt({ span, t: 0.5, scrollScreens: span.start })?.kind] : [],
    );
    expect(kinds).toEqual([
      "home-to-about",
      "about-to-skills",
      "about-to-projects",
      "projects-to-astrophotos",
      "astrophotos-to-contact",
    ]);
    const noPhotos = buildTimeline({ projectCount: 1, astrophotoCount: 0 });
    expect(flightAt(sampleTimeline(noPhotos, 11.0))?.kind).toBe("projects-to-contact");
    expect(flightAt(sampleTimeline(noPhotos, 10.0))).toBeNull();
  });
});

describe("sampleTimeline", () => {
  it("identifies every Hold and Flight across Home -> Earth orbit -> Moon flyby -> Solar System -> Projects -> Astrophotos", () => {
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

    const atHome = sampleTimeline(timeline, 0.5);
    expect(isHoldAt(atHome, "home")).toBe(true);
    expect(isHomeToAboutFlight(atHome)).toBe(false);
    expect(isEarthToSunFlight(atHome)).toBe(false);

    const atOrbitFlight = sampleTimeline(timeline, 1.75);
    expect(atOrbitFlight).toMatchObject({
      span: { kind: "flight", id: "flight-home-to-about" },
      t: 0.5,
    });
    expect(isHomeToAboutFlight(atOrbitFlight)).toBe(true);
    expect(isEarthToSunFlight(atOrbitFlight)).toBe(true);

    const atAbout = sampleTimeline(timeline, 3.0);
    expect(isAboutHold(atAbout)).toBe(true);
    expect(isHoldAt(atAbout, "about")).toBe(true);
    expect(isSkillsHold(atAbout)).toBe(false);

    const atMoonFlight = sampleTimeline(timeline, 4.75);
    expect(isAboutToSkillsFlight(atMoonFlight)).toBe(true);
    expect(isEarthToSunFlight(atMoonFlight)).toBe(true);

    const atSkills = sampleTimeline(timeline, 6.5);
    expect(isSkillsHold(atSkills)).toBe(true);
    expect(isHoldAt(atSkills, "about")).toBe(false);

    const atProjects = sampleTimeline(timeline, 10.0);
    expect(isHoldAt(atProjects, "projects")).toBe(true);

    const atAstrophotos = sampleTimeline(timeline, 13.5);
    expect(isHoldAt(atAstrophotos, "astrophotos")).toBe(true);
  });
});

describe("Astrophotos visibility on timeline", () => {
  it("includes the Astrophotos Intro Hold when astrophotos are present", async () => {
    const astrophotos = await loadAstrophotos(undefined, { includeDrafts: true });
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: astrophotos.length });
    expect(astrophotos.map((a) => a.object)).toEqual(["M42", "M31", "M45"]);
    expect(timeline.holdOf("astrophotos")).toMatchObject({ id: "hold-astrophotos", start: 13.0, end: 14.0 });
    expect(timeline.flightBetween("projects", "astrophotos")).toMatchObject({ start: 10.5, end: 13.0 });
  });

  it("has no Astrophotos Hold and no Astrophotos Flight in production when every Astrophoto is a draft", async () => {
    const published = await loadAstrophotos(undefined, { includeDrafts: false });
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: published.length });

    expect(timeline.holdOf("astrophotos")).toBeUndefined();
    expect(
      timeline.spans.some(
        (s) => s.kind === "flight" && (s.from === "astrophotos" || s.to === "astrophotos"),
      ),
    ).toBe(false);
    expect(timeline.flightBetween("projects", "contact")).toMatchObject({ start: 10.5, end: 13.0 });
  });

  it("ends the timeline, and the anchored stretch, with the Contact Hold", () => {
    for (const astrophotoCount of [3, 0]) {
      const timeline = buildTimeline({ projectCount: 7, astrophotoCount });
      const contactHold = timeline.holdOf("contact")!;
      expect(timeline.spans.at(-1)).toBe(contactHold);
      expect(anchoredStretchEnd(timeline)).toBe(contactHold.end);
      expect(isHoldAt(sampleTimeline(timeline, anchoredStretchEnd(timeline)), "contact")).toBe(true);
    }
    expect(anchoredStretchEnd(buildTimeline({ projectCount: 7, astrophotoCount: 3 }))).toBe(17.5);
    expect(anchoredStretchEnd(buildTimeline({ projectCount: 2, astrophotoCount: 0 }))).toBe(14.0);
  });
});

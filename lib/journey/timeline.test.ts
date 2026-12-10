import { describe, expect, it } from "vitest";
import {
  anchoredStretchEnd,
  buildTimeline,
  isAboutHold,
  isAboutToSkillsFlight,
  isEarthToSunFlight,
  isHoldAt,
  isHomeToAboutFlight,
  isSkillsHold,
  flightAt,
  itemIndexAt,
  sampleTimeline,
} from "./timeline";
import { loadAstrophotos } from "@/lib/content";

describe("buildTimeline", () => {
  it("computes contiguous scroll ranges for every Hold and Flight including Earth-orbit About and Solar System Skills", () => {
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

    // 1. Home Hold: [0, 1]
    expect(timeline.spans[0]).toMatchObject({
      kind: "hold",
      id: "hold-home",
      waypoint: "home",
      start: 0,
      end: 1,
      length: 1,
    });
    // 2. Flight home -> about (Manila -> Earth orbit): [1, 2.5]
    expect(timeline.spans[1]).toMatchObject({
      kind: "flight",
      id: "flight-home-to-about",
      from: "home",
      to: "about",
      start: 1,
      end: 2.5,
      length: 1.5,
    });
    // 3. About Hold (Earth orbit): [2.5, 3.5]
    expect(timeline.spans[2]).toMatchObject({
      kind: "hold",
      id: "hold-about",
      waypoint: "about",
      start: 2.5,
      end: 3.5,
      length: 1,
    });
    // 4. Flight about -> skills (Earth orbit -> Moon flyby -> Solar System): [3.5, 6.0]
    expect(timeline.spans[3]).toMatchObject({
      kind: "flight",
      id: "flight-about-to-skills",
      from: "about",
      to: "about",
      start: 3.5,
      end: 6,
      length: 2.5,
    });
    // 5. Skill Constellation Hold (Solar System): [6.0, 7.0]
    expect(timeline.spans[4]).toMatchObject({
      kind: "hold",
      id: "hold-skills",
      waypoint: "about",
      start: 6,
      end: 7,
      length: 1,
    });
    // 6. Flight about -> projects (Solar System -> nearby stars): [7.0, 9.5]
    expect(timeline.spans[5]).toMatchObject({
      kind: "flight",
      id: "flight-about-to-projects",
      from: "about",
      to: "projects",
      start: 7,
      end: 9.5,
      length: 2.5,
    });
    // First Project Hold: [9.5, 10.5], short flight to 2nd Project: [10.5, 11.0]
    expect(timeline.spans[6]).toMatchObject({
      kind: "hold",
      waypoint: "projects",
      itemIndex: 0,
      start: 9.5,
      end: 10.5,
    });
    expect(timeline.spans[7]).toMatchObject({
      kind: "flight",
      from: "projects",
      to: "projects",
      start: 10.5,
      end: 11,
      length: 0.5,
    });

    // Helper lookups resolve the right spans.
    expect(timeline.holdOf("about")?.id).toBe("hold-about");
    expect(timeline.holdById("hold-skills")?.start).toBe(6);
    expect(timeline.flightBetween("home", "about")?.id).toBe("flight-home-to-about");
    expect(timeline.flightById("flight-about-to-skills")?.length).toBe(2.5);

    // Every span connects seamlessly to the next.
    for (let i = 1; i < timeline.spans.length; i++) {
      expect(timeline.spans[i].start).toBeCloseTo(timeline.spans[i - 1].end, 10);
    }

    // 14 Holds (1 each) + 1 orbit Flight (1.5) + 4 long Flights (2.5 each) + 8 short Flights (0.5 each) = 29.5 screens.
    expect(timeline.totalScreens).toBeCloseTo(29.5, 10);
    expect(timeline.spans.at(-1)).toMatchObject({
      kind: "hold",
      waypoint: "contact",
      end: 29.5,
    });
  });

  it("omits the Astrophotos Holds and flies straight from Projects to Contact when there are no Astrophotos", () => {
    const timeline = buildTimeline({ projectCount: 2, astrophotoCount: 0 });
    const holdIds = timeline.spans.filter((s) => s.kind === "hold").map((s) => s.id);

    expect(holdIds).toEqual([
      "hold-home",
      "hold-about",
      "hold-skills",
      "hold-projects-0",
      "hold-projects-1",
      "hold-contact",
    ]);
    // 6 Holds (6) + 1 orbit Flight (1.5) + 3 long Flights (7.5) + 1 short Flight (0.5) = 15.5 screens.
    expect(timeline.totalScreens).toBeCloseTo(15.5, 10);
  });
});

describe("Project Holds", () => {
  it("gives each Project its own Hold, in order, joined by short Flights of half a screen", () => {
    const timeline = buildTimeline({ projectCount: 4, astrophotoCount: 0 });
    const holds = [0, 1, 2, 3].map((i) => timeline.holdOf("projects", i)!);

    expect(holds.map((hold) => hold.id)).toEqual([
      "hold-projects-0",
      "hold-projects-1",
      "hold-projects-2",
      "hold-projects-3",
    ]);
    // The long Flight from the Sun ends at the first Project Hold (7.0 + 2.5).
    expect(holds[0].start).toBe(9.5);
    for (let i = 1; i < holds.length; i++) {
      expect(holds[i].start - holds[i - 1].end).toBe(0.5);
    }
  });

  it("names the Project in view: at its Hold, and the nearer Project during a short Flight", () => {
    const timeline = buildTimeline({ projectCount: 3, astrophotoCount: 0 });
    const at = (screens: number) => itemIndexAt(sampleTimeline(timeline, screens), "projects");

    expect(at(6.5)).toBeNull(); // Skill Constellation Hold
    expect(at(8.0)).toBeNull(); // first half of the Flight from the Sun
    expect(at(9.0)).toBe(0); // second half of the Flight from the Sun
    expect(at(9.5)).toBe(0);
    expect(at(10.6)).toBe(0); // short Flight 0 -> 1, first half
    expect(at(10.9)).toBe(1); // short Flight 0 -> 1, second half
    expect(at(11.5)).toBe(1);
    expect(at(13.0)).toBe(2);
    expect(at(14.5)).toBe(2); // first half of the Flight away from the last Project
    expect(at(15.5)).toBeNull();
  });

  it("names the Astrophoto in view the same way", () => {
    const timeline = buildTimeline({ projectCount: 1, astrophotoCount: 2 });
    const at = (screens: number) => itemIndexAt(sampleTimeline(timeline, screens), "astrophotos");

    expect(at(10.0)).toBeNull(); // the Project Hold
    expect(at(11.0)).toBeNull(); // first half of the Flight out to the deep sky
    expect(at(12.5)).toBe(0); // second half of it
    expect(at(13.5)).toBe(0); // the first Astrophoto Hold
    expect(at(14.1)).toBe(0); // short Flight 0 -> 1, first half
    expect(at(14.4)).toBe(1); // short Flight 0 -> 1, second half
  });
});

describe("flightAt", () => {
  it("tells each Flight apart, and nothing during a Hold", () => {
    const withPhotos = buildTimeline({ projectCount: 2, astrophotoCount: 2 });
    const kinds = withPhotos.spans.flatMap((span) =>
      span.kind === "flight" ? [flightAt({ span, t: 0.5, scrollScreens: span.start })?.kind] : [],
    );
    expect(kinds).toEqual([
      "home-to-about",
      "about-to-skills",
      "about-to-projects",
      "project-to-project",
      "projects-to-astrophotos",
      "astrophoto-to-astrophoto",
      "astrophotos-to-contact",
    ]);
    const noPhotos = buildTimeline({ projectCount: 1, astrophotoCount: 0 });
    expect(flightAt(sampleTimeline(noPhotos, 11.0))?.kind).toBe("projects-to-contact");
    expect(flightAt(sampleTimeline(noPhotos, 10.0))).toBeNull();
  });
});

describe("sampleTimeline", () => {
  it("identifies every Hold and Flight across Home -> Earth orbit -> Moon flyby -> Solar System", () => {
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
    expect(isAboutToSkillsFlight(atOrbitFlight)).toBe(false);
    expect(isEarthToSunFlight(atOrbitFlight)).toBe(true);

    const atAbout = sampleTimeline(timeline, 3.0);
    expect(atAbout).toMatchObject({
      span: { kind: "hold", id: "hold-about", waypoint: "about" },
      t: 0.5,
    });
    expect(isAboutHold(atAbout)).toBe(true);
    expect(isHoldAt(atAbout, "about")).toBe(true);
    expect(isSkillsHold(atAbout)).toBe(false);
    expect(isEarthToSunFlight(atAbout)).toBe(false);

    const atMoonFlight = sampleTimeline(timeline, 4.75);
    expect(atMoonFlight).toMatchObject({
      span: { kind: "flight", id: "flight-about-to-skills" },
      t: 0.5,
    });
    expect(isAboutToSkillsFlight(atMoonFlight)).toBe(true);
    expect(isHomeToAboutFlight(atMoonFlight)).toBe(false);
    expect(isEarthToSunFlight(atMoonFlight)).toBe(true);

    const atSkills = sampleTimeline(timeline, 6.5);
    expect(atSkills).toMatchObject({
      span: { kind: "hold", id: "hold-skills", waypoint: "about" },
      t: 0.5,
    });
    expect(isSkillsHold(atSkills)).toBe(true);
    expect(isAboutHold(atSkills)).toBe(false);
    expect(isHoldAt(atSkills, "about")).toBe(false);
    expect(isEarthToSunFlight(atSkills)).toBe(false);
  });
});

describe("Astrophoto Holds", () => {
  it("gives each Astrophoto that is not a draft its own Hold, in order, joined by short Flights", async () => {
    // In `next dev` the three placeholder drafts show: M42, M31, M45 by `order`.
    const astrophotos = await loadAstrophotos(undefined, { includeDrafts: true });
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: astrophotos.length });
    const holds = timeline.spans.filter((s) => s.kind === "hold" && s.waypoint === "astrophotos");

    expect(astrophotos.map((a) => a.object)).toEqual(["M42", "M31", "M45"]);
    expect(holds.map((h) => h.id)).toEqual([
      "hold-astrophotos-0",
      "hold-astrophotos-1",
      "hold-astrophotos-2",
    ]);
    // The long Flight from the last Project star (19.5) is 2.5 screens; short Flights are 0.5.
    expect(holds.map((h) => h.start)).toEqual([22, 23.5, 25]);
    expect(timeline.flightBetween("projects", "astrophotos")).toMatchObject({ start: 19.5, end: 22 });
  });

  it("has no Astrophotos Hold and no Astrophotos Flight in production when every Astrophoto is a draft", async () => {
    const published = await loadAstrophotos(undefined, { includeDrafts: false });
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: published.length });

    expect(timeline.spans.some((s) => s.kind === "hold" && s.waypoint === "astrophotos")).toBe(false);
    expect(
      timeline.spans.some(
        (s) => s.kind === "flight" && (s.from === "astrophotos" || s.to === "astrophotos"),
      ),
    ).toBe(false);
    // The Flight goes from the nearby stars straight to the Milky Way.
    expect(timeline.flightBetween("projects", "contact")).toMatchObject({ start: 19.5, end: 22 });
  });

  it("ends the anchored stretch with the last Astrophoto Hold, or where Contact begins without Astrophotos", () => {
    expect(anchoredStretchEnd(buildTimeline({ projectCount: 7, astrophotoCount: 3 }))).toBe(26);
    expect(anchoredStretchEnd(buildTimeline({ projectCount: 2, astrophotoCount: 0 }))).toBe(14.5);
  });
});

import { describe, expect, it } from "vitest";
import {
  anchoredStretchEnd,
  astrophotoHoldReadout,
  buildTimeline,
  EARTH_ORBIT_DISTANCE_KM,
  flightCaptionAt,
  flightDistanceKm,
  formatFlightDistance,
  isAboutHold,
  isAboutToSkillsFlight,
  isEarthToSunFlight,
  isHoldAt,
  isHomeToAboutFlight,
  isSkillsHold,
  projectHoldReadout,
  projectIndexAt,
  sampleTimeline,
  SUN_DISTANCE_KM,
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
    const at = (screens: number) => projectIndexAt(sampleTimeline(timeline, screens));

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

describe("flightDistanceKm", () => {
  const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });
  const orbitFlight = timeline.flightById("flight-home-to-about")!;
  const moonFlight = timeline.flightById("flight-about-to-skills")!;
  const orbitAt = (t: number) =>
    flightDistanceKm(sampleTimeline(timeline, orbitFlight.start + t * (orbitFlight.length - 1e-6)));
  const moonAt = (t: number, options?: { moonDistanceKm?: number; sunDistanceKm?: number }) =>
    flightDistanceKm(
      { span: moonFlight, t, scrollScreens: moonFlight.start + t * moonFlight.length },
      options,
    );

  it("climbs monotonically from 0 km to 36,000 km during flight-home-to-about", () => {
    expect(flightDistanceKm({ span: orbitFlight, t: 0, scrollScreens: orbitFlight.start })).toBe(0);
    expect(
      flightDistanceKm({ span: orbitFlight, t: 1, scrollScreens: orbitFlight.end }),
    ).toBeCloseTo(EARTH_ORBIT_DISTANCE_KM, 0);

    let prev = -1;
    for (let i = 0; i <= 20; i++) {
      const km = flightDistanceKm({
        span: orbitFlight,
        t: i / 20,
        scrollScreens: orbitFlight.start + (i / 20) * orbitFlight.length,
      })!;
      expect(km).toBeGreaterThanOrEqual(prev);
      prev = km;
    }

    // Passes edge of atmosphere (~120 km) around the middle of the climb.
    const atAtmosphere = orbitAt(0.45)!;
    expect(atAtmosphere).toBeGreaterThan(80);
    expect(atAtmosphere).toBeLessThan(200);
    expect(formatFlightDistance(0)).toBe("0 km");
    expect(formatFlightDistance(EARTH_ORBIT_DISTANCE_KM)).toBe("36,000 km");
  });

  it("climbs monotonically from 36,000 km past the live Moon to the live Sun during flight-about-to-skills", () => {
    expect(moonAt(0)).toBeCloseTo(EARTH_ORBIT_DISTANCE_KM, 0);
    expect(moonAt(1)).toBeCloseTo(SUN_DISTANCE_KM, 0);

    let prev = -1;
    for (let i = 0; i <= 20; i++) {
      const km = moonAt(i / 20)!;
      expect(km).toBeGreaterThanOrEqual(prev);
      prev = km;
    }

    const apogeeMoonKm = 406_500;
    const perihelionSunKm = 147_100_000;
    const aphelionSunKm = 152_100_000;

    expect(moonAt(0.38, { moonDistanceKm: apogeeMoonKm, sunDistanceKm: perihelionSunKm })).toBeCloseTo(
      apogeeMoonKm,
      0,
    );
    expect(moonAt(1, { moonDistanceKm: apogeeMoonKm, sunDistanceKm: perihelionSunKm })).toBeCloseTo(
      perihelionSunKm,
      0,
    );
    expect(
      formatFlightDistance(moonAt(1, { moonDistanceKm: apogeeMoonKm, sunDistanceKm: perihelionSunKm })!),
    ).toBe("8.2 light-minutes");
    expect(
      formatFlightDistance(moonAt(1, { moonDistanceKm: apogeeMoonKm, sunDistanceKm: aphelionSunKm })!),
    ).toBe("8.5 light-minutes");
  });

  it("returns null during Holds", () => {
    expect(flightDistanceKm(sampleTimeline(timeline, 0.5))).toBeNull();
    expect(flightDistanceKm(sampleTimeline(timeline, 3.0))).toBeNull();
    expect(flightDistanceKm(sampleTimeline(timeline, 6.5))).toBeNull();
  });
});

describe("Project readout", () => {
  const timeline = buildTimeline({ projectCount: 3, astrophotoCount: 0 });
  const projectStars = [
    { name: "Proxima Centauri", distance: 4.227 },
    { name: "Barnard's Star", distance: 5.948 },
    { name: "Sirius", distance: 8.601 },
  ];
  const sampleAt = (screens: number) => sampleTimeline(timeline, screens);

  it("gives the light-years to the star of the Project at its Hold", () => {
    expect(projectHoldReadout(sampleAt(9.5), projectStars)).toEqual({
      distance: "4.2 light-years",
      star: "Proxima Centauri",
    });
    expect(projectHoldReadout(sampleAt(11.9), projectStars)).toEqual({
      distance: "5.9 light-years",
      star: "Barnard's Star",
    });
    expect(projectHoldReadout(sampleAt(13.0), projectStars)).toEqual({
      distance: "8.6 light-years",
      star: "Sirius",
    });
  });

  it("gives nothing outside the Project Holds", () => {
    expect(projectHoldReadout(sampleAt(6.5), projectStars)).toBeNull();
    expect(projectHoldReadout(sampleAt(10.7), projectStars)).toBeNull();
  });

  it("counts from the Sun out to the first star during the long Flight, and between stars during short Flights", () => {
    const sunKm = 147_100_000;
    const toStars = timeline.flightById("flight-about-to-projects")!;
    const kmAt = (t: number) =>
      flightDistanceKm(
        { span: toStars, t, scrollScreens: toStars.start + t * toStars.length },
        { sunDistanceKm: sunKm, projectStars },
      )!;

    expect(kmAt(0)).toBeCloseTo(sunKm, -3);
    expect(formatFlightDistance(kmAt(1))).toBe("4.2 light-years");
    let previous = 0;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const km = kmAt(Math.min(t, 1));
      expect(km).toBeGreaterThanOrEqual(previous);
      previous = km;
    }

    const between = timeline.flightById("flight-projects-0-to-projects-1")!;
    const betweenAt = (t: number) =>
      formatFlightDistance(
        flightDistanceKm(
          { span: between, t, scrollScreens: between.start + t * between.length },
          { projectStars },
        )!,
      );
    expect(betweenAt(0)).toBe("4.2 light-years");
    expect(betweenAt(0.5)).toBe("5.1 light-years");
    expect(betweenAt(1)).toBe("5.9 light-years");
  });
});

describe("formatFlightDistance beyond the Solar System", () => {
  it("switches to light-hours, light-days and light-years", () => {
    // Neptune at 30 AU.
    expect(formatFlightDistance(30 * SUN_DISTANCE_KM)).toBe("4.2 light-hours");
    // Half a light-year.
    expect(formatFlightDistance(4.730365236e12)).toBe("183 light-days");
    expect(formatFlightDistance(4.227 * 9.4607304725808e12)).toBe("4.2 light-years");
  });
});

describe("flightCaptionAt", () => {
  const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });
  const orbitFlight = timeline.flightById("flight-home-to-about")!;
  const moonFlight = timeline.flightById("flight-about-to-skills")!;

  it("shows no caption during any Hold (home, about, skills)", () => {
    expect(flightCaptionAt(sampleTimeline(timeline, 0))).toBeNull();
    expect(flightCaptionAt(sampleTimeline(timeline, 0.5))).toBeNull();
    expect(flightCaptionAt(sampleTimeline(timeline, 2.5))).toBeNull();
    expect(flightCaptionAt(sampleTimeline(timeline, 3.0))).toBeNull();
    expect(flightCaptionAt(sampleTimeline(timeline, 6.0))).toBeNull();
    expect(flightCaptionAt(sampleTimeline(timeline, 6.5))).toBeNull();
  });

  it("shows Leaving Manila and Above the atmosphere captions during flight-home-to-about", () => {
    const at = (t: number) =>
      flightCaptionAt({
        span: orbitFlight,
        t,
        scrollScreens: orbitFlight.start + t * orbitFlight.length,
      });

    expect(at(0.24)).toMatchObject({ title: "Leaving Manila", detail: "" });
    expect(at(0.24)!.opacity).toBeGreaterThan(0.8);

    expect(at(0.6)).toMatchObject({ title: "Above the atmosphere", detail: "120 km" });
    expect(at(0.6)!.opacity).toBeGreaterThan(0.8);
  });

  it("shows live Moon, Leaving Earth's orbit, and live Solar System captions during flight-about-to-skills", () => {
    const at = (t: number, options?: { moonDistanceKm?: number; sunDistanceKm?: number }) =>
      flightCaptionAt(
        {
          span: moonFlight,
          t,
          scrollScreens: moonFlight.start + t * moonFlight.length,
        },
        options,
      );

    expect(at(0.36)).toMatchObject({ title: "The Moon", detail: "1.3 light-seconds" });
    expect(at(0.36)!.opacity).toBeGreaterThan(0.8);

    expect(at(0.64)).toMatchObject({ title: "Leaving Earth's orbit", detail: "" });
    expect(at(0.64)!.opacity).toBeGreaterThan(0.8);

    expect(at(0.86)).toMatchObject({
      title: "The Solar System",
      detail: "8.3 light-minutes to the Sun",
    });

    const winter = { moonDistanceKm: 410_818, sunDistanceKm: 147_331_737 };
    expect(at(0.36, winter)).toMatchObject({ title: "The Moon", detail: "1.4 light-seconds" });
    expect(at(0.86, winter)).toMatchObject({
      title: "The Solar System",
      detail: "8.2 light-minutes to the Sun",
    });

    const summer = { moonDistanceKm: 363_000, sunDistanceKm: 152_100_000 };
    expect(at(0.36, summer)).toMatchObject({ title: "The Moon", detail: "1.2 light-seconds" });
    expect(at(0.86, summer)).toMatchObject({
      title: "The Solar System",
      detail: "8.5 light-minutes to the Sun",
    });
  });
});

describe("flightCaptionAt among the nearby stars", () => {
  const timeline = buildTimeline({ projectCount: 2, astrophotoCount: 0 });
  const projectStars = [
    { name: "Proxima Centauri", distance: 4.227 },
    { name: "Barnard's Star", distance: 5.948 },
  ];
  const toStars = timeline.flightById("flight-about-to-projects")!;
  const between = timeline.flightById("flight-projects-0-to-projects-1")!;
  const at = (span: typeof toStars, t: number, neptuneDistanceKm?: number) =>
    flightCaptionAt(
      { span, t, scrollScreens: span.start + t * span.length },
      { projectStars, neptuneDistanceKm },
    );

  it("passes Neptune, leaves the Solar System and names the first star on the Flight from the Sun", () => {
    expect(at(toStars, 0.24, 29.6 * SUN_DISTANCE_KM)).toMatchObject({
      title: "Past Neptune",
      detail: "4.1 light-hours",
    });
    expect(at(toStars, 0.5)).toMatchObject({ title: "Leaving the Solar System", detail: "" });
    expect(at(toStars, 0.7)).toMatchObject({
      title: "The nearby stars",
      detail: "4.2 light-years to Proxima Centauri",
    });
    expect(at(toStars, 0.7)!.opacity).toBeGreaterThan(0.8);
    // Gone before the first Project's Plate arrives.
    expect(at(toStars, 0.85)).toBeNull();
  });

  it("names the next star halfway along a short Flight between two Projects", () => {
    expect(at(between, 0.5)).toMatchObject({ title: "Barnard's Star", detail: "5.9 light-years" });
    expect(at(between, 0.05)).toBeNull();
  });

  it("shows no caption at a Project Hold", () => {
    expect(flightCaptionAt(sampleTimeline(timeline, 9.8), { projectStars })).toBeNull();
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

  it("reads out the light-years to the object at its Hold, or only its name when the distance is unknown", () => {
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });
    const targets = [
      { name: "M42", distance: 1350 },
      { name: "M31", distance: 2_560_000 },
      { name: "NGC 2244" },
    ];
    const at = (screens: number) => astrophotoHoldReadout(sampleTimeline(timeline, screens), targets);

    expect(at(22.2)).toEqual({ distance: "1,350 light-years", object: "M42" });
    expect(at(24.0)).toEqual({ distance: "2.56 million light-years", object: "M31" });
    expect(at(25.5)).toEqual({ distance: null, object: "NGC 2244" });
    expect(at(18.8)).toBeNull(); // a Project Hold
    expect(at(23.2)).toBeNull(); // the short Flight between two Astrophotos
  });

  it("counts from the last Project star out to the object, and between objects", () => {
    const timeline = buildTimeline({ projectCount: 2, astrophotoCount: 2 });
    const projectStars = [
      { name: "Proxima Centauri", distance: 4.227 },
      { name: "Ross 154", distance: 9.686 },
    ];
    const astrophotoTargets = [
      { name: "M42", distance: 1350 },
      { name: "M31", distance: 2_560_000 },
    ];
    const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;
    const between = timeline.flightBetween("astrophotos", "astrophotos")!;
    const textAt = (span: typeof toDeepSky, t: number) =>
      formatFlightDistance(
        flightDistanceKm(
          { span, t, scrollScreens: span.start + t * span.length },
          { projectStars, astrophotoTargets },
        )!,
      );

    expect(textAt(toDeepSky, 0)).toBe("9.7 light-years");
    expect(textAt(toDeepSky, 1)).toBe("1,350 light-years");
    let previous = 0;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const km = flightDistanceKm(
        { span: toDeepSky, t: Math.min(t, 1), scrollScreens: 0 },
        { projectStars, astrophotoTargets },
      )!;
      expect(km).toBeGreaterThanOrEqual(previous);
      previous = km;
    }
    expect(textAt(between, 0)).toBe("1,350 light-years");
    expect(textAt(between, 1)).toBe("2.56 million light-years");
  });

  it("has no live distance toward an object whose distance is unknown", () => {
    const timeline = buildTimeline({ projectCount: 1, astrophotoCount: 1 });
    const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;
    expect(
      flightDistanceKm(
        { span: toDeepSky, t: 0.5, scrollScreens: 0 },
        { projectStars: [{ name: "Sirius", distance: 8.6 }], astrophotoTargets: [{ name: "NGC 2244" }] },
      ),
    ).toBeNull();
  });

  it("captions the Flight out to the deep sky and names the next object on a short Flight", () => {
    const timeline = buildTimeline({ projectCount: 1, astrophotoCount: 2 });
    const options = {
      projectStars: [{ name: "Ross 154", distance: 9.686 }],
      astrophotoTargets: [{ name: "M42", distance: 1350 }, { name: "NGC 2244" }],
    };
    const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;
    const between = timeline.flightBetween("astrophotos", "astrophotos")!;
    const at = (span: typeof toDeepSky, t: number) =>
      flightCaptionAt({ span, t, scrollScreens: span.start + t * span.length }, options);

    expect(at(toDeepSky, 0.22)).toMatchObject({ title: "Leaving the nearby stars", detail: "" });
    expect(at(toDeepSky, 0.66)).toMatchObject({ title: "The deep sky", detail: "1,350 light-years to M42" });
    expect(at(toDeepSky, 0.66)!.opacity).toBeGreaterThan(0.8);
    // Gone before the first Astrophoto's Plate arrives.
    expect(at(toDeepSky, 0.86)).toBeNull();
    expect(at(between, 0.5)).toMatchObject({ title: "NGC 2244", detail: "" });
    expect(at(between, 0.05)).toBeNull();
    expect(flightCaptionAt(sampleTimeline(timeline, timeline.holdOf("astrophotos", 1)!.start + 0.5), options)).toBeNull();
  });

  it("flies from the nearby stars straight to the Milky Way when there are no Astrophotos", () => {
    const timeline = buildTimeline({ projectCount: 1, astrophotoCount: 0 });
    const options = { projectStars: [{ name: "Ross 154", distance: 9.686 }] };
    const toGalaxy = timeline.flightBetween("projects", "contact")!;
    const at = (t: number) => flightCaptionAt({ span: toGalaxy, t, scrollScreens: 0 }, options);
    const kmAt = (t: number) => flightDistanceKm({ span: toGalaxy, t, scrollScreens: 0 }, options)!;

    expect(at(0.22)).toMatchObject({ title: "Leaving the nearby stars" });
    expect(at(0.66)).toMatchObject({
      title: "The Milky Way",
      detail: "26,000 light-years to the galactic center",
    });
    expect(formatFlightDistance(kmAt(0))).toBe("9.7 light-years");
    expect(formatFlightDistance(kmAt(1))).toBe("26,000 light-years");
  });

  it("ends the anchored stretch with the last Astrophoto Hold, or where Contact begins without Astrophotos", () => {
    expect(anchoredStretchEnd(buildTimeline({ projectCount: 7, astrophotoCount: 3 }))).toBe(26);
    expect(anchoredStretchEnd(buildTimeline({ projectCount: 2, astrophotoCount: 0 }))).toBe(14.5);
  });
});

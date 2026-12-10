import { describe, expect, it } from "vitest";
import {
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
  sampleTimeline,
  SUN_DISTANCE_KM,
} from "./timeline";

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

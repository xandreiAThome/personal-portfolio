import { describe, expect, it } from "vitest";
import {
  EARTH_ORBIT_DISTANCE_KM,
  flightCaptionAt,
  flightDistanceKm,
  formatFlightDistance,
  liveReadout,
  SUN_DISTANCE_KM,
} from "./readout-text";
import { buildTimeline, sampleTimeline } from "./timeline";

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

  it("gives the light-years to the star of the Project at its Hold, with the star's name beneath", () => {
    expect(liveReadout(sampleAt(9.5), { projectStars })).toEqual({
      value: "4.2 light-years",
      detail: "Proxima Centauri",
    });
    expect(liveReadout(sampleAt(11.9), { projectStars })).toEqual({
      value: "5.9 light-years",
      detail: "Barnard's Star",
    });
    expect(liveReadout(sampleAt(13.0), { projectStars })).toEqual({
      value: "8.6 light-years",
      detail: "Sirius",
    });
  });

  it("counts live on a short Flight between two Project stars, and leaves the other Holds to the page", () => {
    expect(liveReadout(sampleAt(10.7), { projectStars })).toEqual({ value: "4.9 light-years", detail: null });
    expect(liveReadout(sampleAt(6.5), { projectStars })).toBeNull();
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


describe("Astrophoto readout and Flight captions", () => {
  it("reads out the light-years to the object at its Hold, or only its name when the distance is unknown", () => {
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });
    const astrophotoTargets = [
      { objectName: "Great Orion Nebula", distance: 1350 },
      { objectName: "Andromeda Galaxy", distance: 2_560_000 },
      { objectName: "Rosette Nebula" },
    ];
    const at = (screens: number) => liveReadout(sampleTimeline(timeline, screens), { astrophotoTargets });

    expect(at(22.2)).toEqual({ value: "1,350 light-years", detail: "Great Orion Nebula" });
    expect(at(24.0)).toEqual({ value: "2.56 million light-years", detail: "Andromeda Galaxy" });
    expect(at(25.5)).toEqual({ value: "Rosette Nebula", detail: null });
  });

  it("names the object, never the last star, on a Flight toward an object whose distance is unknown", () => {
    const timeline = buildTimeline({ projectCount: 1, astrophotoCount: 2 });
    const distances = {
      projectStars: [{ name: "Sirius", distance: 8.6 }],
      astrophotoTargets: [{ objectName: "Rosette Nebula" }, { objectName: "Great Orion Nebula", distance: 1350 }],
    };
    const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;
    for (const t of [0.05, 0.5, 0.95]) {
      expect(liveReadout({ span: toDeepSky, t, scrollScreens: 0 }, distances)).toEqual({
        value: "Rosette Nebula",
        detail: null,
      });
    }
    // On the short Flight away from it, the readout names the object in view.
    const between = timeline.flightBetween("astrophotos", "astrophotos")!;
    expect(liveReadout({ span: between, t: 0.2, scrollScreens: 0 }, distances)).toEqual({
      value: "Rosette Nebula",
      detail: null,
    });
    expect(liveReadout({ span: between, t: 0.8, scrollScreens: 0 }, distances)).toEqual({
      value: "Great Orion Nebula",
      detail: null,
    });
  });

  it("counts from the last Project star out to the object, and between objects", () => {
    const timeline = buildTimeline({ projectCount: 2, astrophotoCount: 2 });
    const projectStars = [
      { name: "Proxima Centauri", distance: 4.227 },
      { name: "Ross 154", distance: 9.686 },
    ];
    const astrophotoTargets = [
      { objectName: "Great Orion Nebula", distance: 1350 },
      { objectName: "Andromeda Galaxy", distance: 2_560_000 },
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
        { projectStars: [{ name: "Sirius", distance: 8.6 }], astrophotoTargets: [{ objectName: "Rosette Nebula" }] },
      ),
    ).toBeNull();
  });

  it("captions the Flight out to the deep sky and names the next object on a short Flight", () => {
    const timeline = buildTimeline({ projectCount: 1, astrophotoCount: 2 });
    const options = {
      projectStars: [{ name: "Ross 154", distance: 9.686 }],
      astrophotoTargets: [{ objectName: "Great Orion Nebula", distance: 1350 }, { objectName: "Rosette Nebula" }],
    };
    const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;
    const between = timeline.flightBetween("astrophotos", "astrophotos")!;
    const at = (span: typeof toDeepSky, t: number) =>
      flightCaptionAt({ span, t, scrollScreens: span.start + t * span.length }, options);

    expect(at(toDeepSky, 0.22)).toMatchObject({ title: "Leaving the nearby stars", detail: "" });
    expect(at(toDeepSky, 0.66)).toMatchObject({ title: "The deep sky", detail: "1,350 light-years to Great Orion Nebula" });
    expect(at(toDeepSky, 0.66)!.opacity).toBeGreaterThan(0.8);
    // Gone before the first Astrophoto's Plate arrives.
    expect(at(toDeepSky, 0.86)).toBeNull();
    expect(at(between, 0.5)).toMatchObject({ title: "Rosette Nebula", detail: "" });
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
});

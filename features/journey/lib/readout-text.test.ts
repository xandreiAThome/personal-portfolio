import { describe, expect, it } from "vitest";
import {
  deepSkyDistanceRange,
  EARTH_ORBIT_DISTANCE_KM,
  flightCaptionAt,
  flightDistanceKm,
  formatFlightDistance,
  liveReadout,
  SUN_DISTANCE_KM,
  type AstrophotoTargetDistance,
} from "./readout-text";
import { buildTimeline, sampleTimeline } from "./timeline";
import { CONTACT_CAMERA_LIGHT_YEARS } from "@/features/sky/lib/layout";
import { deepSkyLightYears } from "@/features/sky/lib/readout";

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
    expect(flightDistanceKm(sampleTimeline(timeline, 10.0))).toBeNull();
    expect(flightDistanceKm(sampleTimeline(timeline, 13.5))).toBeNull();
  });
});

describe("Regional vertical Flights readout", () => {
  const timeline = buildTimeline({ projectCount: 3, astrophotoCount: 2 });
  const projectStars = [
    { name: "Proxima Centauri", distance: 4.227 },
    { name: "Barnard's Star", distance: 5.948 },
    { name: "Sirius", distance: 8.601 },
  ];
  const astrophotoTargets = [
    { objectName: "Great Orion Nebula", distance: 1350 },
    { objectName: "Andromeda Galaxy", distance: 2_560_000 },
  ];

  it("counts from the Sun out to the nearest Project star during flight-about-to-projects", () => {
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
  });

  it("counts from the furthest nearby star out to the deep sky during flight-projects-to-astrophotos", () => {
    const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;
    const textAt = (t: number) =>
      formatFlightDistance(
        flightDistanceKm(
          { span: toDeepSky, t, scrollScreens: toDeepSky.start + t * toDeepSky.length },
          { projectStars, astrophotoTargets },
        )!,
      );
    expect(textAt(0)).toBe("8.6 light-years");
    expect(textAt(1)).toBe("1,350 light-years");
  });

  it("falls back to 'Deep sky' on flight-projects-to-astrophotos when all distances are unknown", () => {
    const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;
    expect(
      liveReadout(
        { span: toDeepSky, t: 0.5, scrollScreens: toDeepSky.start + 1.25 },
        { projectStars, astrophotoTargets: [{ objectName: "Rosette Nebula" }] },
      ),
    ).toEqual({ value: "Deep sky", detail: null });
  });

  it("counts from the nearest deep-sky object out to the Contact camera during flight-astrophotos-to-contact", () => {
    const toGalaxy = timeline.flightBetween("astrophotos", "contact")!;
    const kmAt = (t: number, targets: readonly AstrophotoTargetDistance[] = astrophotoTargets) =>
      flightDistanceKm(
        { span: toGalaxy, t, scrollScreens: toGalaxy.start + t * toGalaxy.length },
        { projectStars, astrophotoTargets: targets },
      )!;

    expect(formatFlightDistance(kmAt(0))).toBe("1,350 light-years");
    expect(formatFlightDistance(kmAt(1))).toBe(deepSkyLightYears(CONTACT_CAMERA_LIGHT_YEARS));
    let previous = 0;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const km = kmAt(Math.min(t, 1));
      expect(km).toBeGreaterThanOrEqual(previous);
      previous = km;
    }
    // With no known deep-sky distance, it counts from the furthest nearby star.
    expect(formatFlightDistance(kmAt(0, [{ objectName: "Rosette Nebula" }]))).toBe("8.6 light-years");
  });

  it("formats deepSkyDistanceRange cleanly", () => {
    expect(deepSkyDistanceRange(astrophotoTargets)).toBe("1,350 – 2.56 million light-years");
    expect(deepSkyDistanceRange([{ objectName: "Great Orion Nebula", distance: 1350 }])).toBe(
      "1,350 light-years",
    );
    expect(deepSkyDistanceRange([{ objectName: "Rosette Nebula" }])).toBeNull();
  });
});

describe("Contact Hold readout", () => {
  it("gives the Contact camera distance outside the Milky Way at the Contact Hold", () => {
    for (const astrophotoCount of [3, 0]) {
      const timeline = buildTimeline({ projectCount: 7, astrophotoCount });
      const contactHold = timeline.holdOf("contact")!;
      for (const t of [0, 0.5, 1]) {
        const sample = sampleTimeline(timeline, contactHold.start + t * contactHold.length);
        expect(liveReadout(sample, {})).toEqual({
          value: `~${deepSkyLightYears(CONTACT_CAMERA_LIGHT_YEARS)}`,
          detail: "Outside the Milky Way",
        });
      }
    }
  });
});

describe("formatFlightDistance beyond the Solar System", () => {
  it("switches to light-hours, light-days and light-years", () => {
    expect(formatFlightDistance(30 * SUN_DISTANCE_KM)).toBe("4.2 light-hours");
    expect(formatFlightDistance(4.730365236e12)).toBe("183 light-days");
    expect(formatFlightDistance(4.227 * 9.4607304725808e12)).toBe("4.2 light-years");
  });
});

describe("flightCaptionAt", () => {
  const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });
  const orbitFlight = timeline.flightById("flight-home-to-about")!;
  const moonFlight = timeline.flightById("flight-about-to-skills")!;
  const toStars = timeline.flightById("flight-about-to-projects")!;
  const toDeepSky = timeline.flightBetween("projects", "astrophotos")!;

  it("shows no caption during any Hold", () => {
    for (const screens of [0.5, 3.0, 6.5, 10.0, 13.5]) {
      expect(flightCaptionAt(sampleTimeline(timeline, screens))).toBeNull();
    }
  });

  it("shows Leaving Manila and Above the atmosphere captions during flight-home-to-about", () => {
    const at = (t: number) =>
      flightCaptionAt({ span: orbitFlight, t, scrollScreens: orbitFlight.start + t * orbitFlight.length });

    expect(at(0.24)).toMatchObject({ title: "Leaving Manila", detail: "" });
    expect(at(0.6)).toMatchObject({ title: "Above the atmosphere", detail: "120 km" });
  });

  it("shows live Moon, Leaving Earth's orbit, and live Solar System captions during flight-about-to-skills", () => {
    const at = (t: number, options?: { moonDistanceKm?: number; sunDistanceKm?: number }) =>
      flightCaptionAt(
        { span: moonFlight, t, scrollScreens: moonFlight.start + t * moonFlight.length },
        options,
      );

    expect(at(0.36)).toMatchObject({ title: "The Moon", detail: "1.3 light-seconds" });
    expect(at(0.64)).toMatchObject({ title: "Leaving Earth's orbit", detail: "" });
    expect(at(0.86)).toMatchObject({
      title: "The Solar System",
      detail: "8.3 light-minutes to the Sun",
    });
  });

  it("captions the Flights to Projects Intro, Astrophotos Intro, and out of the galaxy to the Milky Way", () => {
    const options = {
      projectStars: [
        { name: "Proxima Centauri", distance: 4.227 },
        { name: "Sirius", distance: 8.601 },
      ],
      astrophotoTargets: [
        { objectName: "Great Orion Nebula", distance: 1350 },
        { objectName: "Andromeda Galaxy", distance: 2_560_000 },
      ],
      neptuneDistanceKm: 29.6 * SUN_DISTANCE_KM,
    };

    expect(
      flightCaptionAt({ span: toStars, t: 0.24, scrollScreens: 7.6 }, options),
    ).toMatchObject({ title: "Past Neptune", detail: "4.1 light-hours" });
    expect(
      flightCaptionAt({ span: toStars, t: 0.7, scrollScreens: 8.75 }, options),
    ).toMatchObject({ title: "The nearby stars", detail: "4.2 – 8.6 light-years" });
    expect(
      flightCaptionAt({ span: toDeepSky, t: 0.22, scrollScreens: 11.0 }, options),
    ).toMatchObject({ title: "Leaving the nearby stars", detail: "" });
    expect(
      flightCaptionAt({ span: toDeepSky, t: 0.66, scrollScreens: 12.15 }, options),
    ).toMatchObject({ title: "The deep sky", detail: "1,350 – 2.56 million light-years" });

    const outOfGalaxy = timeline.flightBetween("astrophotos", "contact")!;
    const outAt = (t: number) =>
      flightCaptionAt(
        { span: outOfGalaxy, t, scrollScreens: outOfGalaxy.start + t * outOfGalaxy.length },
        options,
      );
    expect(outAt(0.05)).toBeNull();
    expect(outAt(0.22)).toMatchObject({ title: "Leaving the galactic disk", detail: "" });
    expect(outAt(0.66)).toMatchObject({
      title: "The Milky Way",
      detail: "",
    });
    expect(outAt(0.97)).toBeNull();

    const noPhotos = buildTimeline({ projectCount: 2, astrophotoCount: 0 });
    const toGalaxy = noPhotos.flightBetween("projects", "contact")!;
    expect(
      flightCaptionAt({ span: toGalaxy, t: 0.66, scrollScreens: 12.15 }, options),
    ).toMatchObject({
      title: "The Milky Way",
      detail: "",
    });
  });
});

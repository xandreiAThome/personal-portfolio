import { describe, expect, it } from "vitest";
import {
  buildTimeline,
  flightCaptionAt,
  flightDistanceKm,
  formatFlightDistance,
  sampleTimeline,
  SUN_DISTANCE_KM,
} from "./timeline";

describe("buildTimeline", () => {
  it("computes contiguous scroll ranges for every Hold and Flight and the total length", () => {
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

    // Home Hold: [0, 1]
    expect(timeline.segments[0]).toMatchObject({
      kind: "hold",
      waypoint: "home",
      start: 0,
      end: 1,
      length: 1,
    });
    // First long Flight (Earth -> Solar System): [1, 3.5]
    expect(timeline.segments[1]).toMatchObject({
      kind: "flight",
      from: "home",
      to: "about",
      start: 1,
      end: 3.5,
      length: 2.5,
    });
    // About Hold: [3.5, 4.5]
    expect(timeline.segments[2]).toMatchObject({
      kind: "hold",
      waypoint: "about",
      start: 3.5,
      end: 4.5,
      length: 1,
    });
    // Second long Flight (Sun -> nearby stars): [4.5, 7.0]
    expect(timeline.segments[3]).toMatchObject({
      kind: "flight",
      from: "about",
      to: "projects",
      start: 4.5,
      end: 7,
      length: 2.5,
    });
    // First Project Hold: [7, 8], short flight to 2nd Project: [8, 8.5]
    expect(timeline.segments[4]).toMatchObject({
      kind: "hold",
      waypoint: "projects",
      itemIndex: 0,
      start: 7,
      end: 8,
    });
    expect(timeline.segments[5]).toMatchObject({
      kind: "flight",
      from: "projects",
      to: "projects",
      start: 8,
      end: 8.5,
      length: 0.5,
    });

    // Every segment connects seamlessly to the next.
    for (let i = 1; i < timeline.segments.length; i++) {
      expect(timeline.segments[i].start).toBeCloseTo(timeline.segments[i - 1].end, 10);
    }

    // 13 Holds (1 each) + 4 long Flights (2.5 each) + 8 short Flights (0.5 each) = 27 screens.
    expect(timeline.totalScreens).toBeCloseTo(27, 10);
    expect(timeline.segments.at(-1)).toMatchObject({
      kind: "hold",
      waypoint: "contact",
      end: 27,
    });
  });

  it("omits the Astrophotos Holds and flies straight from Projects to Contact when there are no Astrophotos", () => {
    const timeline = buildTimeline({ projectCount: 2, astrophotoCount: 0 });
    const waypoints = timeline.segments.filter((s) => s.kind === "hold").map((s) => s.waypoint);

    expect(waypoints).toEqual(["home", "about", "projects", "projects", "contact"]);
    // 5 Holds (5) + 3 long Flights (7.5) + 1 short Flight (0.5) = 13 screens.
    expect(timeline.totalScreens).toBeCloseTo(13, 10);
  });
});

describe("sampleTimeline", () => {
  it("identifies the active Hold or Flight and local progress t for a scroll position", () => {
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

    expect(sampleTimeline(timeline, 0.5)).toMatchObject({
      segment: { kind: "hold", waypoint: "home" },
      t: 0.5,
    });
    expect(sampleTimeline(timeline, 2.25)).toMatchObject({
      segment: { kind: "flight", from: "home", to: "about" },
      t: 0.5,
    });
    expect(sampleTimeline(timeline, 4.0)).toMatchObject({
      segment: { kind: "hold", waypoint: "about" },
      t: 0.5,
    });
  });
});

describe("flightDistanceKm", () => {
  it("moves monotonically from 0 km at Flight start to the Sun distance at Flight end", () => {
    expect(flightDistanceKm(0)).toBe(0);
    expect(flightDistanceKm(1)).toBeCloseTo(SUN_DISTANCE_KM, 0);

    let prev = -1;
    for (let i = 0; i <= 20; i++) {
      const km = flightDistanceKm(i / 20);
      expect(km).toBeGreaterThanOrEqual(prev);
      prev = km;
    }
    expect(formatFlightDistance(flightDistanceKm(0))).toBe("0 km");
    expect(formatFlightDistance(flightDistanceKm(1))).toBe("8.3 light-minutes");
  });

  it("passes the Moon distance near the middle of the first Flight", () => {
    const atMoon = flightDistanceKm(0.55);
    expect(atMoon).toBeGreaterThan(350_000);
    expect(atMoon).toBeLessThan(420_000);
  });
});

describe("flightCaptionAt", () => {
  it("shows no caption during any Hold", () => {
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });

    expect(flightCaptionAt(sampleTimeline(timeline, 0))).toBeNull();
    expect(flightCaptionAt(sampleTimeline(timeline, 0.5))).toBeNull();
    expect(flightCaptionAt(sampleTimeline(timeline, 3.8))).toBeNull();
    expect(flightCaptionAt(sampleTimeline(timeline, 4.4))).toBeNull();
  });

  it("shows the atmosphere, high orbit, Moon, and Solar System captions at their scroll points", () => {
    const timeline = buildTimeline({ projectCount: 7, astrophotoCount: 3 });
    const flight = timeline.segments[1];
    const at = (t: number) => flightCaptionAt(sampleTimeline(timeline, flight.start + t * flight.length));

    expect(at(0.14)).toMatchObject({ title: "Above the atmosphere", detail: "120 km" });
    expect(at(0.14)!.opacity).toBeGreaterThan(0.8);

    expect(at(0.30)).toMatchObject({ title: "Earth, from high orbit" });
    expect(at(0.55)).toMatchObject({ title: "The Moon", detail: "1.3 light-seconds" });
    expect(at(0.55)!.opacity).toBeGreaterThan(0.8);

    expect(at(0.82)).toMatchObject({ title: "The Solar System" });
  });
});

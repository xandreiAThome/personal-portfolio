import { describe, expect, it } from "vitest";
import { sceneLayout } from "@/features/sky/lib/layout";
import { dot, length, normalize, sub, type Vec3 } from "@/features/sky/lib/vector";
import { buildTimeline } from "./timeline";
import {
  activeArrival,
  ARRIVAL_LANDING_MS,
  ARRIVAL_MS,
  ARRIVAL_START_ALTITUDE,
  ARRIVAL_START_PITCH_DEG,
  ARRIVAL_TITLE_AT,
  arrivalPose,
  arrivalReadout,
  arrivalVisibility,
  sampleArrival,
  shouldPlayArrival,
  skipArrival,
  startArrival,
  type ArrivalState,
} from "./arrival";
import { earthToSunPath } from "./earth-to-sun";
import type { CameraPose } from "./progress";

const TEST_DATE = new Date("2026-12-10T14:00:00Z");
const RAD = Math.PI / 180;

function expectVecClose(actual: Vec3, expected: Vec3, digits = 6) {
  expect(actual[0]).toBeCloseTo(expected[0], digits);
  expect(actual[1]).toBeCloseTo(expected[1], digits);
  expect(actual[2]).toBeCloseTo(expected[2], digits);
}

/** The angle of the view above the local horizon at the camera, in degrees. */
function pitchDeg(pose: CameraPose): number {
  const forward = normalize(sub(pose.target, pose.position));
  const up = normalize(pose.position);
  return Math.asin(dot(forward, up)) / RAD;
}

function altitude(pose: CameraPose, end: CameraPose): number {
  return length(pose.position) - length(end.position);
}

describe("arrivalPose", () => {
  const heroStart = earthToSunPath(sceneLayout(TEST_DATE)).heroHoldPose(0);

  it("starts high above Manila, tilted about 35° down", () => {
    const pose = arrivalPose(heroStart, 0);
    expect(altitude(pose, heroStart)).toBeCloseTo(ARRIVAL_START_ALTITUDE, 6);
    expect(pitchDeg(pose)).toBeCloseTo(ARRIVAL_START_PITCH_DEG, 4);
  });

  it("faces the azimuth of the Hero view", () => {
    const start = arrivalPose(heroStart, 0);
    const flat = (pose: CameraPose): Vec3 => {
      const f = normalize(sub(pose.target, pose.position));
      return normalize([f[0], 0, f[2]]);
    };
    expectVecClose(flat(start), flat(heroStart), 6);
  });

  it("falls straight down onto the first pose of the Hero Hold", () => {
    for (const s of [0, 0.3, 0.7]) {
      const pose = arrivalPose(heroStart, s);
      const offset = sub(pose.position, heroStart.position);
      expect(Math.hypot(offset[0], offset[2])).toBeLessThan(1e-9);
    }
    const end = arrivalPose(heroStart, 1);
    expectVecClose(end.position, heroStart.position);
    expectVecClose(normalize(sub(end.target, end.position)), normalize(sub(heroStart.target, heroStart.position)));
    expectVecClose(end.up, heroStart.up);
  });

  it("comes down and tilts up without a break", () => {
    let previous = arrivalPose(heroStart, 0);
    for (let i = 1; i <= 200; i++) {
      const pose = arrivalPose(heroStart, i / 200);
      expect(altitude(pose, heroStart)).toBeLessThanOrEqual(altitude(previous, heroStart) + 1e-12);
      expect(pitchDeg(pose)).toBeGreaterThanOrEqual(pitchDeg(previous) - 1e-9);
      expect(Math.abs(pitchDeg(pose) - pitchDeg(previous))).toBeLessThan(1);
      previous = pose;
    }
  });

  it("lands softly", () => {
    const a = arrivalPose(heroStart, 0.995);
    const b = arrivalPose(heroStart, 1);
    expect(altitude(a, heroStart)).toBeLessThan(ARRIVAL_START_ALTITUDE * 0.001);
    expect(pitchDeg(b) - pitchDeg(a)).toBeLessThan(0.05);
  });
});

describe("sampleArrival", () => {
  it("is not active when off", () => {
    const sample = sampleArrival({ status: "off" }, 1000);
    expect(sample.active).toBe(false);
    expect(sample.chrome).toBe("shown");
    expect(sample.gatherDelaySec).toBeGreaterThan(0);
  });

  it("holds at the start while armed", () => {
    const sample = sampleArrival({ status: "armed" }, 1000);
    expect(sample.active).toBe(true);
    expect(sample.s).toBe(0);
    expect(sample.chrome).toBe("hidden");
    expect(sample.gatherDelaySec).toBeNull();
  });

  it("plays over ARRIVAL_MS, and the interface fades in during the last 0.5 s", () => {
    const state = startArrival({ status: "armed" }, 1000);
    expect(sampleArrival(state, 1000).s).toBe(0);
    expect(sampleArrival(state, 1000 + ARRIVAL_MS / 2).s).toBeCloseTo(0.5, 6);
    expect(sampleArrival(state, 1000 + ARRIVAL_MS - ARRIVAL_LANDING_MS - 1).chrome).toBe("hidden");
    expect(sampleArrival(state, 1000 + ARRIVAL_MS - ARRIVAL_LANDING_MS).chrome).toBe("landing");
    const done = sampleArrival(state, 1000 + ARRIVAL_MS);
    expect(done.active).toBe(false);
    expect(done.s).toBe(1);
    expect(done.chrome).toBe("shown");
  });

  it("starts the title gather at ARRIVAL_TITLE_AT", () => {
    const state = startArrival({ status: "armed" }, 0);
    expect(sampleArrival(state, ARRIVAL_MS * ARRIVAL_TITLE_AT - 1).gatherDelaySec).toBeNull();
    expect(sampleArrival(state, ARRIVAL_MS * ARRIVAL_TITLE_AT).gatherDelaySec).toBe(0);
  });

  it("jumps to the end on a skip and fades the interface in", () => {
    const state = skipArrival(startArrival({ status: "armed" }, 0), 500);
    const sample = sampleArrival(state, 600);
    expect(sample.active).toBe(false);
    expect(sample.s).toBe(1);
    expect(sample.chrome).toBe("landing");
    expect(sample.gatherDelaySec).toBe(0);
    expect(sampleArrival(state, 500 + ARRIVAL_LANDING_MS).chrome).toBe("shown");
  });

  it("does not start or skip unless it is due", () => {
    const off: ArrivalState = { status: "off" };
    expect(startArrival(off, 0)).toBe(off);
    expect(skipArrival(off, 0)).toBe(off);
    const ended = startArrival({ status: "armed" }, 0);
    expect(skipArrival(ended, ARRIVAL_MS + 10)).toBe(ended);
  });
});

describe("arrivalReadout", () => {
  it("counts the height down from 100 km to 0 km", () => {
    expect(arrivalReadout(0)).toEqual({ value: "100 km", detail: "Altitude" });
    expect(arrivalReadout(1)).toEqual({ value: "0 km", detail: "Altitude" });
    let previous = Infinity;
    for (let i = 0; i <= 20; i++) {
      const km = Number.parseInt(arrivalReadout(i / 20).value, 10);
      expect(km).toBeLessThanOrEqual(previous);
      previous = km;
    }
  });
});

describe("arrivalVisibility", () => {
  it("starts in space with the Earth and its glow, and ends on the Home Sky", () => {
    expect(arrivalVisibility("stars", 0)).toBe(1);
    expect(arrivalVisibility("earthGlobe", 0)).toBe(1);
    expect(arrivalVisibility("earthHalo", 0)).toBe(1);
    expect(arrivalVisibility("homeSky", 0)).toBe(0);

    expect(arrivalVisibility("stars", 1)).toBe(1);
    expect(arrivalVisibility("homeSky", 1)).toBe(1);
    expect(arrivalVisibility("horizonHaze", 1)).toBe(1);
    expect(arrivalVisibility("earthGlobe", 1)).toBe(0);
    expect(arrivalVisibility("earthHalo", 1)).toBe(0);
  });

  it("grows the horizon haze as the camera comes down", () => {
    expect(arrivalVisibility("horizonHaze", 0)).toBe(0);
    expect(arrivalVisibility("horizonHaze", 0.6)).toBeGreaterThan(arrivalVisibility("horizonHaze", 0.4));
  });

  it("fades the Skyline in during the last part of the Arrival, matching homeSky", () => {
    expect(arrivalVisibility("skyline", 0)).toBe(0);
    expect(arrivalVisibility("skyline", 0.7)).toBe(0);
    expect(arrivalVisibility("skyline", 0.82)).toBeCloseTo(0.5, 5);
    expect(arrivalVisibility("skyline", 0.94)).toBe(1);
    expect(arrivalVisibility("skyline", 1)).toBe(1);
  });

  it("hides the parts of the later Waypoints", () => {
    for (const part of ["moon", "manilaMarker", "solarSystem", "milkyWay"] as const) {
      expect(arrivalVisibility(part, 0.5)).toBe(0);
    }
  });
});

describe("shouldPlayArrival", () => {
  const base = { hash: "", scrollScreens: 0, homeHoldEnd: 1 };

  it("plays when the Journey starts at the Hero", () => {
    expect(shouldPlayArrival(base)).toBe(true);
    expect(shouldPlayArrival({ ...base, hash: "#home" })).toBe(true);
    expect(shouldPlayArrival({ ...base, hash: "#" })).toBe(true);
  });

  it("does not play on a deep link", () => {
    expect(shouldPlayArrival({ ...base, hash: "#projects" })).toBe(false);
    expect(shouldPlayArrival({ ...base, hash: "#project-orbit" })).toBe(false);
  });

  it("does not play when the page is past the Hero Hold", () => {
    expect(shouldPlayArrival({ ...base, scrollScreens: 1.4 })).toBe(false);
  });
});

describe("activeArrival", () => {
  const timeline = buildTimeline({ projectCount: 3, astrophotoCount: 2 });
  const playing = startArrival({ status: "armed" }, 0);
  const atHero = { inAnchoredStretch: true, scrollScreens: 0 };

  it("owns the camera while it plays at the Hero Hold", () => {
    expect(activeArrival(playing, timeline, atHero, 1000)?.s).toBeCloseTo(1000 / ARRIVAL_MS, 6);
  });

  it("lets go after its end, away from the Hero Hold, and outside the live scene", () => {
    expect(activeArrival(playing, timeline, atHero, ARRIVAL_MS)).toBeNull();
    expect(activeArrival(playing, timeline, { inAnchoredStretch: true, scrollScreens: 3 }, 1000)).toBeNull();
    expect(activeArrival(playing, timeline, { inAnchoredStretch: false, scrollScreens: 0 }, 1000)).toBeNull();
    expect(activeArrival({ status: "off" }, timeline, atHero, 1000)).toBeNull();
  });
});

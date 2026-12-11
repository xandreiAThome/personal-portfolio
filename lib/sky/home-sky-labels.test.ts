import { describe, expect, it } from "vitest";
import { horizonAngles, horizonDirection } from "./coordinates";
import { buildHomeSkyLabels } from "./home-sky-labels";
import { sceneLayout, type SceneLayout } from "./layout";

function makeLayout(overrides: {
  sunAlt: number;
  moonAlt: number;
  planets: { name: SceneLayout["planets"][number]["name"]; alt: number; az?: number }[];
}): Pick<SceneLayout, "sun" | "moonSkyDirection" | "planets"> {
  return {
    sun: { position: [0, 0, 0], skyDirection: horizonDirection(overrides.sunAlt, 90) },
    moonSkyDirection: horizonDirection(overrides.moonAlt, 140),
    planets: overrides.planets.map(({ name, alt, az = 180 }) => ({
      name,
      position: [0, 0, 0],
      skyDirection: horizonDirection(alt, az),
      orbit: [],
    })),
  };
}

describe("buildHomeSkyLabels", () => {
  it("excludes Sun, Moon, and planets below 0° and keeps those at or above 0°", () => {
    const layout = makeLayout({
      sunAlt: -18,
      moonAlt: 0,
      planets: [
        { name: "Mercury", alt: -2.5 },
        { name: "Venus", alt: 1.2, az: 140 }, // Behind Makati's 3° towers: label still shows!
        { name: "Mars", alt: 34 },
        { name: "Jupiter", alt: -0.05 },
        { name: "Saturn", alt: 12 },
        { name: "Uranus", alt: 40 }, // Too faint for Home Sky markers.
      ],
    });

    const texts = buildHomeSkyLabels(layout).map((label) => label.text);

    expect(texts).not.toContain("Sun");
    expect(texts).not.toContain("Mercury");
    expect(texts).not.toContain("Jupiter");
    expect(texts).not.toContain("Uranus");

    expect(texts).toContain("Moon");
    expect(texts).toContain("Venus");
    expect(texts).toContain("Mars");
    expect(texts).toContain("Saturn");
    expect(texts).toEqual(expect.arrayContaining(["N", "E", "S", "W"]));
  });

  it("keeps cardinal labels at 1.5° above the horizon regardless of object altitudes", () => {
    const layout = makeLayout({
      sunAlt: -40,
      moonAlt: -20,
      planets: [
        { name: "Mercury", alt: -10 },
        { name: "Venus", alt: -15 },
      ],
    });

    const labels = buildHomeSkyLabels(layout);
    expect(labels.map((l) => l.text)).toEqual(["N", "E", "S", "W"]);
    for (const cardinal of labels) {
      expect(horizonAngles(cardinal.position).altitude).toBeCloseTo(1.5, 4);
    }
  });

  it("matches the true horizon altitudes of a real Manila night layout", () => {
    const layout = sceneLayout(new Date("2026-12-11T13:00:00Z")); // 21:00 Manila time
    const labels = buildHomeSkyLabels(layout);
    const skyLabels = labels.filter((l) => l.id.startsWith("sky-"));

    // At 21:00 in Manila the Sun is well below the horizon.
    expect(skyLabels.map((l) => l.text)).not.toContain("Sun");
    for (const label of skyLabels) {
      expect(horizonAngles(label.position).altitude).toBeGreaterThanOrEqual(0);
    }
  });
});

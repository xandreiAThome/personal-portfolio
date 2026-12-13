import { describe, expect, it } from "vitest";
import { buildControlledStops, flightTargetOf, entryId } from "@/features/journey/lib/step-scroll";
import { buildTimeline, sampleTimeline } from "@/features/journey/lib/timeline";
import { projectHashTarget } from "./project-hash";
import { projectSlug } from "@/features/journey/lib/project-hash";

const slugs = ["pyscribe", "cosmic-portfolio"];

describe("projectSlug", () => {
  it("is the slug of a known Project in a #project-<slug> hash", () => {
    expect(projectSlug("#project-pyscribe", slugs)).toBe("pyscribe");
  });

  it("is null for a hash that names no known Project", () => {
    expect(projectSlug("#project-unknown", slugs)).toBeNull();
    expect(projectSlug("#projects", slugs)).toBeNull();
    expect(projectSlug("#about", slugs)).toBeNull();
    expect(projectSlug("", slugs)).toBeNull();
  });

  it("is null for a malformed percent-encoded hash instead of throwing", () => {
    expect(projectSlug("#project-%E0", slugs)).toBeNull();
  });
});

describe("projectHashTarget", () => {
  const ordered = ["betterallen", "grain-disease-vision-model", "lscs-website"];
  const timeline = buildTimeline({ projectCount: ordered.length, astrophotoCount: 0 });

  it("resolves every Project hash to its index and routes vertical scroll to the Projects Intro Hold", () => {
    for (const viewportHeight of [900, 844, 777]) {
      const stops = buildControlledStops({ timeline, viewportHeight, maxScrollPx: 100_000 });
      ordered.forEach((slug, index) => {
        const target = projectHashTarget(`#project-${slug}`, ordered)!;
        expect(target).toEqual({ slug, index });
        const verticalTarget = flightTargetOf(entryId("projects", target.index));
        const stop = stops.find(({ id }) => id === verticalTarget)!;
        const sample = sampleTimeline(timeline, stop.targetPx / viewportHeight);
        expect(sample.span.id).toBe("hold-projects");
      });
    }
  });

  it("is null for a hash that names no known Project", () => {
    expect(projectHashTarget("#project-unknown", ordered)).toBeNull();
    expect(projectHashTarget("#about", ordered)).toBeNull();
  });
});

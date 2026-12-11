import { describe, expect, it } from "vitest";
import { WAYPOINTS } from "@/lib/journey/waypoints";
import {
  nextSectionHash,
  sectionHash,
  sectionIdFromHash,
  stopSectionId,
} from "./section-hash";

const slugs = ["pyscribe", "cosmic-portfolio"];

describe("sectionHash", () => {
  it("prefixes every WaypointId with #", () => {
    expect(sectionHash("home")).toBe("#home");
    expect(sectionHash("about")).toBe("#about");
    expect(sectionHash("projects")).toBe("#projects");
    expect(sectionHash("astrophotos")).toBe("#astrophotos");
    expect(sectionHash("contact")).toBe("#contact");
  });
});

describe("stopSectionId", () => {
  it("maps section stops to themselves", () => {
    expect(stopSectionId("home")).toBe("home");
    expect(stopSectionId("about")).toBe("about");
    expect(stopSectionId("projects")).toBe("projects");
    expect(stopSectionId("astrophotos")).toBe("astrophotos");
    expect(stopSectionId("contact")).toBe("contact");
  });

  it("maps the Skill Constellation Hold and inspected entries to their owning Section", () => {
    expect(stopSectionId("skills")).toBe("about");
    expect(stopSectionId("projects-0")).toBe("projects");
    expect(stopSectionId("projects-4")).toBe("projects");
    expect(stopSectionId("astrophotos-2")).toBe("astrophotos");
  });
});

describe("sectionIdFromHash", () => {
  it("resolves hashes for present Sections", () => {
    expect(sectionIdFromHash("#home", WAYPOINTS)).toBe("home");
    expect(sectionIdFromHash("#about", WAYPOINTS)).toBe("about");
    expect(sectionIdFromHash("#projects", WAYPOINTS)).toBe("projects");
    expect(sectionIdFromHash("#astrophotos", WAYPOINTS)).toBe("astrophotos");
    expect(sectionIdFromHash("#contact", WAYPOINTS)).toBe("contact");
  });

  it("returns null for hidden Sections, project hashes, empty, or malformed hashes", () => {
    const withoutAstrophotos = WAYPOINTS.filter((w) => w.sectionId !== "astrophotos");
    expect(sectionIdFromHash("#astrophotos", withoutAstrophotos)).toBeNull();
    expect(sectionIdFromHash("#project-pyscribe", WAYPOINTS)).toBeNull();
    expect(sectionIdFromHash("#unknown", WAYPOINTS)).toBeNull();
    expect(sectionIdFromHash("#", WAYPOINTS)).toBeNull();
    expect(sectionIdFromHash("", WAYPOINTS)).toBeNull();
    expect(sectionIdFromHash("#%E0", WAYPOINTS)).toBeNull();
  });
});

describe("nextSectionHash", () => {
  it("keeps a clean URL untouched while at home with no hash", () => {
    expect(nextSectionHash({ currentHash: "", sectionId: "home", projectSlugs: slugs })).toBeNull();
  });

  it("updates to #home when returning to home from another section so the old hash does not go stale", () => {
    expect(nextSectionHash({ currentHash: "#about", sectionId: "home", projectSlugs: slugs })).toBe("#home");
    expect(nextSectionHash({ currentHash: "#contact", sectionId: "home", projectSlugs: slugs })).toBe("#home");
  });

  it("updates when moving to any non-home section", () => {
    expect(nextSectionHash({ currentHash: "", sectionId: "about", projectSlugs: slugs })).toBe("#about");
    expect(nextSectionHash({ currentHash: "#home", sectionId: "about", projectSlugs: slugs })).toBe("#about");
    expect(nextSectionHash({ currentHash: "#about", sectionId: "projects", projectSlugs: slugs })).toBe("#projects");
    expect(nextSectionHash({ currentHash: "#projects", sectionId: "astrophotos", projectSlugs: slugs })).toBe("#astrophotos");
    expect(nextSectionHash({ currentHash: "#astrophotos", sectionId: "contact", projectSlugs: slugs })).toBe("#contact");
  });

  it("returns null when the current hash already matches the active section", () => {
    expect(nextSectionHash({ currentHash: "#home", sectionId: "home", projectSlugs: slugs })).toBeNull();
    expect(nextSectionHash({ currentHash: "#projects", sectionId: "projects", projectSlugs: slugs })).toBeNull();
  });

  it("preserves active #project-<slug> hashes for known Projects", () => {
    expect(nextSectionHash({ currentHash: "#project-pyscribe", sectionId: "home", projectSlugs: slugs })).toBeNull();
    expect(nextSectionHash({ currentHash: "#project-pyscribe", sectionId: "about", projectSlugs: slugs })).toBeNull();
    expect(nextSectionHash({ currentHash: "#project-pyscribe", sectionId: "projects", projectSlugs: slugs })).toBeNull();
  });

  it("replaces unknown or stale #project-<unknown> hashes when navigating to a section", () => {
    expect(nextSectionHash({ currentHash: "#project-unknown", sectionId: "about", projectSlugs: slugs })).toBe("#about");
    expect(nextSectionHash({ currentHash: "#project-unknown", sectionId: "home", projectSlugs: slugs })).toBe("#home");
  });
});

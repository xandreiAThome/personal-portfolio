import { describe, expect, it } from "vitest";
import { loadSection } from "@/features/content/lib";
import { FALLBACK_STAR_ICON, hasSkillIcon, skillIconFor } from "./skill-icons";

describe("skillIconFor", () => {
  it("provides a dedicated vector logo for every skill listed in content/sections/about.md", async () => {
    const about = await loadSection("about");

    expect(about.skills.length).toBeGreaterThan(0);
    for (const skill of about.skills) {
      expect(hasSkillIcon(skill), `missing icon for "${skill}"`).toBe(true);
      const icon = skillIconFor(skill);
      expect(icon.paths.length).toBeGreaterThan(0);
      expect(icon.viewBox[2]).toBeGreaterThan(0);
      expect(icon.viewBox[3]).toBeGreaterThan(0);
    }
  });

  it("matches names case-insensitively and falls back to a star asterism for unknown skills", () => {
    expect(skillIconFor("  REACT  ")).toEqual(skillIconFor("React"));
    expect(skillIconFor("nextjs")).toEqual(FALLBACK_STAR_ICON);
    expect(hasSkillIcon("Unknown Future Tool")).toBe(false);
    expect(skillIconFor("Unknown Future Tool")).toEqual(FALLBACK_STAR_ICON);
  });
});

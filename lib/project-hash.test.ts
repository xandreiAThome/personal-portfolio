import { describe, expect, it } from "vitest";
import { projectSlug } from "./project-hash";

const slugs = ["pyscribe", "cosmic-portfolio"];

describe("projectSlug", () => {
  it("is the slug of a known Project in a #project-<slug> hash", () => {
    expect(projectSlug("#project-pyscribe", slugs)).toBe("pyscribe");
  });

  it("is null for a hash that names no known Project", () => {
    expect(projectSlug("#project-unknown", slugs)).toBeNull();
    expect(projectSlug("#about", slugs)).toBeNull();
    expect(projectSlug("", slugs)).toBeNull();
  });

  it("is null for a malformed percent-encoded hash instead of throwing", () => {
    expect(projectSlug("#project-%E0", slugs)).toBeNull();
  });
});

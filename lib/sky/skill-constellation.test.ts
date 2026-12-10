import { describe, expect, it } from "vitest";
import { skillConstellation } from "./skill-constellation";

const skills = ["React", "Python", "Docker", "C", "Java", "PyTorch"];

describe("skillConstellation", () => {
  it("draws one star for each skill, the same every time", () => {
    const first = skillConstellation(skills);

    expect(first.stars.map((s) => s.name)).toEqual(skills);
    expect(skillConstellation(skills)).toEqual(first);
  });

  it("joins all the stars into one figure, with no loops", () => {
    const { stars, lines } = skillConstellation(skills);

    expect(lines).toHaveLength(stars.length - 1);
    // Every star is reachable from the first star along the lines.
    const reached = new Set([0]);
    for (let pass = 0; pass < stars.length; pass++) {
      for (const [a, b] of lines) {
        if (reached.has(a) || reached.has(b)) reached.add(a).add(b);
      }
    }
    expect(reached.size).toBe(stars.length);
  });
});

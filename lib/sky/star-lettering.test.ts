import { describe, expect, it } from "vitest";
import {
  GATHER,
  LETTERING,
  distanceToRings,
  gatherProgress,
  inkArea,
  insideRings,
  letterHaze,
  letterLinks,
  letterStarCount,
  letterStars,
  letterTint,
  linksDrawn,
  starSizeBoost,
  type LetterShape,
  type Ring,
} from "./star-lettering";

function square(x: number, y: number, side: number): Ring {
  return [
    [x, y],
    [x + side, y],
    [x + side, y + side],
    [x, y + side],
  ];
}

/** A 1 by 1 "O": a square with a 0.5 by 0.5 hole. */
const O: Ring[] = [square(0, 0, 1), square(0.25, 0.25, 0.5)];

const OPTIONS = { pxPerUnit: 60, fontSize: 1, gatherSpread: 2 };

describe("insideRings", () => {
  it("counts the hole of a letter as empty", () => {
    expect(insideRings(0.1, 0.1, O)).toBe(true);
    expect(insideRings(0.5, 0.5, O)).toBe(false);
    expect(insideRings(1.5, 0.5, O)).toBe(false);
  });
});

describe("distanceToRings", () => {
  it("gives the distance to the nearest outline", () => {
    expect(distanceToRings(0.1, 0.5, O)).toBeCloseTo(0.1);
    expect(distanceToRings(0.5, 0.5, O)).toBeCloseTo(0.25);
  });
});

describe("inkArea", () => {
  it("takes the holes away", () => {
    expect(inkArea(O)).toBeCloseTo(0.75);
  });
});

describe("letterStarCount", () => {
  it("follows the ink area on screen", () => {
    expect(letterStarCount(2000)).toBe(2000 * LETTERING.starsPerInkPx);
    expect(letterStarCount(4000)).toBe(4000 * LETTERING.starsPerInkPx);
  });

  it("never drops below the legibility floor", () => {
    expect(letterStarCount(10)).toBe(LETTERING.minStarsPerLetter);
  });
});

describe("starSizeBoost", () => {
  it("keeps the star size for a large title", () => {
    expect(starSizeBoost(80)).toBe(1);
  });

  it("makes the stars slightly larger for a small title, up to a limit", () => {
    expect(starSizeBoost(40)).toBeCloseTo(1.2);
    expect(starSizeBoost(10)).toBe(LETTERING.maxSizeBoost);
  });
});

describe("letterStars", () => {
  const letters: LetterShape[] = [
    { rings: O, style: 0, line: 0 },
    { rings: [square(2, 0, 1)], style: 1, line: 0 },
  ];
  const stars = letterStars(letters, OPTIONS);

  it("puts every ink and anchor star on the ink", () => {
    for (const star of stars.filter((s) => s.kind !== "fringe")) {
      expect(insideRings(star.x, star.y, letters[star.letter].rings)).toBe(true);
    }
  });

  it("puts the fringe stars just outside the outline", () => {
    const fringe = stars.filter((s) => s.kind === "fringe");
    expect(fringe.length).toBeGreaterThan(0);
    for (const star of fringe) {
      const { rings } = letters[star.letter];
      expect(insideRings(star.x, star.y, rings)).toBe(false);
      expect(distanceToRings(star.x, star.y, rings)).toBeLessThan(LETTERING.fringePx / OPTIONS.pxPerUnit);
    }
  });

  it("gives each letter one anchor star, its brightest and deepest star", () => {
    for (const letter of [0, 1]) {
      const own = stars.filter((s) => s.letter === letter);
      const anchors = own.filter((s) => s.kind === "anchor");
      expect(anchors).toHaveLength(1);
      const anchor = anchors[0];
      expect(Math.max(...own.map((s) => s.brightness))).toBe(anchor.brightness);
      const rings = letters[letter].rings;
      const deepest = Math.max(...own.filter((s) => s.kind === "ink").map((s) => distanceToRings(s.x, s.y, rings)));
      expect(distanceToRings(anchor.x, anchor.y, rings)).toBeCloseTo(deepest);
    }
  });

  it("keeps the style of each letter", () => {
    expect(stars.filter((s) => s.letter === 1).every((s) => s.style === 1)).toBe(true);
  });

  it("gives the same stars on every visit", () => {
    expect(letterStars(letters, OPTIONS)).toEqual(stars);
  });

  it("gives fewer stars to a title that is smaller on screen", () => {
    const big = letterStars(letters, { ...OPTIONS, pxPerUnit: 120 });
    expect(big.length).toBeGreaterThan(stars.length);
  });
});

describe("letterHaze", () => {
  it("is brighter for a small title, as its stars are larger", () => {
    const mean = (pxPerUnit: number) => {
      const blobs = letterHaze([{ rings: O, style: 0, line: 0 }], { ...OPTIONS, pxPerUnit });
      return blobs.reduce((sum, b) => sum + b.brightness, 0) / blobs.length;
    };
    expect(mean(30)).toBeGreaterThan(mean(120));
  });

  it("covers only the ink", () => {
    const blobs = letterHaze([{ rings: O, style: 0, line: 0 }], OPTIONS);
    expect(blobs.length).toBeGreaterThan(0);
    for (const blob of blobs) expect(insideRings(blob.x, blob.y, O)).toBe(true);
  });
});

describe("letterLinks", () => {
  it("joins neighboring letters on the same line, in reading order", () => {
    const letters: LetterShape[] = [
      { rings: [square(0, 0, 1)], style: 0, line: 0 },
      { rings: [square(2, 0, 1)], style: 0, line: 0 },
      { rings: [square(4, 0, 1)], style: 0, line: 0 },
      { rings: [square(0, -3, 1)], style: 1, line: 1 },
      { rings: [square(2, -3, 1)], style: 1, line: 1 },
    ];
    const links = letterLinks(letterStars(letters, OPTIONS), letters);
    expect(links).toHaveLength(3);
    expect(links[0].alongFrom).toBe(0);
    expect(links.at(-1)!.alongTo).toBe(1);
    // The last link is on line 1, below line 0.
    expect(links[2].from[1]).toBeLessThan(-1);
    expect(links[2].to[1]).toBeLessThan(-1);
  });
});

describe("the gather", () => {
  it("brings every star to its place before the links draw in", () => {
    expect(gatherProgress(GATHER.maxStarDelay + GATHER.flight, GATHER.maxStarDelay)).toBe(1);
    expect(GATHER.maxStarDelay + GATHER.flight).toBeLessThanOrEqual(GATHER.linksFrom);
  });

  it("finishes in under 1.5 seconds", () => {
    expect(GATHER.linksTo).toBeLessThan(1.5);
    expect(linksDrawn(GATHER.linksTo)).toBe(1);
    expect(linksDrawn(GATHER.linksFrom)).toBe(0);
  });

  it("has the words close to their places by 1 second", () => {
    expect(gatherProgress(1, GATHER.maxStarDelay)).toBeGreaterThan(0.9);
  });
});

describe("letterTint", () => {
  it("is cool blue-white for the italic words and warm white for the others", () => {
    const [r1, , b1] = letterTint(1, 0.5);
    const [r0, , b0] = letterTint(0, 0.5);
    expect(b1).toBeGreaterThan(r1);
    expect(r0).toBeGreaterThan(b0);
  });
});

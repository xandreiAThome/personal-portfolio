import { describe, expect, it } from "vitest";
import { plateNumber } from "./plate-number";

describe("plateNumber", () => {
  it("numbers the first item 01, with the prefix", () => {
    expect(plateNumber("Pl.", 0)).toBe("Pl. 01");
  });

  it("keeps two digits up to 99, and more after", () => {
    expect(plateNumber("Fig.", 11)).toBe("Fig. 12");
    expect(plateNumber("Fig.", 99)).toBe("Fig. 100");
  });
});

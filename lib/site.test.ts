import { describe, expect, it } from "vitest";
import { personJsonLd } from "./site";

describe("personJsonLd", () => {
  it("lists only web profiles in sameAs", () => {
    const person = JSON.parse(
      personJsonLd([
        "https://github.com/someone",
        "mailto:someone@example.com",
        "https://www.linkedin.com/in/someone/",
      ]),
    );
    expect(person["@type"]).toBe("Person");
    expect(person.sameAs).toEqual([
      "https://github.com/someone",
      "https://www.linkedin.com/in/someone/",
    ]);
  });

  it("cannot close the script tag", () => {
    const text = personJsonLd(["https://example.com/</script><script>alert(1)</script>"]);
    expect(text).not.toContain("<");
    expect(JSON.parse(text).sameAs[0]).toContain("</script>");
  });
});

import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadAstrophotos, loadProjects, loadSection } from "./index";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "content-"));
  await mkdir(path.join(root, "projects"));
  await mkdir(path.join(root, "sections"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function writeContent(file: string, text: string) {
  await writeFile(path.join(root, file), text);
}

describe("loadProjects", () => {
  it("loads a valid Project file with all its fields", async () => {
    await writeContent(
      "projects/pyscribe.md",
      `---
title: Pyscribe
summary: Scans prescriptions.
image: /showcase/pyscribe.png
tags: [Python, OCR]
link: https://example.com/pyscribe
private: true
order: 3
star: Sirius
---
Scans **antibiotic** prescriptions.
`,
    );

    const projects = await loadProjects(root);

    expect(projects).toEqual([
      {
        slug: "pyscribe",
        title: "Pyscribe",
        summary: "Scans prescriptions.",
        image: "/showcase/pyscribe.png",
        tags: ["Python", "OCR"],
        link: "https://example.com/pyscribe",
        private: true,
        order: 3,
        star: expect.objectContaining({ name: "Sirius", distance: expect.closeTo(8.6, 1) }),
        body: "<p>Scans <strong>antibiotic</strong> prescriptions.</p>",
      },
    ]);
  });

  it("loads a Project without a body, with an empty body", async () => {
    await writeContent(
      "projects/short.md",
      `---
title: Short
summary: Only a summary.
image: /showcase/short.png
tags: []
order: 1
---
`,
    );

    const [project] = await loadProjects(root);

    expect(project.body).toBe("");
  });

  it("fails on a `star` that is not a known nearby star, naming the file and the star", async () => {
    await writeContent(
      "projects/pyscribe.md",
      `---
title: Pyscribe
summary: s
image: /i.png
tags: []
order: 1
star: Vulcan
---
`,
    );

    const error = await loadProjects(root).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain(path.join(root, "projects/pyscribe.md"));
    expect((error as Error).message).toMatch(/\bstar\b/);
    expect((error as Error).message).toContain("Vulcan");
  });

  it("fails on two Projects with the same `star`, naming both files and the star", async () => {
    const project = (title: string, order: number, star: string) => `---
title: ${title}
summary: s
image: /i.png
tags: []
order: ${order}
star: ${star}
---
`;
    await writeContent("projects/one.md", project("One", 1, "Sirius"));
    await writeContent("projects/two.md", project("Two", 2, "sirius"));

    const error = await loadProjects(root).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain(path.join(root, "projects/one.md"));
    expect((error as Error).message).toContain(path.join(root, "projects/two.md"));
    expect((error as Error).message).toContain("Sirius");
  });

  it("fails on a file without a required field, naming the file and the field", async () => {
    await writeContent(
      "projects/untitled.md",
      `---
summary: No title here.
image: /showcase/x.png
tags: []
order: 1
---
Body.
`,
    );

    const error = await loadProjects(root).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain(path.join(root, "projects/untitled.md"));
    expect((error as Error).message).toMatch(/\btitle\b/);
  });

  it.each([
    "https://images.example.com/pyscribe.jpg",
    "//images.example.com/pyscribe.jpg",
    "showcase/pyscribe.jpg",
  ])("fails on a Project image %s that is not a path under public/", async (image) => {
    await writeContent(
      "projects/pyscribe.md",
      `---
title: Pyscribe
summary: s
image: ${image}
tags: []
order: 1
---
`,
    );

    const error = await loadProjects(root).catch((e: unknown) => e);

    expect((error as Error).message).toContain(path.join(root, "projects/pyscribe.md"));
    expect((error as Error).message).toMatch(/\bimage\b/);
  });

  it("returns Projects sorted by order, lowest first", async () => {
    const project = (title: string, order: number) => `---
title: ${title}
summary: s
image: /i.png
tags: []
order: ${order}
---
`;
    await writeContent("projects/a-third.md", project("Third", 30));
    await writeContent("projects/b-first.md", project("First", 1));
    await writeContent("projects/c-second.md", project("Second", 2));

    const projects = await loadProjects(root);

    expect(projects.map((p) => p.title)).toEqual(["First", "Second", "Third"]);
  });
});

describe("loadAstrophotos", () => {
  beforeEach(async () => {
    await mkdir(path.join(root, "astrophotos"));
  });

  it("loads a valid Astrophoto file with all its fields, and finds its object in the catalog", async () => {
    await writeContent(
      "astrophotos/orion.md",
      `---
object: M42
image: /astrophotos/orion.jpg
order: 1
date: 2026-01-05
location: Tagaytay
equipment: 80 mm refractor, ZWO ASI533MC, EQ6-R
exposure: 120 × 30 s
---
My **first** nebula.
`,
    );

    const astrophotos = await loadAstrophotos(root, { includeDrafts: false });

    expect(astrophotos).toEqual([
      {
        slug: "orion",
        object: "M42",
        image: "/astrophotos/orion.jpg",
        order: 1,
        date: "2026-01-05",
        location: "Tagaytay",
        equipment: "80 mm refractor, ZWO ASI533MC, EQ6-R",
        exposure: "120 × 30 s",
        draft: false,
        name: "Great Orion Nebula",
        bodyName: "Great Orion Nebula",
        target: expect.objectContaining({
          name: "NGC 1976",
          ra: expect.closeTo(83.8187, 3),
          dec: expect.closeTo(-5.3897, 3),
        }),
        body: "<p>My <strong>first</strong> nebula.</p>",
      },
    ]);
  });

  it("names an Astrophoto by its `title`, or else by its object's common name, or else by its catalog name", async () => {
    await writeContent(
      "astrophotos/core.md",
      "---\ntitle: Galactic Core\nobject: M8\nimage: /astrophotos/core.jpg\norder: 1\n---\n",
    );
    await writeContent(
      "astrophotos/pleiades.md",
      "---\nobject: M45\nimage: /astrophotos/pleiades.jpg\norder: 2\n---\n",
    );
    await writeContent(
      "astrophotos/ngc.md",
      "---\nobject: NGC 6531\nimage: /astrophotos/ngc.jpg\norder: 3\n---\n",
    );

    const astrophotos = await loadAstrophotos(root, { includeDrafts: false });

    expect(astrophotos.map(({ name }) => name)).toEqual(["Galactic Core", "Pleiades", "M21"]);
    expect(astrophotos.map(({ bodyName }) => bodyName)).toEqual(["Lagoon Nebula", "Pleiades", "M21"]);
    expect(astrophotos[0].target.commonName).toBe("Lagoon Nebula");
  });

  it("uses the photo's own `distance` in place of the object's distance", async () => {
    await writeContent(
      "astrophotos/core.md",
      `---
title: Galactic Core
object: M8
image: /astrophotos/core.jpg
order: 1
distance:
  label: Sgr A*
  lightYears: 26700
  parsecs: 8178
  cite: GRAVITY Collaboration 2019
  source: GRAVITY Collaboration 2019, A&A 625, L10
  url: https://arxiv.org/abs/1904.05721
---
`,
    );

    const [core] = await loadAstrophotos(root, { includeDrafts: false });

    expect(core.distance?.label).toBe("Sgr A*");
    expect(core.name).toBe("Galactic Core");
    expect(core.bodyName).toBe("Sgr A*");
    expect(core.target).toMatchObject({
      name: "NGC 6523",
      distance: {
        lightYears: 26700,
        parsecs: 8178,
        cite: "GRAVITY Collaboration 2019",
        url: "https://arxiv.org/abs/1904.05721",
      },
    });
  });

  it("fails on a `distance` without its citation", async () => {
    await writeContent(
      "astrophotos/core.md",
      "---\nobject: M8\nimage: /astrophotos/core.jpg\norder: 1\ndistance:\n  label: Sgr A*\n  lightYears: 26700\n---\n",
    );

    const error = await loadAstrophotos(root, { includeDrafts: false }).catch((e: unknown) => e);

    expect((error as Error).message).toContain("distance");
  });

  it("fails on an `object` that is not in the catalog, naming the file and the object", async () => {
    await writeContent(
      "astrophotos/vulcan.md",
      `---
object: NGC 99999
image: /astrophotos/vulcan.jpg
order: 1
---
`,
    );

    const error = await loadAstrophotos(root, { includeDrafts: false }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain(path.join(root, "astrophotos/vulcan.md"));
    expect((error as Error).message).toContain('field "object"');
    expect((error as Error).message).toContain("NGC 99999");
  });

  it("skips the owner's guide, README.md", async () => {
    await writeContent("astrophotos/README.md", "# How to add an Astrophoto\n");

    expect(await loadAstrophotos(root, { includeDrafts: true })).toEqual([]);
  });

  it("gives no Astrophotos when the folder does not exist", async () => {
    await rm(path.join(root, "astrophotos"), { recursive: true });

    expect(await loadAstrophotos(root, { includeDrafts: true })).toEqual([]);
  });

  describe("drafts", () => {
    beforeEach(async () => {
      await writeContent(
        "astrophotos/m31.md",
        "---\nobject: M31\nimage: /astrophotos/m31.jpg\norder: 2\ndraft: true\n---\n",
      );
      await writeContent(
        "astrophotos/m45.md",
        "---\nobject: M45\nimage: /astrophotos/m45.jpg\norder: 1\n---\n",
      );
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("are in the result of `next dev`", async () => {
      vi.stubEnv("NODE_ENV", "development");

      const astrophotos = await loadAstrophotos(root);

      expect(astrophotos.map((a) => a.slug)).toEqual(["m45", "m31"]);
    });

    it("are not in the result of a production build", async () => {
      vi.stubEnv("NODE_ENV", "production");

      const astrophotos = await loadAstrophotos(root);

      expect(astrophotos.map((a) => a.slug)).toEqual(["m45"]);
    });
  });

});

describe("loadSection", () => {
  it("loads a valid Section file with all its fields", async () => {
    await writeContent(
      "sections/contact.md",
      `---
heading: Let's Connect
socialLinks:
  - label: GitHub
    url: https://github.com/someone
    icon: FaGithub
---
Reach out via the *form*.
`,
    );

    const contact = await loadSection("contact", root);

    expect(contact).toEqual({
      heading: "Let's Connect",
      socialLinks: [{ label: "GitHub", url: "https://github.com/someone", icon: "FaGithub" }],
      body: "<p>Reach out via the <em>form</em>.</p>",
    });
  });

  it("fails on a Section file without a required field, naming the file and the field", async () => {
    await writeContent("sections/about.md", `---\nheading: About Me\nphoto: /me.jpg\n---\nHi.\n`);

    const error = await loadSection("about", root).catch((e: unknown) => e);

    expect((error as Error).message).toContain(path.join(root, "sections/about.md"));
    expect((error as Error).message).toMatch(/\bskills\b/);
  });
  it("fails on a social link with an icon the site does not know, naming the file and the field", async () => {
    await writeContent(
      "sections/contact.md",
      `---
heading: Let's Connect
socialLinks:
  - label: Myspace
    url: https://myspace.com/someone
    icon: FaMyspace
---
Hi.
`,
    );

    const error = await loadSection("contact", root).catch((e: unknown) => e);

    expect((error as Error).message).toContain(path.join(root, "sections/contact.md"));
    expect((error as Error).message).toContain("socialLinks.0.icon");
  });
});

describe("loadSection for Projects and Astrophotos", () => {
  it("loads the Intro eyebrow and the Explore button label", async () => {
    await writeContent(
      "sections/projects.md",
      `---
heading: Featured Projects
eyebrow: Showcase
exploreLabel: Explore projects
---
Some *work*.
`,
    );

    const projects = await loadSection("projects", root);

    expect(projects).toEqual({
      heading: "Featured Projects",
      eyebrow: "Showcase",
      exploreLabel: "Explore projects",
      body: "<p>Some <em>work</em>.</p>",
    });
  });

  it("fails on an Astrophotos Section file without the Explore button label, naming the field", async () => {
    await writeContent("sections/astrophotos.md", `---\nheading: Astrophotos\neyebrow: Deep sky\n---\nHi.\n`);

    const error = await loadSection("astrophotos", root).catch((e: unknown) => e);

    expect((error as Error).message).toContain(path.join(root, "sections/astrophotos.md"));
    expect((error as Error).message).toMatch(/\bexploreLabel\b/);
  });
});

describe("loadSection for the Hero", () => {
  it("splits the heading into plain runs and the *highlighted* words, in order", async () => {
    await writeContent(
      "sections/hero.md",
      `---
name: Someone
heading: Welcome to my *Digital* *Cosmos*
---
Tagline.
`,
    );

    const hero = await loadSection("hero", root);

    expect(hero.headingParts).toEqual([
      { text: "Welcome to my", highlight: false },
      { text: "Digital", highlight: true },
      { text: "Cosmos", highlight: true },
    ]);
  });
});

describe("loadSection for About", () => {
  it("splits the body into the intro (first paragraph) and the description (the rest)", async () => {
    await writeContent(
      "sections/about.md",
      `---
heading: About Me
photo: /me.jpg
skills: [React]
---

I am a *student*.

I build things.

I also take photos.
`,
    );

    const about = await loadSection("about", root);

    expect(about.intro).toBe("<p>I am a <em>student</em>.</p>");
    expect(about.description).toBe("<p>I build things.</p>\n<p>I also take photos.</p>");
  });
});

describe("the site's content directory", () => {
  it("has valid Section and Project files", async () => {
    const sections = await Promise.all(
      (["hero", "about", "projects", "astrophotos", "contact"] as const).map((name) =>
        loadSection(name),
      ),
    );
    const projects = await loadProjects();

    expect(sections.map((s) => s.heading)).toEqual([
      'print("Hello, universe")',
      "About me",
      "Projects",
      "Astrophotos",
      "Contact",
    ]);
    expect(projects.map((p) => p.title)).toEqual([
      "BetterAllen.org",
      "Grain Disease Vision Model",
      "La Salle Computer Society Website",
      "Navidrome Playlist MCP",
      "LSCS CMS",
      "LEAP Week 2025",
      "Trip Management System",
      "Distributed Enrollment",
    ]);
  });

  it("has valid Astrophoto files: three published photos", async () => {
    const all = await loadAstrophotos(undefined, { includeDrafts: true });
    const published = await loadAstrophotos(undefined, { includeDrafts: false });

    expect(all.map((a) => [a.name, a.object, a.draft])).toEqual([
      ["Galactic Core", "M8", false],
      ["Orion Constellation", "M42", false],
      ["Venus and Pleiades", "M45", false],
    ]);
    expect(published).toEqual(all);
    expect(all.map((a) => a.target.distance?.lightYears)).toEqual([26700, 1350, 444]);
    expect(all.map((a) => a.bodyName)).toEqual(["Sgr A*", "Great Orion Nebula", "Pleiades"]);
  });
});

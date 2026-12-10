import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadProjects, loadSection } from "./index";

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
      (["hero", "about", "projects", "contact"] as const).map((name) => loadSection(name)),
    );
    const projects = await loadProjects();

    expect(sections.map((s) => s.heading)).toEqual([
      "Welcome to my *Digital* *Cosmos*",
      "About Me",
      "Featured Projects",
      "Let's Connect",
    ]);
    expect(projects.map((p) => p.title)).toEqual([
      "BetterAllen.org",
      "Grain Disease Vision Model",
      "La Salle Computer Society Website",
      "Pyscribe",
      "LSCS CMS",
      "LEAP Week 2025",
      "Trip Management System",
    ]);
  });
});

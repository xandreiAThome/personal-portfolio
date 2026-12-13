import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import { findDeepSkyObject, type DeepSkyObject } from "@/features/sky/lib/deep-sky";
import { assignStars, findNearbyStar, type NearbyStar } from "@/features/sky/lib/stars";
import { headingParts, renderMarkdown, splitFirstBlock } from "./markdown";
import { SOCIAL_ICONS } from "./social-icons";

export type { HeadingPart } from "./markdown";

const CONTENT_ROOT = path.join(process.cwd(), "content");

const projectSchema = z.object({
  title: z.string(),
  summary: z.string(),
  // A path under public/, such as /showcase/grain.png. Not a URL.
  image: z
    .string()
    .regex(/^\/(?!\/)/, "must be a path under public/ that starts with /, not a URL"),
  tags: z.array(z.string()),
  link: z.string().optional(),
  private: z.boolean().default(false),
  order: z.number(),
  // The name of a real nearby star, from data/sky/nearby-stars.json.
  star: z
    .string()
    .refine((name) => findNearbyStar(name) !== undefined, {
      error: (issue) => `unknown nearby star "${issue.input}". See data/sky/nearby-stars.json for the names`,
    })
    .optional(),
});

export type Project = Omit<z.infer<typeof projectSchema>, "star"> & {
  slug: string;
  /** The real nearby star where the Project sits on the Journey. */
  star: NearbyStar;
  /** The full description, rendered to HTML. Empty when the file has no body. */
  body: string;
};

/** A date as text. YAML reads a bare date such as 2026-01-05 as a date, so turn it back into text. */
const dateText = z.union([
  z.string(),
  z.date().transform((date) => date.toISOString().slice(0, 10)),
]);

const astrophotoSchema = z.object({
  // The name of the photo, when the object's name does not fit it. For
  // example, a wide-field photo of the galactic core placed at M8.
  title: z.string().trim().min(1).optional(),
  // A catalog name from OpenNGC, such as M42 or NGC 7000.
  object: z.string().refine((name) => findDeepSkyObject(name) !== undefined, {
    error: (issue) =>
      `unknown object "${issue.input}". Use a catalog name such as M42 or NGC 7000. See data/sky/README.md`,
  }),
  // A path under public/astrophotos/, such as /astrophotos/m42.jpg.
  image: z
    .string()
    .regex(/^\/astrophotos\/[^/]/, "must be a path under public/astrophotos/, such as /astrophotos/m42.jpg"),
  // The photo's own distance, when the object's distance does not fit it. For
  // example, the galactic core photo placed at M8 uses the distance to Sgr A*.
  // It has a citation, like the rows of data/sky/deep-sky-distances.json.
  distance: z
    .object({
      label: z.string().trim().min(1),
      lightYears: z.number().positive(),
      parsecs: z.number().positive(),
      cite: z.string().trim().min(1),
      source: z.string().trim().min(1),
      url: z.url(),
    })
    .strict()
    .optional(),
  order: z.number(),
  date: dateText.optional(),
  location: z.string().optional(),
  equipment: z.string().optional(),
  exposure: z.string().optional(),
  draft: z.boolean().default(false),
});

export type Astrophoto = z.infer<typeof astrophotoSchema> & {
  slug: string;
  /**
   * The one name of the photo everywhere on the site: `title`, or else the
   * object's common name, or else its catalog name.
   */
  name: string;
  /**
   * The name of the body that the distance belongs to, shown next to the
   * distance: the `label` of the photo's own `distance`, or else the object's
   * common name, or else its catalog name. For example, "Sgr A*" for the
   * photo "Galactic Core".
   */
  bodyName: string;
  /**
   * The catalog entry of `object`: its sky position, and its distance if it
   * is known. The photo's own `distance`, if it has one, takes the place of
   * the catalog distance, so the whole site uses it.
   */
  target: DeepSkyObject;
  /** The owner's story about the capture, rendered to HTML. */
  body: string;
};

/** Thrown when a content file is not valid. */
export class ContentError extends Error {
  /** @param problems One line for each problem, starting with the field name. */
  constructor(files: readonly string[], problems: readonly string[]) {
    super(
      `Invalid content file ${files.join(" and ")}\n${problems.map((p) => `  - ${p}`).join("\n")}`,
    );
    this.name = "ContentError";
  }

  static fromZod(file: string, error: z.ZodError) {
    return new ContentError(
      [file],
      error.issues.map(
        (issue) => `field "${issue.path.join(".") || "(frontmatter)"}": ${issue.message}`,
      ),
    );
  }
}

async function loadFile<S extends z.ZodObject>(file: string, schema: S) {
  const { data, content } = matter(await readFile(file, "utf8"));
  const result = schema.safeParse(data);
  if (!result.success) throw ContentError.fromZod(file, result.error);
  return { fields: result.data, markdown: content, body: await renderMarkdown(content) };
}

/**
 * Defines one Section file: the schema of its frontmatter, and the extra
 * fields its component needs, derived from the frontmatter and the markdown
 * body.
 */
function defineSection<S extends z.ZodObject, Extra extends object>(
  schema: S,
  derive: (fields: z.infer<S>, markdown: string) => Extra | Promise<Extra>,
) {
  return { schema, derive };
}

const noExtras = () => ({});

/**
 * The Projects and Astrophotos Section files: the heading and the Intro
 * Plate's copy, the small label above the intro (`eyebrow`, such as
 * "Local Stellar Neighborhood") and the label of the button that flies to the first entry
 * (`exploreLabel`, such as "Start with the first project").
 */
const itemSectionFields = {
  heading: z.string(),
  eyebrow: z.string(),
  exploreLabel: z.string(),
};

const sections = {
  hero: defineSection(
    z.object({
      // Words between *asterisks* get the gradient highlight.
      heading: z.string(),
      name: z.string(),
      resumeUrl: z.string().optional(),
    }),
    (fields) => ({ headingParts: headingParts(fields.heading) }),
  ),
  about: defineSection(
    z.object({
      heading: z.string(),
      photo: z.string(),
      skills: z.array(z.string()),
    }),
    async (_fields, markdown) => {
      // The first paragraph is the intro, the rest is the description.
      const [intro, description] = splitFirstBlock(markdown);
      return {
        intro: await renderMarkdown(intro),
        description: await renderMarkdown(description),
      };
    },
  ),
  projects: defineSection(z.object(itemSectionFields), noExtras),
  astrophotos: defineSection(z.object(itemSectionFields), noExtras),
  contact: defineSection(
    z.object({
      heading: z.string(),
      socialLinks: z.array(
        z.object({ label: z.string(), url: z.string(), icon: z.enum(SOCIAL_ICONS) }),
      ),
    }),
    noExtras,
  ),
};

type Sections = typeof sections;

export type SectionName = keyof Sections;

export type Section<N extends SectionName> = z.infer<Sections[N]["schema"]> &
  Awaited<ReturnType<Sections[N]["derive"]>> & {
    /** The Section body, rendered to HTML. */
    body: string;
  };

/** Loads one Section file from `content/sections/`. */
export async function loadSection<N extends SectionName>(
  name: N,
  root = CONTENT_ROOT,
): Promise<Section<N>> {
  const file = path.join(root, "sections", `${name}.md`);
  const { schema, derive } = sections[name];
  const { fields, markdown, body } = await loadFile(file, schema);
  // TypeScript cannot tie `derive` to `fields`, or the result to `N`, across the union of Sections.
  const extras = await (derive as (fields: object, markdown: string) => object)(
    fields,
    markdown,
  );
  return { ...fields, ...extras, body } as unknown as Section<N>;
}

/**
 * Loads every Project in `content/projects/`, sorted by `order`, each with
 * its nearby star.
 */
export async function loadProjects(root = CONTENT_ROOT): Promise<Project[]> {
  const dir = path.join(root, "projects");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".md"));

  const loaded = await Promise.all(
    files.map(async (name) => {
      const file = path.join(dir, name);
      const { fields, body } = await loadFile(file, projectSchema);
      return { file, slug: path.basename(name, ".md"), fields, body };
    }),
  );
  checkUniqueStars(loaded);

  const stars = assignStars(loaded.map(({ fields }) => fields));
  const projects = loaded.map(({ slug, fields, body }, index) => ({
    slug,
    ...fields,
    star: stars[index],
    body,
  }));
  return projects.sort((a, b) => a.order - b.order);
}

/** Two Projects cannot sit at the same star. */
function checkUniqueStars(projects: readonly { file: string; fields: { star?: string } }[]) {
  const byStar = new Map<string, string>();
  for (const { file, fields } of projects) {
    if (fields.star === undefined) continue;
    const star = findNearbyStar(fields.star)!;
    const other = byStar.get(star.name);
    if (other) {
      throw new ContentError(
        [other, file],
        [`field "star": both files name the star "${star.name}". Give each Project its own star`],
      );
    }
    byStar.set(star.name, file);
  }
}

/**
 * Loads every Astrophoto in `content/astrophotos/`, sorted by `order`, each
 * with its catalog object. Drafts are left out, except in `next dev`. Every
 * file is checked, drafts too. `README.md` is the guide for the owner, not an
 * Astrophoto.
 */
export async function loadAstrophotos(
  root = CONTENT_ROOT,
  { includeDrafts = process.env.NODE_ENV === "development" } = {},
): Promise<Astrophoto[]> {
  const dir = path.join(root, "astrophotos");
  const files = (await readdirOrEmpty(dir)).filter(
    (name) => name.endsWith(".md") && name !== "README.md",
  );

  const astrophotos = await Promise.all(
    files.map(async (name) => {
      const { fields, body } = await loadFile(path.join(dir, name), astrophotoSchema);
      const catalogEntry = findDeepSkyObject(fields.object)!;
      const target = fields.distance ? { ...catalogEntry, distance: fields.distance } : catalogEntry;
      return {
        slug: path.basename(name, ".md"),
        ...fields,
        name: fields.title ?? catalogEntry.commonName ?? catalogEntry.label,
        bodyName: fields.distance?.label ?? catalogEntry.commonName ?? catalogEntry.label,
        target,
        body,
      };
    }),
  );
  return astrophotos
    .filter((astrophoto) => includeDrafts || !astrophoto.draft)
    .sort((a, b) => a.order - b.order);
}

/** The file names in a folder, or none if the folder does not exist. */
async function readdirOrEmpty(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

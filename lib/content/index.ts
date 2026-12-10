import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import { assignStars, findNearbyStar, type NearbyStar } from "@/lib/sky/stars";
import { headingParts, renderMarkdown, splitFirstBlock } from "./markdown";
import { SOCIAL_ICONS } from "./social-icons";

export type { HeadingPart } from "./markdown";

const CONTENT_ROOT = path.join(process.cwd(), "content");

const projectSchema = z.object({
  title: z.string(),
  summary: z.string(),
  // A path under public/, such as /showcase/pyscribe.jpg. Not a URL.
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
  /** The full description, rendered to HTML. */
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
  projects: defineSection(z.object({ heading: z.string() }), noExtras),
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
  // TypeScript cannot tie `derive` to `fields` across the union of Sections.
  const extras = await (derive as (fields: object, markdown: string) => object)(
    fields,
    markdown,
  );
  return { ...fields, ...extras, body } as Section<N>;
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

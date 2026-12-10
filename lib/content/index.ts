import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { z } from "zod";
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
  // Ticket 04 checks this against real star names.
  star: z.string().optional(),
});

export type Project = z.infer<typeof projectSchema> & {
  slug: string;
  /** The full description, rendered to HTML. */
  body: string;
};

/** Thrown when a content file does not match its schema. */
export class ContentError extends Error {
  constructor(file: string, error: z.ZodError) {
    const problems = error.issues.map(
      (issue) => `  - field "${issue.path.join(".") || "(frontmatter)"}": ${issue.message}`,
    );
    super(`Invalid content file ${file}\n${problems.join("\n")}`);
    this.name = "ContentError";
  }
}

async function loadFile<S extends z.ZodObject>(file: string, schema: S) {
  const { data, content } = matter(await readFile(file, "utf8"));
  const result = schema.safeParse(data);
  if (!result.success) throw new ContentError(file, result.error);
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

/** Loads every Project in `content/projects/`, sorted by `order`. */
export async function loadProjects(root = CONTENT_ROOT): Promise<Project[]> {
  const dir = path.join(root, "projects");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".md"));

  const projects = await Promise.all(
    files.map(async (name) => {
      const { fields, body } = await loadFile(path.join(dir, name), projectSchema);
      return { slug: path.basename(name, ".md"), ...fields, body };
    }),
  );
  return projects.sort((a, b) => a.order - b.order);
}

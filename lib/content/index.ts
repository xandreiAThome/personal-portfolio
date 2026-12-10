import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import { renderMarkdown } from "./markdown";

const CONTENT_ROOT = path.join(process.cwd(), "content");

const projectSchema = z.object({
  title: z.string(),
  summary: z.string(),
  image: z.string(),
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
  return { fields: result.data, body: await renderMarkdown(content) };
}

const sectionSchemas = {
  hero: z.object({
    heading: z.string(),
    name: z.string(),
    resumeUrl: z.string().optional(),
  }),
  about: z.object({
    heading: z.string(),
    photo: z.string(),
    skills: z.array(z.string()),
  }),
  projects: z.object({
    heading: z.string(),
  }),
  contact: z.object({
    heading: z.string(),
    socialLinks: z.array(
      z.object({ label: z.string(), url: z.string(), icon: z.string() }),
    ),
  }),
};

export type SectionName = keyof typeof sectionSchemas;

export type Section<N extends SectionName> = z.infer<(typeof sectionSchemas)[N]> & {
  /** The Section body, rendered to HTML. */
  body: string;
};

/** Loads one Section file from `content/sections/`. */
export async function loadSection<N extends SectionName>(
  name: N,
  root = CONTENT_ROOT,
): Promise<Section<N>> {
  const file = path.join(root, "sections", `${name}.md`);
  const { fields, body } = await loadFile(file, sectionSchemas[name]);
  return { ...fields, body } as Section<N>;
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

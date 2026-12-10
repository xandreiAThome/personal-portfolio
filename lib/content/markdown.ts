import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

const processor = unified().use(remarkParse).use(remarkRehype).use(rehypeStringify);

/** Renders a markdown body to an HTML string. Runs on the server only. */
export async function renderMarkdown(markdown: string): Promise<string> {
  return String(await processor.process(markdown.trim()));
}

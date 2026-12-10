import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

const parser = unified().use(remarkParse);
const processor = unified().use(remarkParse).use(remarkRehype).use(rehypeStringify);

/** Renders a markdown body to an HTML string. Runs on the server only. */
export async function renderMarkdown(markdown: string): Promise<string> {
  return String(await processor.process(markdown.trim()));
}

/**
 * Splits a markdown body after its first block (usually the first
 * paragraph). Returns the first block and the rest, both as markdown.
 */
export function splitFirstBlock(markdown: string): [first: string, rest: string] {
  const [firstBlock] = parser.parse(markdown).children;
  const end = firstBlock?.position?.end.offset ?? markdown.length;
  return [markdown.slice(0, end), markdown.slice(end)];
}

/** One run of a one-line heading: plain text, or a word to highlight. */
export interface HeadingPart {
  text: string;
  highlight: boolean;
}

interface MarkdownNode {
  type: string;
  value?: string;
  children?: MarkdownNode[];
}

function plainText(node: MarkdownNode): string {
  return node.value ?? node.children?.map(plainText).join("") ?? "";
}

/**
 * Splits a one-line heading into plain runs and highlighted runs. It reads
 * the heading as markdown, so `*word*` is highlighted here for the same
 * reason that it gets the accent color in a markdown body.
 */
export function headingParts(heading: string): HeadingPart[] {
  const [paragraph] = parser.parse(heading).children as MarkdownNode[];
  return (paragraph?.children ?? [])
    .map((node) => ({
      text: plainText(node).trim(),
      highlight: node.type === "emphasis",
    }))
    .filter((part) => part.text);
}

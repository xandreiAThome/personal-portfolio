import { cn } from "@/shared/lib/utils";

interface MarkdownProps {
  /** HTML that the content module rendered from an owner-written markdown body. */
  html: string;
  className?: string;
}

/**
 * Shows a rendered markdown body. In the body, `*text*` is set in the
 * italic display serif and `**text**` in full-strength ink, both on muted
 * body text. Links turn amber on hover.
 */
export function Markdown({ html, className }: MarkdownProps) {
  return (
    <div
      className={cn(
        "[&_em]:font-display [&_em]:text-[1.15em] [&_em]:italic [&_em]:text-foreground [&_strong]:font-medium [&_strong]:text-foreground",
        "[&_a]:underline [&_a]:decoration-hairline [&_a]:underline-offset-4 [&_a:hover]:text-accent",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

import { cn } from "@/lib/utils";

interface MarkdownProps {
  /** HTML that the content module rendered from an owner-written markdown body. */
  html: string;
  className?: string;
}

/**
 * Shows a rendered markdown body. In the body, `*text*` gets the primary
 * accent color and `**text**` gets the secondary accent color.
 */
export function Markdown({ html, className }: MarkdownProps) {
  return (
    <div
      className={cn(
        "[&_em]:not-italic [&_em]:text-primary-text [&_strong]:font-[inherit] [&_strong]:text-secondary-text",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

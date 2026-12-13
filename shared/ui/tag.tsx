import { cn } from "@/shared/lib/utils";

interface TagProps {
  label: string;
  className?: string;
}

/** A Project's tag, such as a language or a framework. */
export function Tag({ label, className }: TagProps) {
  return (
    <span
      className={cn(
        "data-label inline-block border border-hairline px-2 py-0.5 text-muted-foreground",
        className,
      )}
    >
      {label}
    </span>
  );
}

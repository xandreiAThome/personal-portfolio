import { cn } from "@/lib/utils";

interface TagProps {
  label: string;
  className?: string;
}

/** A Project's tag, such as a language or a framework. */
export function Tag({ label, className }: TagProps) {
  return (
    <span
      className={cn(
        "px-3 py-1.5 rounded-lg text-[10px] font-bold font-mono uppercase tracking-[0.2em] bg-primary/5 border border-primary/10 text-primary-text/90",
        className,
      )}
    >
      {label}
    </span>
  );
}

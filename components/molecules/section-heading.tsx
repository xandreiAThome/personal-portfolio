import { H2 } from "@/components/atoms/heading";
import { cn } from "@/lib/utils";

interface SectionHeadingProps {
  /** A short label above the heading, such as "Biography". */
  eyebrow: string;
  heading: string;
  align?: "center" | "left";
  className?: string;
}

/** The heading of a Section: a small mono label between hairlines, then the serif heading. */
export function SectionHeading({ eyebrow, heading, align = "center", className }: SectionHeadingProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-6",
        align === "center" ? "items-center text-center" : "items-start text-left",
        className,
      )}
    >
      <div className="flex items-center gap-3 text-muted-foreground">
        {align === "center" && <span className="h-px w-10 bg-hairline" aria-hidden="true" />}
        <span className="data-label">{eyebrow}</span>
        <span className="h-px w-10 bg-hairline" aria-hidden="true" />
      </div>
      <H2>{heading}</H2>
    </div>
  );
}

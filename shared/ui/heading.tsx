import { cn } from "@/shared/lib/utils";
import type { ReactNode } from "react";

interface HeadingProps {
  children: ReactNode;
  className?: string;
}

/** Display serif classes for the main Hero title (used on both `H1` and the visual pre-WebGL overlay). */
export const H1_CLASS =
  "font-display font-normal text-6xl md:text-8xl text-balance leading-[0.95] tracking-tight";

/** The page title, in the display serif. */
export function H1({ children, className }: HeadingProps) {
  return <h1 className={cn(H1_CLASS, className)}>{children}</h1>;
}

/** A Section heading, in the display serif. */
export function H2({ children, className }: HeadingProps) {
  return (
    <h2
      className={cn(
        "font-display font-normal text-5xl md:text-7xl text-balance leading-[0.95] tracking-tight",
        className,
      )}
    >
      {children}
    </h2>
  );
}

/** The title of a card or a panel, in the display serif. */
export function H3({ children, className }: HeadingProps) {
  return (
    <h3 className={cn("font-display font-normal text-3xl leading-tight tracking-tight", className)}>
      {children}
    </h3>
  );
}

import { cn } from "@/shared/lib/utils";

interface BrandMarkProps {
  className?: string;
}

/**
 * The astrolabe emblem from `app/icon.svg`, drawn without its square plate
 * and with an open arc cutout so the live 3D sky shows cleanly through the gap.
 * Decorative: pair with visible brand text.
 */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      viewBox="7 7 50 50"
      aria-hidden="true"
      focusable="false"
      className={cn("size-6 shrink-0", className)}
    >
      <circle
        cx="32"
        cy="32"
        r="23"
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.32}
        strokeWidth={2.2}
      />
      <path
        d="M34.67 41.31A14.5 14.5 0 1 0 22.69 29.33"
        fill="none"
        stroke="currentColor"
        strokeWidth={3.6}
        strokeLinecap="butt"
      />
      <circle cx="27" cy="37" r="6.2" className="fill-accent" />
    </svg>
  );
}

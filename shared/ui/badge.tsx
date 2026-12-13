import { cn } from "@/shared/lib/utils"

interface BadgeProps {
  label: string
  className?: string
}

/** A short status label in a hairline box, such as "Private". */
export function Badge({ label, className }: BadgeProps) {
  return (
    <span
      className={cn(
        "data-label inline-block border border-hairline bg-background/80 px-2 py-0.5 text-muted-foreground",
        className,
      )}
    >
      {label}
    </span>
  )
}

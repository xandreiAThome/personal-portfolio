"use client";

import { cn } from "@/shared/lib/utils";

interface NavLinkProps {
  href: string;
  label: string;
  active?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  className?: string;
}

export function NavLink({
  href,
  label,
  active = false,
  onClick,
  className,
}: NavLinkProps) {
  return (
    <a
      onClick={onClick}
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "data-label relative block py-1 cursor-pointer transition-colors duration-300 hover:text-accent",
        active ? "text-foreground" : "text-muted-foreground",
        className,
      )}
    >
      {/* The underline hugs the label even when the anchor fills its row (mobile menu). */}
      <span className="relative">
        {label}
        {active && <span className="absolute -bottom-1 left-0 h-px w-full bg-foreground" />}
      </span>
    </a>
  );
}

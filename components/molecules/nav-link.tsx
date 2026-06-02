"use client";

import { cn } from "@/lib/utils";

interface NavLinkProps {
  href: string;
  label: string;
  active?: boolean;
  onClick?: (e: React.MouseEvent) => void;
}

export function NavLink({
  href,
  label,
  active = false,
  onClick,
}: NavLinkProps) {
  return (
    <a
      onClick={onClick}
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative py-1 text-sm font-semibold tracking-tight transition-all duration-300 block cursor-pointer",
        "hover:text-primary-text text-foreground/60",
        active ? "text-primary-text" : "text-foreground/60",
      )}
    >
      {label}
      {active && (
        <span className="absolute -bottom-1 left-0 w-full h-0.5 bg-primary shadow-[0_0_12px_var(--primary)] rounded-full" />
      )}
    </a>
  );
}

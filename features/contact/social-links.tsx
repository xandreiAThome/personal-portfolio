"use client";

import type React from "react";
import { useSyncExternalStore } from "react";
import { ArrowUpRight } from "lucide-react";
import { CiLinkedin } from "react-icons/ci";
import { FaGithub } from "react-icons/fa";
import { MdOutlineEmail } from "react-icons/md";
import type { Section } from "@/features/content/lib";
import type { SocialIcon } from "@/features/content/lib/social-icons";
import { cn } from "@/shared/lib/utils";

const iconMap: Record<SocialIcon, React.ReactNode> = {
  FaGithub: <FaGithub />,
  CiLinkedin: <CiLinkedin />,
  MdOutlineEmail: <MdOutlineEmail />,
};

function subscribeToClock(onTick: () => void) {
  const timer = setInterval(onTick, 1000);
  return () => clearInterval(timer);
}

const getClockSeconds = () => Math.floor(Date.now() / 1000);
const getServerClockSeconds = () => null;

function formatManilaTime(seconds: number) {
  return new Date(seconds * 1000).toLocaleString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZone: "Asia/Manila",
  });
}

interface SocialLinksProps {
  links: Section<"contact">["socialLinks"];
  /**
   * "list": one link per row with hairlines between them (the stacked page).
   * "row": the links side by side on one line, at the foot of the contact card and the phone caption in the scene.
   */
  variant?: "list" | "row";
  className?: string;
}

/**
 * The owner's social links, then the location and the live Manila time.
 * Email links open in place; the others open in a new tab.
 */
export function SocialLinks({ links, variant = "list", className }: SocialLinksProps) {
  // null on the server and during hydration, so the clock renders only on the client
  const clockSeconds = useSyncExternalStore(subscribeToClock, getClockSeconds, getServerClockSeconds);
  const row = variant === "row";

  return (
    <div className={className}>
      {/* In the row, the hairline above the links sets them apart: the heading is for screen readers only. */}
      <h3
        className={cn(
          "data-label text-muted-foreground",
          row ? "sr-only" : "mb-2",
        )}
      >
        Orbital Links
      </h3>
      <ul className={cn("flex", row ? "flex-wrap gap-x-6 gap-y-1" : "flex-col border-t border-hairline")}>
        {links.map((link) => {
          const isMail = link.url.startsWith("mailto:");
          return (
            <li key={link.label}>
              <a
                href={link.url}
                target={isMail ? undefined : "_blank"}
                rel={isMail ? undefined : "noopener noreferrer"}
                className={cn(
                  "group flex items-center text-foreground transition-colors hover:text-accent focus-visible:text-accent focus-visible:outline-none",
                  row ? "gap-2 py-1.5" : "justify-between border-b border-hairline py-2.5",
                )}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className="text-muted-foreground transition-colors group-hover:text-accent group-focus-visible:text-accent"
                    aria-hidden="true"
                  >
                    {iconMap[link.icon]}
                  </span>
                  <span className="text-sm">
                    {link.label}
                    {!isMail && <span className="sr-only"> (opens in a new tab)</span>}
                  </span>
                </span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-accent group-focus-visible:text-accent"
                />
              </a>
            </li>
          );
        })}
      </ul>
      <p
        className={cn(
          "data-label text-muted-foreground",
          row ? "mt-1.5 text-[10px]" : "mt-3 leading-loose",
        )}
      >
        {clockSeconds !== null
          ? `${formatManilaTime(clockSeconds)} in Manila, Philippines`
          : "Manila, Philippines"}
      </p>
    </div>
  );
}

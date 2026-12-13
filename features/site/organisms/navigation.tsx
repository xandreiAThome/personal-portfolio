"use client";

import { useMemo } from "react";
import { motion } from "motion/react";
import { IoIosMenu } from "react-icons/io";
import { BrandMark } from "@/features/site/atoms/brand-mark";
import { NavLink } from "@/features/site/molecules/nav-link";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { REVEAL_TRANSITION } from "@/shared/lib/motion";
import type { WaypointId } from "@/features/journey/lib/waypoints";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

interface NavigationProps {
  /** False when the Astrophotos Section is hidden, because every Astrophoto is a draft. */
  showAstrophotos: boolean;
}

export function Navigation({ showAstrophotos }: NavigationProps) {
  const { waypoints, current, flyToSection } = useJourney();
  const activeId = waypoints[current]?.sectionId ?? "home";

  const navItems = useMemo(
    (): { id: WaypointId; href: string; label: string }[] => [
      { id: "home", href: "#home", label: "Home" },
      { id: "about", href: "#about", label: "About" },
      { id: "projects", href: "#projects", label: "Projects" },
      ...(showAstrophotos
        ? [{ id: "astrophotos" as const, href: "#astrophotos", label: "Astrophotos" }]
        : []),
      { id: "contact", href: "#contact", label: "Contact" },
    ],
    [showAstrophotos],
  );

  const handleNavigate = (
    e: React.MouseEvent<HTMLAnchorElement>,
    id: WaypointId,
  ) => {
    e.preventDefault();
    flyToSection(id);
  };

  return (
    <motion.nav
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={REVEAL_TRANSITION}
      className="pointer-events-auto fixed top-0 left-0 right-0 z-50 bg-transparent [text-shadow:0_1px_14px_rgb(5_6_12/0.95)]"
      aria-label="Main Navigation"
      data-arrival-chrome=""
    >
      <div className="max-w-7xl mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center text-foreground">
          <a
            href="#home"
            onClick={(e) => handleNavigate(e, "home")}
            className="inline-flex items-center gap-2.5 font-display text-2xl italic leading-none hover:text-accent transition-colors"
          >
            <BrandMark className="size-[22px] drop-shadow-[0_1px_10px_rgb(5_6_12/0.95)]" />
            <span>xandreiat.homes</span>
          </a>
        </div>

        {/* Nav Links */}
        <div className="sm:flex items-center gap-10 hidden">
          {navItems.map((item) => (
            <NavLink
              key={item.href}
              href={item.href}
              label={item.label}
              active={activeId === item.id}
              onClick={(e) =>
                handleNavigate(e as React.MouseEvent<HTMLAnchorElement>, item.id)
              }
            />
          ))}
        </div>

        <div className="sm:hidden block">
          <DropdownMenu>
            <DropdownMenuTrigger
              className="p-2 border border-hairline text-foreground cursor-pointer bg-background/40 backdrop-blur-[2px]"
              aria-label="Open main menu"
            >
              <IoIosMenu size={20} />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="bg-background border-hairline shadow-none min-w-48">
              {navItems.map((item) => (
                <DropdownMenuItem
                  className="p-0 focus:bg-secondary"
                  key={item.href}
                >
                  <NavLink
                    href={item.href}
                    label={item.label}
                    active={activeId === item.id}
                    className="w-full px-2 py-2.5"
                    onClick={(e) =>
                      handleNavigate(e as React.MouseEvent<HTMLAnchorElement>, item.id)
                    }
                  />
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </motion.nav>
  );
}

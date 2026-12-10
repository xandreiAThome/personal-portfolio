"use client";

import { NavLink } from "@/components/molecules/nav-link";
import { useState, useEffect, useMemo } from "react";
import { motion } from "motion/react";
import { clickScrollTo, REVEAL_TRANSITION } from "@/lib/motion";
import { IoIosMenu } from "react-icons/io";
import { useLenis } from "lenis/react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface NavigationProps {
  /** False when the Astrophotos Section is hidden, because every Astrophoto is a draft. */
  showAstrophotos: boolean;
}

export function Navigation({ showAstrophotos }: NavigationProps) {
  const [activeSection, setActiveSection] = useState("#home");
  const lenis = useLenis();

  const navItems = useMemo(
    () => [
      { href: "#home", label: "Home" },
      { href: "#about", label: "About" },
      { href: "#projects", label: "Projects" },
      ...(showAstrophotos ? [{ href: "#astrophotos", label: "Astrophotos" }] : []),
      { href: "#contact", label: "Contact" },
    ],
    [showAstrophotos],
  );

  const handleScroll = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
  ) => {
    e.preventDefault();
    const targetId = href.replace("#", "");
    const elem = document.getElementById(targetId);
    if (elem) {
      clickScrollTo(lenis, elem);
      // Update hash in URL without jumping
      window.history.pushState(null, "", href);
      setActiveSection(href);
    }
  };

  useEffect(() => {
    // Create intersection observer to track which section is in view
    const observerOptions = {
      root: null,
      rootMargin: "-50% 0px -50% 0px", // Trigger when section is in the middle of the viewport
      threshold: 0,
    };

    const observerCallback = (entries: IntersectionObserverEntry[]) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          setActiveSection(`#${entry.target.id}`);
        }
      });
    };

    const observer = new IntersectionObserver(
      observerCallback,
      observerOptions,
    );

    // Observe all sections
    navItems.forEach((item) => {
      const section = document.querySelector(item.href);
      if (section) {
        observer.observe(section);
      }
    });

    return () => {
      observer.disconnect();
    };
  }, [navItems]);

  return (
    <motion.nav
      initial={{ y: -30, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={REVEAL_TRANSITION}
      className="fixed top-0 left-0 right-0 z-50 border-b border-white/5 bg-background/60 backdrop-blur-2xl"
      aria-label="Main Navigation"
    >
      <div className="max-w-7xl mx-auto px-6 py-5 flex items-center justify-between">
        <div className="text-lg font-bold tracking-tighter text-foreground group cursor-pointer flex items-center gap-2">
          <span className="text-primary" aria-hidden="true">✦</span>
          <span>xandreiat.homes</span>
        </div>

        {/* Nav Links */}
        <div className="sm:flex items-center gap-10 hidden">
          {navItems.map((item) => (
            <NavLink
              key={item.href}
              href={item.href}
              label={item.label}
              active={activeSection === item.href}
              onClick={(e) =>
                handleScroll(
                  e as React.MouseEvent<HTMLAnchorElement>,
                  item.href,
                )
              }
            />
          ))}
        </div>

        <div className="sm:hidden block">
          <DropdownMenu>
            <DropdownMenuTrigger 
              className="p-2 rounded-lg bg-white/5 border border-white/10 text-foreground cursor-pointer"
              aria-label="Open main menu"
            >
              <IoIosMenu size={20} />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="bg-background/95 backdrop-blur-xl border-white/10 min-w-48">
              {navItems.map((item) => (
                <DropdownMenuItem
                  className="w-full focus:bg-white/10"
                  key={item.href}
                >
                  <NavLink
                    href={item.href}
                    label={item.label}
                    active={activeSection === item.href}
                    onClick={(e) =>
                      handleScroll(
                        e as React.MouseEvent<HTMLAnchorElement>,
                        item.href,
                      )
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

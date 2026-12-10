"use client";

import { useState } from "react";
import { H1 } from "@/components/atoms/heading";
import { Markdown } from "@/components/atoms/markdown";
import { HeroActions, ResumeDialog } from "@/components/molecules/hero-actions";
import { useJourney } from "@/components/organisms/journey-provider";
import type { Section } from "@/lib/content";
import { formatCoordinates, MANILA } from "@/lib/sky/place";
import { cn } from "@/lib/utils";

/**
 * The Hero's entrance: each part rises a little, one after the other. It is
 * CSS only and never hides the text, so the server HTML shows at once.
 */
const RISE = "motion-safe:animate-rise";
const riseDelay = (seconds: number) => ({ animationDelay: `${seconds}s` });

interface HeroSectionProps {
  hero: Section<"hero">;
}

export function HeroSection({ hero }: HeroSectionProps) {
  const [isResumeOpen, setIsResumeOpen] = useState(false);
  const { flyToSection } = useJourney();
  const parts = hero.headingParts;

  const handleExploreProjects = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    flyToSection("projects");
  };

  return (
    <section
      id="home"
      className="relative min-h-dvh flex flex-col items-center justify-center px-6 pt-32 pb-20"
    >
      <div className="relative z-30 mx-auto flex w-full max-w-5xl flex-col items-center text-center">
        <p
          style={riseDelay(0.15)}
          className={cn(RISE, "data-label mb-10 flex items-center gap-3 text-muted-foreground")}
        >
          <span className="h-px w-10 bg-hairline" aria-hidden="true" />
          {hero.name}
          <span className="h-px w-10 bg-hairline" aria-hidden="true" />
        </p>
        <H1 className="mb-10">
          {parts.map((part, i) => {
            const isLast = i === parts.length - 1;
            return (
              <span
                key={i}
                style={riseDelay(0.3 + i * 0.12)}
                className={cn(
                  RISE,
                  "inline-block",
                  part.highlight && "italic",
                  !isLast && "mr-[0.25em]",
                )}
              >
                {part.text}
              </span>
            );
          })}
        </H1>
        <div style={riseDelay(0.8)} className={RISE}>
          <Markdown
            html={hero.body}
            className="mx-auto mb-12 max-w-xl text-lg leading-relaxed text-muted-foreground"
          />
        </div>
        <div style={riseDelay(0.95)} className={RISE}>
          <HeroActions
            resumeUrl={hero.resumeUrl}
            resumeButtonId="view-resume-button"
            onExploreProjects={handleExploreProjects}
            onOpenResume={() => setIsResumeOpen(true)}
            buttonClassName="px-8 py-4"
          />
        </div>
        <ResumeDialog
          name={hero.name}
          resumeUrl={hero.resumeUrl}
          open={isResumeOpen}
          onOpenChange={setIsResumeOpen}
        />
      </div>
      <p
        style={riseDelay(1.1)}
        // Hidden on narrow screens, where the distance readout takes the bottom edge.
        className={cn(
          RISE,
          "data-label absolute bottom-8 left-1/2 -translate-x-1/2 whitespace-nowrap text-muted-foreground hidden lg:block",
        )}
      >
        Manila · {formatCoordinates(MANILA)}
      </p>
    </section>
  );
}

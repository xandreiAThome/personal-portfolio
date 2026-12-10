"use client";

import { useState } from "react";
import { H1 } from "@/components/atoms/heading";
import { Markdown } from "@/components/atoms/markdown";
import { FrameCorners } from "@/components/atoms/frame";
import { useJourney } from "@/components/organisms/journey-provider";
import { IoDownload } from "react-icons/io5";
import type { Section } from "@/lib/content";
import { formatCoordinates, MANILA } from "@/lib/sky/place";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * The Hero's entrance: each part rises a little, one after the other. It is
 * CSS only and never hides the text, so the server HTML shows at once.
 */
const RISE = "motion-safe:animate-rise";
const riseDelay = (seconds: number) => ({ animationDelay: `${seconds}s` });

/** The classes of the buttons that are warm white ink. */
const INK_BUTTON = "bg-foreground text-background hover:bg-foreground/80";

/** The classes of the two Hero buttons. */
const BUTTON =
  "data-label inline-flex items-center justify-center gap-2 px-8 py-4 transition-colors duration-300";

interface HeroSectionProps {
  hero: Section<"hero">;
}

export function HeroSection({ hero }: HeroSectionProps) {
  const [isResumeOpen, setIsResumeOpen] = useState(false);
  const { flyToSection } = useJourney();
  const parts = hero.headingParts;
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
        <div
          style={riseDelay(0.95)}
          className={cn(RISE, "flex flex-col sm:flex-row gap-4 justify-center")}
        >
          <a
            href="#projects"
            onClick={(e) => {
              e.preventDefault();
              flyToSection("projects");
            }}
            className={cn(BUTTON, INK_BUTTON)}
          >
            Explore Projects
          </a>
          {hero.resumeUrl && (
            <Dialog open={isResumeOpen} onOpenChange={setIsResumeOpen}>
              <button
                id="view-resume-button"
                onClick={() => setIsResumeOpen(true)}
                className={cn(
                  BUTTON,
                  "relative border border-hairline text-foreground hover:bg-foreground/10 cursor-pointer",
                )}
              >
                <FrameCorners />
                View Resume
              </button>

              <DialogContent className="min-w-full h-full bg-background p-0 overflow-hidden flex flex-col">
                <DialogHeader className="p-4 md:p-6 border-b border-hairline flex flex-row items-center justify-between sm:text-left pr-16">
                  <div className="flex flex-col gap-1">
                    <DialogTitle className="font-display text-3xl font-normal text-foreground text-left">
                      Curriculum Vitae
                    </DialogTitle>
                    <DialogDescription className="sr-only">
                      Embedded PDF viewer for {hero.name}&apos;s resume.
                    </DialogDescription>
                    <span className="data-label text-muted-foreground text-left">{hero.name}</span>
                  </div>
                  <a
                    id="download-resume-button"
                    href={hero.resumeUrl}
                    download
                    className={cn(BUTTON, INK_BUTTON, "mr-10 px-5 py-2.5")}
                  >
                    <IoDownload size={14} aria-hidden="true" />
                    <span>Download PDF</span>
                  </a>
                </DialogHeader>
                <div className="flex-1 w-full bg-background">
                  <iframe
                    src={`${hero.resumeUrl}#toolbar=0`}
                    className="w-full h-full border-none"
                    title="Resume PDF Viewer"
                  />
                </div>
              </DialogContent>
            </Dialog>
          )}
        </div>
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

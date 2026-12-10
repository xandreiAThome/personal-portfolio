"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { EASE_OUT, REVEAL_TRANSITION } from "@/lib/motion";
import { H1 } from "@/components/atoms/heading";
import { Markdown } from "@/components/atoms/markdown";
import { IoDownload } from "react-icons/io5";
import type { Section } from "@/lib/content";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const HIGHLIGHT_GLOWS = [
  "drop-shadow-[0_0_10px_rgba(255,0,255,0.3)]",
  "drop-shadow-[0_0_10px_rgba(0,255,255,0.3)]",
];

interface HeroSectionProps {
  hero: Section<"hero">;
}

export function HeroSection({ hero }: HeroSectionProps) {
  const [isResumeOpen, setIsResumeOpen] = useState(false);
  const parts = hero.headingParts;
  return (
    <section
      id="home"
      className="relative min-h-dvh flex items-center justify-center overflow-hidden"
    >
      <div className="relative z-30 min-h-screen text-center px-6 max-w-5xl mx-auto w-full">
        <div className="top-20 relative">
          <motion.div
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{
              type: "spring",
              stiffness: 100,
              damping: 18,
              delay: 0.15,
            }}
            className="mb-3 inline-block"
          >
            <div
              className="text-5xl text-primary animate-pulse rounded-full"
              aria-hidden="true"
            >
              ✦
            </div>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...REVEAL_TRANSITION, delay: 0.3 }}
            className="text-2xl text-white/90 font-bold mb-6 tracking-wider hero-name"
          >
            {hero.name}
          </motion.div>
          <H1 className="mb-12 font-medium text-white/80 w-full text-3xl md:text-4xl tracking-tighter">
            {parts.map((part, i) => {
              const transition = { ...REVEAL_TRANSITION, delay: 0.45 + i * 0.15 };
              const isLast = i === parts.length - 1;
              if (!part.highlight) {
                return (
                  <motion.span
                    key={i}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={transition}
                    className={cn("inline-block", !isLast && "mr-3")}
                  >
                    {part.text}
                  </motion.span>
                );
              }
              // The glows alternate across the highlighted words.
              const highlightIndex = parts.slice(0, i).filter((p) => p.highlight).length;
              const glow = HIGHLIGHT_GLOWS[highlightIndex % HIGHLIGHT_GLOWS.length];
              return (
                <motion.span
                  key={i}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={transition}
                  className={cn(
                    "word-animate inline-block font-bold text-4xl md:text-5xl bg-linear-to-r from-primary via-accent to-secondary bg-clip-text text-transparent hero-gradient filter",
                    glow,
                    !isLast && "mr-4",
                  )}
                >
                  {part.text}
                </motion.span>
              );
            })}
          </H1>
        </div>
        <div className="bottom-10 absolute left-0 right-0">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...REVEAL_TRANSITION, delay: 0.9 }}
          >
            <Markdown
              html={hero.body}
              className="text-base text-foreground/70 mb-12 max-w-xl mx-auto hero-subtitle font-medium leading-relaxed tracking-wide [&_em]:mx-1 [&_strong]:mx-1"
            />
          </motion.div>
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: EASE_OUT, delay: 1.05 }}
            className="flex flex-col sm:flex-row gap-6 justify-center hero-buttons px-8"
          >
            <a
              href="#projects"
              className="px-10 py-4 bg-primary text-white rounded-full hover:bg-primary/80 transition-all hover:scale-105 font-bold text-sm tracking-widest uppercase shadow-xl shadow-primary/30"
            >
              Explore Projects
            </a>
            {hero.resumeUrl && (
              <Dialog open={isResumeOpen} onOpenChange={setIsResumeOpen}>
                <button
                  id="view-resume-button"
                  onClick={() => setIsResumeOpen(true)}
                  className="px-10 py-4 border-2 border-white/10 text-white rounded-full hover:bg-white/5 transition-all hover:scale-105 font-bold text-sm tracking-widest uppercase cursor-pointer"
                >
                  View Resume
                </button>

                  <DialogContent className="min-w-full h-full bg-background/40 backdrop-blur-lg border-white/10 p-0 overflow-hidden flex flex-col shadow-[0_0_100px_-20px_rgba(139,92,246,0.3)]">
                    <DialogHeader className="p-4 md:p-6 border-b border-white/5 flex flex-row items-center justify-between sm:text-left pr-16">
                      <div className="flex flex-col gap-1">
                        <DialogTitle className="text-lg md:text-xl font-bold tracking-tight text-foreground text-left">
                          Curriculum Vitae
                        </DialogTitle>
                        <DialogDescription className="sr-only">
                          Embedded PDF viewer for {hero.name}&apos;s resume.
                        </DialogDescription>
                        <span className="text-[10px] text-foreground/40 font-mono uppercase tracking-widest text-left">
                          {hero.name}
                        </span>
                      </div>
                      <a
                        id="download-resume-button"
                        href={hero.resumeUrl}
                        download
                        className="inline-flex mr-10 items-center gap-2 px-5 py-2.5 bg-primary text-white rounded-full hover:bg-primary/80 transition-all hover:scale-105 font-bold text-[10px] md:text-xs tracking-widest uppercase shadow-lg shadow-primary/30"
                      >
                        <IoDownload size={14} />
                        <span>Download PDF</span>
                      </a>
                    </DialogHeader>
                    <div className="flex-1 w-full bg-[#0a0a0a]">
                      <iframe
                        src={`${hero.resumeUrl}#toolbar=0`}
                        className="w-full h-full border-none"
                        title="Resume PDF Viewer"
                      />
                    </div>
                  </DialogContent>
                </Dialog>
            )}
          </motion.div>
        </div>
      </div>
    </section>
  );
}

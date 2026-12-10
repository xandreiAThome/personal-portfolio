"use client";

import Image from "next/image";
import { FiExternalLink } from "react-icons/fi";
import { Markdown } from "@/components/atoms/markdown";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Project } from "@/lib/content";

interface ProjectPanelProps {
  /** The open Project, or null when the panel is closed. */
  project: Project | null;
  onClose: () => void;
}

/** A panel over the scene with a Project's full description and its link. */
export function ProjectPanel({ project, onClose }: ProjectPanelProps) {
  return (
    <Dialog open={project !== null} onOpenChange={(open) => !open && onClose()}>
      {project && (
        <DialogContent
          // Lenis smooths the page scroll. This lets the panel scroll natively.
          data-lenis-prevent
          className="sm:max-w-2xl max-h-[90dvh] overflow-y-auto p-0 gap-0 bg-background/85 backdrop-blur-xl border-white/10"
        >
          <div className="relative h-56 sm:h-72 w-full bg-muted">
            <Image
              src={project.image}
              alt=""
              fill
              sizes="(max-width: 672px) 100vw, 672px"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-linear-to-t from-background via-background/20 to-transparent" />
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <DialogHeader className="gap-3 text-left">
              <DialogTitle className="text-2xl sm:text-3xl font-bold tracking-tight">
                {project.title}
              </DialogTitle>
              <DialogDescription className="text-foreground/70 text-base">
                {project.summary}
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-wrap gap-2">
              {project.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-3 py-1.5 rounded-lg text-[10px] font-bold font-mono uppercase tracking-[0.2em] bg-primary/5 border border-primary/10 text-primary-text/90"
                >
                  {tag}
                </span>
              ))}
            </div>

            <Markdown
              html={project.body}
              className="space-y-4 text-foreground/80 leading-relaxed"
            />

            <div className="flex flex-wrap items-center gap-4 pt-2">
              {project.link && (
                <a
                  href={project.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-6 py-3 bg-primary text-white rounded-full hover:bg-primary/80 transition-all font-bold text-xs tracking-widest uppercase shadow-lg shadow-primary/30"
                >
                  Visit Project
                  <FiExternalLink aria-hidden="true" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              )}
              {project.private && (
                <span className="text-xs font-mono uppercase tracking-widest text-foreground/50">
                  Private code
                </span>
              )}
            </div>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}

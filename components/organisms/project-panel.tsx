"use client";

import Image from "next/image";
import { FiExternalLink } from "react-icons/fi";
import { Markdown } from "@/components/atoms/markdown";
import { FrameCorners } from "@/components/atoms/frame";
import { Tag } from "@/components/atoms/tag";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Project } from "@/lib/content";
import { lightYears } from "@/lib/sky/readout";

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
          className="flex max-h-[90dvh] flex-col gap-0 bg-background/95 p-0 sm:max-w-2xl"
        >
          <FrameCorners />
          {/* The content scrolls in an inner box: the corner ticks sit 1px outside the panel, so they would make it scroll sideways. */}
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            <div className="relative m-3 mb-0 h-56 sm:h-72 bg-muted">
              <Image
                src={project.image}
                alt=""
                fill
                sizes="(max-width: 672px) 100vw, 672px"
                className="object-cover"
              />
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              <DialogHeader className="gap-3 text-left">
                <p className="data-label text-muted-foreground">
                  {project.star.name} · {lightYears(project.star.distance)}
                </p>
                <DialogTitle className="font-display text-4xl sm:text-5xl font-normal leading-none tracking-tight">
                  {project.title}
                </DialogTitle>
                <DialogDescription className="text-muted-foreground text-base">
                  {project.summary}
                </DialogDescription>
              </DialogHeader>

              <div className="flex flex-wrap gap-2">
                {project.tags.map((tag) => (
                  <Tag key={tag} label={tag} />
                ))}
              </div>

              {project.body && (
                <Markdown
                  html={project.body}
                  className="space-y-4 text-muted-foreground leading-relaxed"
                />
              )}

              <div className="flex flex-wrap items-center gap-4 pt-2">
                {project.link && (
                  <a
                    href={project.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="data-label inline-flex items-center gap-2 px-6 py-3 bg-foreground text-background hover:bg-foreground/80 transition-colors"
                  >
                    Visit project
                    <FiExternalLink aria-hidden="true" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                )}
                {project.private && (
                  <span className="data-label text-muted-foreground">
                    Private code
                  </span>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      )}
    </Dialog>
  );
}

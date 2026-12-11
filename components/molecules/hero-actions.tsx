"use client";

import type React from "react";
import { IoDownload } from "react-icons/io5";
import { FrameCorners } from "@/components/atoms/frame";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Shared button base and primary ink styles for Hero CTA buttons and the Resume PDF download. */
const BUTTON_BASE =
  "data-label inline-flex items-center justify-center gap-2 transition-colors duration-300 cursor-pointer";
const INK_BUTTON = "bg-foreground text-background hover:bg-foreground/80";

interface HeroActionsProps {
  resumeUrl?: string;
  onExploreProjects: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  onOpenResume: () => void;
  /** Optional id for the View Resume button; set only on the active instance to keep IDs unique. */
  resumeButtonId?: string;
  /** Extra classes for the button wrapper container. */
  className?: string;
  /** Padding/sizing classes shared by both buttons. */
  buttonClassName?: string;
  /** Extra classes on the secondary View Resume button (e.g. translucent backing over the 3D scene). */
  resumeButtonClassName?: string;
}

/** Shared Explore Projects + View Resume actions used in both the static Hero and the live scene. */
export function HeroActions({
  resumeUrl,
  onExploreProjects,
  onOpenResume,
  resumeButtonId,
  className,
  buttonClassName = "px-6 py-3.5",
  resumeButtonClassName,
}: HeroActionsProps) {
  return (
    <div className={cn("flex flex-col sm:flex-row gap-4 justify-center", className)}>
      <a
        href="#projects"
        onClick={onExploreProjects}
        className={cn(BUTTON_BASE, INK_BUTTON, buttonClassName)}
      >
        See my projects
      </a>
      {resumeUrl && (
        <button
          id={resumeButtonId}
          type="button"
          onClick={onOpenResume}
          className={cn(
            BUTTON_BASE,
            "relative border border-hairline text-foreground hover:bg-foreground/10",
            buttonClassName,
            resumeButtonClassName,
          )}
        >
          <FrameCorners />
          View my resume
        </button>
      )}
    </div>
  );
}

interface ResumeDialogProps {
  name: string;
  resumeUrl?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Fullscreen modal PDF viewer for the owner's resume. */
export function ResumeDialog({ name, resumeUrl, open, onOpenChange }: ResumeDialogProps) {
  if (!resumeUrl) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="min-w-full h-full bg-background p-0 overflow-hidden flex flex-col">
        <DialogHeader className="p-4 md:p-6 border-b border-hairline flex flex-row items-center justify-between sm:text-left pr-16">
          <div className="flex flex-col gap-1">
            <DialogTitle className="font-display text-3xl font-normal text-foreground text-left">
              Curriculum Vitae
            </DialogTitle>
            <DialogDescription className="sr-only">
              Embedded PDF viewer for {name}&apos;s resume.
            </DialogDescription>
            <span className="data-label text-muted-foreground text-left">{name}</span>
          </div>
          <a
            id="download-resume-button"
            href={resumeUrl}
            download
            className={cn(BUTTON_BASE, INK_BUTTON, "mr-10 px-5 py-2.5")}
          >
            <IoDownload size={14} aria-hidden="true" />
            <span>Download PDF</span>
          </a>
        </DialogHeader>
        <div className="flex-1 w-full bg-background">
          <iframe
            src={`${resumeUrl}#toolbar=0`}
            className="w-full h-full border-none"
            title="Resume PDF Viewer"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useEffect, useState } from "react";
import { FrameCorners } from "@/shared/ui/frame";
import { Markdown } from "@/shared/ui/markdown";
import { ZoomableImage } from "@/features/astrophotos/molecules/zoomable-image";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import type { Astrophoto } from "@/features/content/lib";
import { astrophotoReadout, catalogNames } from "@/features/sky/lib/readout";
import { cn } from "@/shared/lib/utils";

interface AstrophotoViewerProps {
  /** The open Astrophoto, or null when the viewer is closed. */
  astrophoto: Astrophoto | null;
  onClose: () => void;
}

/**
 * The full-size image of an Astrophoto, which the visitor can zoom and pan,
 * with the capture details and the owner's story. In full screen the image
 * fills the screen without the details: the browser's own full screen where
 * the browser has one (not iPhone Safari), or the whole page otherwise.
 */
export function AstrophotoViewer({ astrophoto, onClose }: AstrophotoViewerProps) {
  const [fullscreen, setFullscreen] = useState(false);

  // Leaving the browser's full screen, for example with Esc, also leaves the full-screen view.
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFullscreen(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const changeFullscreen = (next: boolean) => {
    setFullscreen(next);
    if (next && document.fullscreenEnabled && !document.fullscreenElement) {
      // Refused, for example in a frame: the view still fills the page.
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (!next && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  };

  const close = () => {
    changeFullscreen(false);
    onClose();
  };

  return (
    <Dialog open={astrophoto !== null} onOpenChange={(open) => !open && close()}>
      {astrophoto && (
        <DialogContent
          // Lenis smooths the page scroll. This lets the details scroll natively.
          data-lenis-prevent
          className={cn(
            "flex flex-col gap-0 overflow-hidden bg-background/95 p-0 lg:flex-row",
            fullscreen
              ? "h-dvh w-screen max-w-none border-0 sm:max-w-none"
              : "h-[92dvh] w-[96vw] max-w-[96vw] sm:max-w-[min(96vw,1600px)]",
          )}
        >
          {!fullscreen && <FrameCorners />}
          <ZoomableImage
            src={astrophoto.image}
            alt={`${astrophoto.name}, photographed by the owner`}
            fullscreen={fullscreen}
            onFullscreenChange={changeFullscreen}
            className="min-h-[45dvh] flex-1 bg-black"
          />
          {/* Hidden, not removed, in full screen: the dialog keeps its title for screen readers. */}
          <AstrophotoDetails astrophoto={astrophoto} className={fullscreen ? "hidden" : undefined} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function AstrophotoDetails({ astrophoto, className }: { astrophoto: Astrophoto; className?: string }) {
  const { target } = astrophoto;
  const [label, catalogName] = catalogNames(target);
  const details = [
    ["Object", catalogName ? `${label} (${catalogName})` : label],
    ["Date", astrophoto.date],
    ["Location", astrophoto.location],
    ["Equipment", astrophoto.equipment],
    ["Exposure", astrophoto.exposure],
  ].filter((detail): detail is [string, string] => detail[1] !== undefined);

  return (
    <aside
      className={cn(
        "max-h-[45dvh] shrink-0 space-y-6 overflow-y-auto border-t border-hairline p-6 lg:max-h-none lg:w-96 lg:border-t-0 lg:border-l",
        className,
      )}
    >
      <DialogHeader className="gap-2 pr-10 text-left">
        <DialogTitle className="font-display text-4xl font-normal leading-none tracking-tight">
          {astrophoto.name}
        </DialogTitle>
        <DialogDescription className="data-label text-muted-foreground">
          {astrophotoReadout(astrophoto)}
        </DialogDescription>
      </DialogHeader>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 border-y border-hairline py-4 text-sm">
        {details.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="data-label pt-0.5 text-muted-foreground">
              {term}
            </dt>
            <dd className="text-[13px] tabular-nums text-foreground">{value}</dd>
          </div>
        ))}
      </dl>

      <Markdown html={astrophoto.body} className="space-y-4 text-muted-foreground leading-relaxed" />
    </aside>
  );
}

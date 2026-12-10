"use client";

import { Markdown } from "@/components/atoms/markdown";
import { ZoomableImage } from "@/components/molecules/zoomable-image";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Astrophoto } from "@/lib/content";
import { deepSkyReadout } from "@/lib/sky/readout";

interface AstrophotoViewerProps {
  /** The open Astrophoto, or null when the viewer is closed. */
  astrophoto: Astrophoto | null;
  onClose: () => void;
}

/**
 * The full-size image of an Astrophoto, which the visitor can zoom and pan,
 * with the capture details and the owner's story.
 */
export function AstrophotoViewer({ astrophoto, onClose }: AstrophotoViewerProps) {
  return (
    <Dialog open={astrophoto !== null} onOpenChange={(open) => !open && onClose()}>
      {astrophoto && (
        <DialogContent
          // Lenis smooths the page scroll. This lets the details scroll natively.
          data-lenis-prevent
          className="flex h-[92dvh] w-[96vw] max-w-[96vw] flex-col gap-0 overflow-hidden border-white/10 bg-background/90 p-0 backdrop-blur-xl sm:max-w-[min(96vw,1600px)] lg:flex-row"
        >
          <ZoomableImage
            src={astrophoto.image}
            alt={`${astrophoto.target.label}, photographed by the owner`}
            className="min-h-[45dvh] flex-1 bg-black"
          />
          <AstrophotoDetails astrophoto={astrophoto} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function AstrophotoDetails({ astrophoto }: { astrophoto: Astrophoto }) {
  const { target } = astrophoto;
  const details = [
    ["Object", target.label === target.name ? target.name : `${target.label} (${target.name})`],
    ["Date", astrophoto.date],
    ["Location", astrophoto.location],
    ["Equipment", astrophoto.equipment],
    ["Exposure", astrophoto.exposure],
  ].filter((detail): detail is [string, string] => detail[1] !== undefined);

  return (
    <aside className="max-h-[45dvh] shrink-0 space-y-6 overflow-y-auto border-t border-white/10 p-6 lg:max-h-none lg:w-96 lg:border-t-0 lg:border-l">
      <DialogHeader className="gap-2 pr-10 text-left">
        <DialogTitle className="text-2xl font-bold tracking-tight">
          {target.commonName ?? target.label}
        </DialogTitle>
        <DialogDescription className="font-mono text-xs uppercase tracking-widest text-foreground/60">
          {deepSkyReadout(target.label, target.distance?.lightYears)}
        </DialogDescription>
      </DialogHeader>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {details.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="font-mono text-xs uppercase tracking-widest text-foreground/50 pt-0.5">
              {term}
            </dt>
            <dd className="text-foreground/85">{value}</dd>
          </div>
        ))}
      </dl>

      <Markdown html={astrophoto.body} className="space-y-4 text-foreground/80 leading-relaxed" />
    </aside>
  );
}

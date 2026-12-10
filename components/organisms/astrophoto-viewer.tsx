"use client";

import { FrameCorners } from "@/components/atoms/frame";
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
import { catalogNames, deepSkyReadout } from "@/lib/sky/readout";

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
          className="flex h-[92dvh] w-[96vw] max-w-[96vw] flex-col gap-0 overflow-hidden bg-background/95 p-0 sm:max-w-[min(96vw,1600px)] lg:flex-row"
        >
          <FrameCorners />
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
  const [label, catalogName] = catalogNames(target);
  const details = [
    ["Object", catalogName ? `${label} (${catalogName})` : label],
    ["Date", astrophoto.date],
    ["Location", astrophoto.location],
    ["Equipment", astrophoto.equipment],
    ["Exposure", astrophoto.exposure],
  ].filter((detail): detail is [string, string] => detail[1] !== undefined);

  return (
    <aside className="max-h-[45dvh] shrink-0 space-y-6 overflow-y-auto border-t border-hairline p-6 lg:max-h-none lg:w-96 lg:border-t-0 lg:border-l">
      <DialogHeader className="gap-2 pr-10 text-left">
        <DialogTitle className="font-display text-4xl font-normal leading-none tracking-tight">
          {target.commonName ?? target.label}
        </DialogTitle>
        <DialogDescription className="data-label text-muted-foreground">
          {deepSkyReadout(target)}
        </DialogDescription>
      </DialogHeader>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 border-y border-hairline py-4 text-sm">
        {details.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="data-label pt-0.5 text-muted-foreground">
              {term}
            </dt>
            <dd className="font-mono text-[13px] tabular-nums text-foreground">{value}</dd>
          </div>
        ))}
      </dl>

      <Markdown html={astrophoto.body} className="space-y-4 text-muted-foreground leading-relaxed" />
    </aside>
  );
}

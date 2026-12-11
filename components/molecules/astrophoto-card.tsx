import Image from "next/image";
import { Maximize2 } from "lucide-react";
import { ActionCue } from "@/components/atoms/action-cue";
import { H3 } from "@/components/atoms/heading";
import { FrameCorners, FrameLabel } from "@/components/atoms/frame";
import { cn } from "@/lib/utils";

/** The words on an Astrophoto's action bar: a click opens the full-size photo. */
export const VIEW_PHOTO_LABEL = "View full photo";

interface AstrophotoCardProps {
  /** The label strip of the frame, such as "Fig. 01 · M42 · NGC 1976". */
  figure: string;
  /** The name of the photo, such as "Orion Nebula". */
  name: string;
  /** The object and its distance, such as "M42 · 1,350 light-years". */
  readout: string;
  image: string;
  date?: string;
  /** Opens the viewer. */
  onOpen: () => void;
  className?: string;
}

/** One Astrophoto in the stacked fallback, as a figure plate. A click opens the full-size image. */
export function AstrophotoCard({
  figure,
  name,
  readout,
  image,
  date,
  onOpen,
  className,
}: AstrophotoCardProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className={cn(
        "group group/frame relative block w-full border border-hairline bg-card backdrop-blur-sm text-left transition-colors duration-500 cursor-pointer hover:border-tick focus-visible:border-tick",
        className,
      )}
    >
      <FrameCorners interactive />
      <FrameLabel>{figure}</FrameLabel>
      <div className="relative m-3 mb-0 aspect-[3/2] overflow-hidden bg-muted">
        <Image
          src={image}
          alt=""
          fill
          sizes="(max-width: 768px) 100vw, 768px"
          className="object-cover transition-[scale] duration-500 motion-safe:group-hover:scale-[1.03] motion-safe:group-focus-visible:scale-[1.03]"
        />
      </div>
      <div className="p-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <H3>{name}</H3>
            <p className="data-label mt-1 text-muted-foreground">{readout}</p>
          </div>
          {date && <p className="data-label text-muted-foreground">{date}</p>}
        </div>
        <ActionCue label={VIEW_PHOTO_LABEL} icon={Maximize2} className="mt-6" />
      </div>
    </button>
  );
}

import Image from "next/image";
import { H3 } from "@/components/atoms/heading";
import { FrameCorners, FrameLabel } from "@/components/atoms/frame";
import { cn } from "@/lib/utils";

interface AstrophotoCardProps {
  /** The label strip of the frame, such as "Fig. 01 · M42 · NGC 1976". */
  figure: string;
  /** The object's name, such as "M42". */
  label: string;
  /** The object's common name, such as "Orion Nebula". */
  commonName: string | null;
  /** The object and its distance, such as "M42 · 1,350 light-years". */
  readout: string;
  image: string;
  date?: string;
  /** True for the Astrophoto in the middle of the screen, which the camera looks at. */
  active: boolean;
  /** Opens the viewer. */
  onOpen: () => void;
  className?: string;
}

/** One Astrophoto in the list, as a figure plate. A click opens the full-size image. */
export function AstrophotoCard({
  figure,
  label,
  commonName,
  readout,
  image,
  date,
  active,
  onOpen,
  className,
}: AstrophotoCardProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className={cn(
        "group relative block w-full border bg-card backdrop-blur-sm text-left transition-colors duration-500 cursor-pointer hover:border-tick",
        active ? "border-tick" : "border-hairline",
        className,
      )}
    >
      <FrameCorners />
      <FrameLabel>{figure}</FrameLabel>
      <div className="relative m-3 mb-0 aspect-[3/2] overflow-hidden bg-muted">
        <Image src={image} alt="" fill sizes="(max-width: 768px) 100vw, 768px" className="object-cover" />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 p-6">
        <div>
          <H3 className="transition-colors group-hover:text-accent">{commonName ?? label}</H3>
          <p className="data-label mt-1 text-muted-foreground">{readout}</p>
        </div>
        {date && <p className="data-label text-muted-foreground">{date}</p>}
      </div>
    </button>
  );
}

import Image from "next/image";
import { H3 } from "@/components/atoms/heading";
import { cn } from "@/lib/utils";

interface AstrophotoCardProps {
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

/** One Astrophoto in the list. A click opens the full-size image. */
export function AstrophotoCard({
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
        "group relative block w-full overflow-hidden rounded-3xl border bg-card/40 text-left backdrop-blur-xl transition-all duration-700 cursor-pointer",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
        active ? "border-primary/50 shadow-[0_0_50px_-12px_rgba(255,0,255,0.25)]" : "border-white/10",
        className,
      )}
    >
      <div className="relative aspect-[3/2] overflow-hidden bg-muted">
        <Image
          src={image}
          alt=""
          fill
          sizes="(max-width: 768px) 100vw, 768px"
          className="object-cover transition-transform duration-1000 ease-in-out group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-linear-to-t from-background/90 via-transparent to-transparent" />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 p-6">
        <div>
          <H3 className="text-xl font-bold tracking-tight group-hover:text-primary-text transition-colors">
            {commonName ?? label}
          </H3>
          <p className="mt-1 font-mono text-[11px] uppercase tracking-widest text-foreground/50">
            {readout}
          </p>
        </div>
        {date && <p className="font-mono text-[11px] text-foreground/50">{date}</p>}
      </div>
    </button>
  );
}

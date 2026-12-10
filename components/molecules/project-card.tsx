import { cn } from "@/lib/utils";
import Image from "next/image";
import { H3 } from "@/components/atoms/heading";
import { Paragraph } from "@/components/atoms/text";
import { Badge } from "@/components/atoms/badge";
import { Tag } from "@/components/atoms/tag";
import { PROJECT_CARD_SCROLL_MARGIN } from "@/lib/project-hash";

interface ProjectCardProps {
  /** The element id, which is also the URL hash that opens the Project panel. */
  id: string;
  title: string;
  summary: string;
  image: string;
  tags: string[];
  isPrivate?: boolean;
  /** The Project's nearby star and its distance, such as "Sirius · 8.6 light-years". */
  star: string;
  /** Opens the Project panel. */
  onOpen: () => void;
  className?: string;
}

export function ProjectCard({
  id,
  title,
  summary,
  image,
  tags,
  isPrivate,
  star,
  onOpen,
  className,
}: ProjectCardProps) {
  return (
    <a
      id={id}
      href={`#${id}`}
      onClick={(event) => {
        event.preventDefault();
        onOpen();
      }}
      aria-haspopup="dialog"
      className={cn(
        "group relative rounded-3xl overflow-hidden bg-card/40 backdrop-blur-xl border border-white/10 flex flex-col h-full",
        "hover:border-primary/50 hover:shadow-[0_0_50px_-12px_rgba(255,0,255,0.2)] transition-all duration-700",
        "hover:-translate-y-3 cursor-pointer",
        className,
      )}
      style={{ scrollMarginTop: PROJECT_CARD_SCROLL_MARGIN }}
    >
      {/* Subtle Glow Overlay */}
      <div className="absolute inset-0 bg-linear-to-tr from-primary/20 via-transparent to-secondary/10 opacity-0 group-hover:opacity-100 transition-opacity duration-700" />

      {/* Project Image */}
      <div className="relative h-60 overflow-hidden bg-muted shrink-0">
        <Image
          src={image || "/placeholder.svg"}
          alt=""
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-1000 ease-in-out"
        />
        <div className="absolute inset-0 bg-linear-to-t from-background/95 via-background/10 to-transparent" />

        {isPrivate && (
          <div className="absolute top-5 right-5">
            <Badge
              label="Private"
              variant="secondary"
              className="text-[10px] uppercase tracking-widest bg-black/60 backdrop-blur-md border border-white/10 text-primary-text font-bold"
            />
          </div>
        )}
      </div>

      {/* Project Info */}
      <div className="p-8 relative z-10 flex flex-col grow">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-2 h-2 rounded-full bg-primary animate-pulse shadow-[0_0_10px_var(--primary)]" />
          <H3 className="text-lg font-bold group-hover:text-primary-text transition-colors tracking-tight leading-none">
            {title}
          </H3>
        </div>
        <p className="mb-4 pl-5 font-mono text-[11px] uppercase tracking-widest text-foreground/50">
          {star}
        </p>
        <Paragraph className="text-foreground/70 mb-8 text-sm leading-relaxed line-clamp-4">
          {summary}
        </Paragraph>

        {/* Tags */}
        <div className="flex flex-wrap gap-2 mt-auto">
          {tags.map((tag) => (
            <Tag
              key={tag}
              label={tag}
              className="group-hover:text-primary-text transition-colors"
            />
          ))}
        </div>
      </div>
    </a>
  );
}

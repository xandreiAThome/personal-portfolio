import { cn } from "@/shared/lib/utils";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { ActionCue } from "@/features/journey/atoms/action-cue";
import { H3 } from "@/shared/ui/heading";
import { Badge } from "@/shared/ui/badge";
import { FrameCorners, FrameLabel } from "@/shared/ui/frame";
import { Tag } from "@/shared/ui/tag";
import { PROJECT_CARD_SCROLL_MARGIN } from "@/features/projects/lib/project-hash";

/** The words on a Project's action bar: a click opens its panel. */
export const OPEN_PROJECT_LABEL = "See project details";

interface ProjectCardProps {
  /** The element id, which is also the URL hash that opens the Project panel. */
  id: string;
  /** The plate number on the frame, such as "Pl. 01". */
  plate: string;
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

/** A Project as a plate in a star atlas: a hairline frame with the star on its label strip. */
export function ProjectCard({
  id,
  plate,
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
        "group group/frame relative flex h-full flex-col border border-hairline bg-card backdrop-blur-sm cursor-pointer",
        "transition-colors duration-500 hover:border-tick focus-visible:border-tick",
        className,
      )}
      style={{ scrollMarginTop: PROJECT_CARD_SCROLL_MARGIN }}
    >
      <FrameCorners interactive />
      <FrameLabel>{plate}</FrameLabel>

      <div className="relative m-3 mb-0 h-52 shrink-0 overflow-hidden bg-muted">
        <Image
          src={image || "/placeholder.svg"}
          alt=""
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          className="object-cover opacity-90 transition-[opacity,scale] duration-500 group-hover:opacity-100 group-focus-visible:opacity-100 motion-safe:group-hover:scale-[1.03] motion-safe:group-focus-visible:scale-[1.03]"
        />
        {isPrivate && (
          <div className="absolute top-3 right-3">
            <Badge label="Private" />
          </div>
        )}
      </div>

      <div className="flex grow flex-col p-6">
        <H3 className="mb-2">{title}</H3>
        <p className="data-label mb-4 text-muted-foreground">{star}</p>
        <p className="mb-8 line-clamp-4 text-sm leading-relaxed text-muted-foreground">{summary}</p>
        <div className="mt-auto flex flex-wrap gap-2">
          {tags.map((tag) => (
            <Tag key={tag} label={tag} />
          ))}
        </div>
        <ActionCue label={OPEN_PROJECT_LABEL} icon={ArrowRight} className="mt-6 self-start" />
      </div>
    </a>
  );
}

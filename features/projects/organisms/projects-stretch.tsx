"use client";

import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useLenis } from "lenis/react";
import { ArrowRight } from "lucide-react";
import { ActionCue } from "@/features/journey/atoms/action-cue";
import { Badge } from "@/shared/ui/badge";
import { FrameLabel } from "@/shared/ui/frame";
import { Markdown } from "@/shared/ui/markdown";
import { Tag } from "@/shared/ui/tag";
import { OPEN_PROJECT_LABEL, ProjectCard } from "@/features/projects/molecules/project-card";
import { SectionHeading } from "@/shared/ui/section-heading";
import { EntryPlate } from "@/features/journey/organisms/entry-plate";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { ProjectPanel } from "./project-panel";
import { SectionIntroHold } from "@/features/journey/organisms/section-intro-hold";
import type { Project, Section } from "@/features/content/lib";
import {
  projectContentLayout,
  projectsIntroAnchors,
  type ItemAnchors,
} from "@/features/journey/lib/anchors";
import { plateNumber } from "@/features/journey/lib/plate-number";
import {
  PROJECT_CARD_SCROLL_MARGIN,
  projectHashTarget,
  projectId,
  useProjectHash,
} from "@/features/projects/lib/project-hash";
import { projectSlug } from "@/features/journey/lib/project-hash";
import { lightYears } from "@/features/sky/lib/readout";
import { useIsMobile } from "@/shared/lib/browser-support";

interface ProjectsStretchProps {
  section: Section<"projects">;
  /** The Projects, sorted by `order`. */
  projects: Project[];
}

/**
 * The Projects among the nearby stars.
 *
 * - Live scene: a single vertical Intro Hold overlooking the nearby-stars shell
 *   with a framed Intro Plate (copy, Explore CTA, and clickable index with
 *   linked 3D sky hover). Entering a Project flies cross-axis to its real star,
 *   showing its Plate on desktop or bottom caption on phones. All Projects stay
 *   in the HTML DOM in reading order.
 * - Static fallback (no WebGL or accessible mode): the Projects stacked in
 *   reading order over the static image.
 *
 * A click on a Project opens its panel and sets `#project-<slug>`. A visit
 * that starts at `#project-<slug>` flies to that star first, then opens the panel.
 */
export function ProjectsStretch({ section, projects }: ProjectsStretchProps) {
  const { sceneMode, sceneReady, timeline, layout, enterEntry } = useJourney();
  const lenis = useLenis();
  const slugs = useMemo(() => projects.map((p) => p.slug), [projects]);
  const { openSlug, open, close } = useProjectHash(slugs);
  const isMobile = useIsMobile();
  // The Project of a visit that starts at `#project-<slug>`. Its panel stays shut
  // until the camera has flown to its star.
  const [arrivingSlug, setArrivingSlug] = useState(() =>
    typeof window === "undefined" ? null : projectSlug(window.location.hash, slugs),
  );
  const openProject =
    openSlug !== null && openSlug !== arrivingSlug
      ? (projects.find((p) => p.slug === openSlug) ?? null)
      : null;

  const introAnchor = useMemo(() => (layout ? projectsIntroAnchors(layout) : null), [layout]);
  const anchors = useMemo(
    () => (layout ? projectContentLayout(layout, projects.map((p) => p.star)) : null),
    [layout, projects],
  );
  const indexItems = useMemo(
    () =>
      projects.map((project, index) => ({
        key: project.slug,
        number: String(index + 1).padStart(2, "0"),
        title: project.title,
        meta: project.star.name,
      })),
    [projects],
  );

  // A visit that starts at `#project-<slug>`: fly to that Project's star, then open its panel.
  const deepLinkStarted = useRef(false);
  useEffect(() => {
    if (deepLinkStarted.current || !lenis || sceneMode === "pending") return;
    if (sceneMode === "live" && !sceneReady) return;
    deepLinkStarted.current = true;
    const target = projectHashTarget(window.location.hash, slugs);
    if (!target) return;
    const arrive = () => {
      setArrivingSlug(null);
      open(target.slug);
    };
    if (sceneMode === "static") {
      const card = document.getElementById(projectId(target.slug));
      if (card) lenis.scrollTo(card, { offset: -PROJECT_CARD_SCROLL_MARGIN, immediate: true });
      requestAnimationFrame(arrive);
      return;
    }
    enterEntry({ section: "projects", index: target.index }, { onArrive: arrive });
  }, [lenis, sceneMode, sceneReady, slugs, enterEntry, open]);

  // Opens a Project's full description, which the visitor asked for: no deep-link arrival waits.
  const openDescription = (slug: string) => {
    setArrivingSlug(null);
    open(slug);
  };

  // Hold the page still while the panel is open.
  useEffect(() => {
    if (!lenis || !openProject) return;
    lenis.stop();
    return () => lenis.start();
  }, [lenis, openProject]);

  const panel = <ProjectPanel project={openProject} onClose={close} />;

  if (sceneMode === "static") {
    return (
      <div className="relative z-[25] pointer-events-auto">
        <section id="projects" className="relative px-6 py-32">
          <div className="mx-auto max-w-3xl">
            <SectionHeading eyebrow={section.eyebrow} heading={section.heading} className="mb-8" />
            <Markdown
              html={section.body}
              className="mx-auto mb-16 max-w-2xl text-center text-lg leading-relaxed text-muted-foreground md:text-xl"
            />
            <ol className="flex flex-col gap-10">
              {projects.map((project, index) => (
                <li key={project.slug}>
                  <ProjectCard
                    id={projectId(project.slug)}
                    plate={plateNumber("Pl.", index)}
                    title={project.title}
                    summary={project.summary}
                    image={project.image}
                    tags={project.tags}
                    isPrivate={project.private}
                    star={`${project.star.name} · ${lightYears(project.star.distance)}`}
                    onOpen={() => openDescription(project.slug)}
                  />
                </li>
              ))}
            </ol>
          </div>
          {panel}
        </section>
      </div>
    );
  }

  const skillsEnd = timeline.holdById("hold-skills")!.end;
  const projectsHold = timeline.holdOf("projects")!;
  // Up to the end of the Projects Intro Hold, where `AstrophotosStretch` takes over. Without
  // Astrophotos, on through the Flight to the Milky Way, where `ContactStretch` takes over.
  const stretchEnd = timeline.holdOf("astrophotos")
    ? projectsHold.end
    : timeline.holdOf("contact")!.start;

  return (
    <div
      className="relative pointer-events-none"
      style={{ height: `${(stretchEnd - skillsEnd) * 100}dvh` }}
    >
      <section
        id="projects"
        aria-labelledby="projects-heading"
        className="pointer-events-none absolute inset-x-0"
        style={{
          top: `${(projectsHold.start - skillsEnd) * 100}dvh`,
          height: `${(projectsHold.end - projectsHold.start) * 100}dvh`,
        }}
      >
        <h2 id="projects-heading" className="sr-only">
          {section.heading}
        </h2>
        <SectionIntroHold
          waypoint="projects"
          eyebrow={section.eyebrow}
          countLabel={`${String(projects.length).padStart(2, "0")} ${projects.length === 1 ? "Project" : "Projects"}`}
          body={section.body}
          ctaLabel={section.exploreLabel}
          items={indexItems}
          anchors={sceneReady ? introAnchor : null}
          isMobile={isMobile}
          onEnter={(index) => enterEntry({ section: "projects", index })}
        />
        <ol>
          {projects.map((project, index) => (
            <ProjectHold
              key={project.slug}
              project={project}
              index={index}
              total={projects.length}
              anchors={sceneReady && anchors ? anchors[index] : null}
              isMobile={isMobile}
              onOpen={() => openDescription(project.slug)}
            />
          ))}
        </ol>
      </section>
      {panel}
    </div>
  );
}

interface ProjectHoldProps {
  project: Project;
  index: number;
  total: number;
  /** The Project's 3D anchors, or `null` before the live scene is ready. */
  anchors: ItemAnchors | null;
  isMobile: boolean;
  onOpen: () => void;
}

/** One Project at its star: a Plate on wide screens, the bottom caption on phones. */
function ProjectHold({ project, index, total, anchors, isMobile, onOpen }: ProjectHoldProps) {
  const titleId = `project-title-${project.slug}`;
  const handleOpen = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    onOpen();
  };
  const plate = plateNumber("Pl.", index);
  const starText = `${project.star.name} · ${lightYears(project.star.distance)}`;
  const link = {
    href: `#${projectId(project.slug)}`,
    "aria-haspopup": "dialog" as const,
    "aria-labelledby": titleId,
    onClick: handleOpen,
  };

  return (
    <EntryPlate
      waypoint="projects"
      index={index}
      id={`project-${project.slug}`}
      title={project.title}
      titleId={titleId}
      anchors={anchors}
      isMobile={isMobile}
      plateClassName="w-[360px] bg-background/75 p-0 text-left"
      plate={
        <a {...link} className="group block px-6 py-4">
          <FrameLabel className="bg-background/90 text-[10px]">
            {plate} / {String(total).padStart(2, "0")}
          </FrameLabel>
          <p className="data-label mb-3 text-[10px] text-accent">{starText}</p>
          <div className="relative mb-4 h-40 overflow-hidden bg-muted">
            <Image
              src={project.image}
              alt=""
              fill
              sizes="360px"
              className="object-cover opacity-90 transition-[opacity,scale] duration-500 group-hover:opacity-100 group-focus-visible:opacity-100 motion-safe:group-hover:scale-[1.03] motion-safe:group-focus-visible:scale-[1.03]"
            />
            {project.private && (
              <div className="absolute right-2 top-2">
                <Badge label="Private" />
              </div>
            )}
          </div>
          <p className="mb-4 text-sm leading-relaxed text-foreground/90">{project.summary}</p>
          <div className="flex flex-wrap gap-1.5">
            {project.tags.map((tag) => (
              <Tag key={tag} label={tag} className="text-[10px]" />
            ))}
          </div>
          <ActionCue label={OPEN_PROJECT_LABEL} icon={ArrowRight} className="mt-4" />
        </a>
      }
      caption={
        <a {...link} className="group block">
          <p className="data-label mb-2 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
            <span>{plate}</span>
            <span className="text-accent">{starText}</span>
          </p>
          <div className="mb-2 flex gap-3">
            <div className="relative h-16 w-24 shrink-0 overflow-hidden bg-muted">
              <Image src={project.image} alt="" fill sizes="96px" className="object-cover" />
            </div>
            <p className="text-[12.5px] leading-snug text-foreground/90">{project.summary}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {project.private && <Badge label="Private" className="text-[10px]" />}
            {project.tags.map((tag) => (
              <Tag key={tag} label={tag} className="text-[10px]" />
            ))}
          </div>
          <ActionCue label={OPEN_PROJECT_LABEL} icon={ArrowRight} block className="mt-3 py-2.5 text-[13px]" />
        </a>
      }
    />
  );
}

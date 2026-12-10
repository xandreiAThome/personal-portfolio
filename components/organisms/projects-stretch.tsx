"use client";

import type React from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useLenis } from "lenis/react";
import { Badge } from "@/components/atoms/badge";
import { FrameCorners, FrameLabel } from "@/components/atoms/frame";
import { Markdown } from "@/components/atoms/markdown";
import { Tag } from "@/components/atoms/tag";
import { ProjectCard } from "@/components/molecules/project-card";
import { SectionHeading } from "@/components/molecules/section-heading";
import { useJourney } from "@/components/organisms/journey-provider";
import { ProjectPanel } from "@/components/organisms/project-panel";
import { Plate, usePlateStage } from "@/components/organisms/scene/plate-stage";
import type { Project, Section } from "@/lib/content";
import { projectContentLayout, type ProjectAnchors } from "@/lib/journey/anchors";
import { projectPlateState } from "@/lib/journey/plate";
import { projectStopId } from "@/lib/journey/step-scroll";
import { sampleTimeline } from "@/lib/journey/timeline";
import { plateNumber } from "@/lib/plate-number";
import {
  PROJECT_CARD_SCROLL_MARGIN,
  projectHashTarget,
  projectId,
  projectSlug,
  useProjectHash,
} from "@/lib/project-hash";
import { lightYears } from "@/lib/sky/readout";
import { cn } from "@/lib/utils";

interface ProjectsStretchProps {
  section: Section<"projects">;
  /** The Projects, sorted by `order`. */
  projects: Project[];
}

/**
 * The Projects among the nearby stars.
 *
 * - Live scene: one Hold per Project at its real star, in `order`. On wide
 *   screens each Project's image, tags and summary sit on a Plate beside its
 *   star; on phones (`< 768px`) they show in the fixed bottom caption area,
 *   joined to the star by a leader line. The 3D titles live in the scene
 *   (`ProjectHeadings` in journey-scene.tsx); the same titles stay here as
 *   visually hidden headings, in reading order.
 * - Static fallback (no WebGL or accessible mode): the Projects stacked in
 *   reading order over the static image.
 *
 * A click on a Project opens its panel and sets `#project-<slug>`. A visit
 * that starts at `#project-<slug>` flies to that star first, then opens the panel.
 */
export function ProjectsStretch({ section, projects }: ProjectsStretchProps) {
  const { sceneMode, sceneReady, timeline, layout, anchoredEnd, flyToStop } = useJourney();
  const lenis = useLenis();
  const slugs = useMemo(() => projects.map((p) => p.slug), [projects]);
  const { openSlug, open, close } = useProjectHash(slugs);
  const isMobile = useIsMobile();
  // The Project of a visit that starts at `#project-<slug>`. Its panel stays shut
  // until the camera has flown to its star. Read from the browser on the first
  // client render: during hydration `openSlug` still holds the server value.
  const [arrivingSlug, setArrivingSlug] = useState(() =>
    typeof window === "undefined" ? null : projectSlug(window.location.hash, slugs),
  );
  const openProject =
    openSlug !== null && openSlug !== arrivingSlug
      ? (projects.find((p) => p.slug === openSlug) ?? null)
      : null;

  const anchors = useMemo(
    () => (layout ? projectContentLayout(layout, projects.map((p) => p.star)) : null),
    [layout, projects],
  );

  // A visit that starts at `#project-<slug>`: fly to that Project's star, then open its panel.
  const deepLinkStarted = useRef(false);
  useEffect(() => {
    if (deepLinkStarted.current || !lenis || sceneMode === "pending") return;
    if (sceneMode === "live" && !sceneReady) return;
    deepLinkStarted.current = true;
    const target = projectHashTarget(window.location.hash, slugs, timeline, window.innerHeight);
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
    flyToStop(projectStopId(target.index), { onArrive: arrive });
  }, [lenis, sceneMode, sceneReady, slugs, timeline, flyToStop, open]);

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
            <SectionHeading eyebrow="Showcase" heading={section.heading} className="mb-8" />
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
                    onOpen={() => open(project.slug)}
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
  const firstHold = timeline.holdOf("projects", 0)!;

  return (
    <div
      className="relative pointer-events-none"
      // Up to the end of the last Project Hold, plus one screen so the next Section scrolls in.
      style={{ height: `${(anchoredEnd + 1 - skillsEnd) * 100}dvh` }}
    >
      <section
        id="projects"
        aria-labelledby="projects-heading"
        className="pointer-events-none absolute inset-x-0"
        style={{
          top: `${(firstHold.start - skillsEnd) * 100}dvh`,
          height: `${(anchoredEnd - firstHold.start) * 100}dvh`,
        }}
      >
        <h2 id="projects-heading" className="sr-only">
          {section.heading}
        </h2>
        <Markdown html={section.body} className="sr-only" />
        <ol>
          {projects.map((project, index) => (
            <ProjectStop
              key={project.slug}
              project={project}
              index={index}
              total={projects.length}
              anchors={sceneReady && anchors ? anchors[index] : null}
              isMobile={isMobile}
              onOpen={() => open(project.slug)}
            />
          ))}
        </ol>
      </section>
      {panel}
    </div>
  );
}

interface ProjectStopProps {
  project: Project;
  index: number;
  total: number;
  /** The Project's 3D anchors, or `null` before the live scene is ready. */
  anchors: ProjectAnchors | null;
  isMobile: boolean;
  onOpen: () => void;
}

/** One Project at its star: a Plate on wide screens, the bottom caption on phones. */
function ProjectStop({ project, index, total, anchors, isMobile, onOpen }: ProjectStopProps) {
  const { timeline, frame, sceneMode, flyToStop } = useJourney();
  const stage = usePlateStage();
  const captionRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<SVGLineElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const titleId = `project-title-${project.slug}`;

  const getState = () => {
    if (sceneMode !== "live") return { opacity: 0, faceWeight: 0 };
    return projectPlateState(sampleTimeline(timeline, frame.current.scrollScreens), index);
  };
  const latestState = useRef(getState);
  useLayoutEffect(() => {
    latestState.current = getState;
  });

  // Phones: the bottom caption fades with the Plate state, and a leader line joins it to the star.
  useEffect(() => {
    if (!isMobile || !anchors) return;
    let raf = 0;
    const tick = () => {
      const el = captionRef.current;
      if (el) {
        const { opacity } = latestState.current();
        el.style.opacity = opacity.toFixed(3);
        el.style.pointerEvents = opacity > 0.25 ? "auto" : "none";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isMobile, anchors]);

  useEffect(() => {
    if (!isMobile || !anchors || !stage || !lineRef.current || !dotRef.current) return;
    const id = `mobile-project-${project.slug}`;
    return stage.registerLeader(id, lineRef.current, dotRef.current, {
      id,
      anchor: anchors.mobileLeaderAnchor,
      getOpacity: () => latestState.current().opacity,
      getOrigin: (size) => {
        const rect = captionRef.current?.getBoundingClientRect();
        return { x: size.width / 2, y: rect ? rect.top : size.height - 220 };
      },
    });
  }, [isMobile, anchors, stage, project.slug]);

  const handleOpen = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    onOpen();
  };
  // A keyboard visitor who tabs to a Project flies to its star, so the Plate is in view.
  const handleFocus = (event: React.FocusEvent<HTMLAnchorElement>) => {
    if (sceneMode === "live" && event.currentTarget.matches(":focus-visible")) {
      flyToStop(projectStopId(index));
    }
  };

  const plate = plateNumber("Pl.", index);
  const starText = `${project.star.name} · ${lightYears(project.star.distance)}`;

  return (
    <li>
      <h3 id={titleId} className="sr-only">
        {project.title}
      </h3>
      {!isMobile ? (
        <Plate
          id={`project-plate-${project.slug}`}
          projection={
            anchors
              ? {
                  anchor: anchors.plateAnchor,
                  restQuaternion: anchors.plateRestQuaternion,
                  holdDistance: anchors.plateHoldDistance,
                }
              : null
          }
          backing="framed"
          className="w-[360px] text-left"
          getState={() => latestState.current()}
        >
          <a
            href={`#${projectId(project.slug)}`}
            aria-haspopup="dialog"
            aria-labelledby={titleId}
            onClick={handleOpen}
            onFocus={handleFocus}
            className="group block focus-visible:outline-none"
          >
            <FrameLabel className="bg-background/90 text-[10px]">
              {plate} / {String(total).padStart(2, "0")}
            </FrameLabel>
            <p className="data-label mb-3 text-[10px] text-accent">{starText}</p>
            <div className="relative mb-4 h-44 overflow-hidden bg-muted">
              <Image
                src={project.image}
                alt=""
                fill
                sizes="360px"
                className="object-cover opacity-90 transition-opacity duration-500 group-hover:opacity-100"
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
            <p className="data-label mt-5 flex items-center gap-2 text-[10px] text-accent transition-colors group-hover:text-foreground group-focus-visible:text-foreground">
              <span className="inline-block h-px w-5 bg-accent" aria-hidden="true" />
              Open project
            </p>
          </a>
        </Plate>
      ) : (
        <div
          ref={captionRef}
          data-lenis-prevent
          className="pointer-events-none fixed inset-x-3 bottom-3 z-30 max-h-[42dvh] overflow-y-auto border border-hairline bg-background/70 px-3.5 py-3 opacity-0 backdrop-blur-[2px]"
        >
          <FrameCorners />
          <a
            href={`#${projectId(project.slug)}`}
            aria-haspopup="dialog"
            aria-labelledby={titleId}
            onClick={handleOpen}
            className="block focus-visible:outline-none"
          >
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
            <p className="data-label mt-2.5 text-[10px] text-accent">Open project</p>
          </a>
        </div>
      )}
      {isMobile && anchors && (
        <svg
          aria-hidden="true"
          className={cn("pointer-events-none fixed inset-0 z-20 h-full w-full overflow-visible")}
        >
          <line
            ref={lineRef}
            stroke="var(--tick)"
            strokeWidth="1"
            strokeOpacity="0.65"
            style={{ opacity: 0 }}
          />
          <circle ref={dotRef} r="2.5" fill="var(--accent)" style={{ opacity: 0 }} />
        </svg>
      )}
    </li>
  );
}

/** True on screens narrower than 768 px, where the bottom caption replaces the Plates. */
function useIsMobile() {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return isMobile;
}

"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { IoDownload } from "react-icons/io5";
import { Frame, FrameCorners } from "@/components/atoms/frame";
import { H1 } from "@/components/atoms/heading";
import { Markdown } from "@/components/atoms/markdown";
import { HeroSection } from "@/components/organisms/hero-section";
import { AboutSection } from "@/components/organisms/about-section";
import { useJourney } from "@/components/organisms/journey-provider";
import { Plate, usePlateStage } from "@/components/organisms/scene/plate-stage";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Section } from "@/lib/content";
import { anchoredContentLayout } from "@/lib/journey/anchors";
import { flightCaptionAt, ramp, sampleTimeline } from "@/lib/journey/timeline";
import { formatCoordinates, MANILA } from "@/lib/sky/place";
import { cn } from "@/lib/utils";

const INK_BUTTON = "bg-foreground text-background hover:bg-foreground/80";
const BUTTON =
  "data-label inline-flex items-center justify-center gap-2 px-6 py-3.5 transition-colors duration-300 cursor-pointer";

interface HeroAboutStretchProps {
  hero: Section<"hero">;
  about: Section<"about">;
}

/**
 * The anchored Hero -> About stretch of the Journey.
 *
 * - Without WebGL or with reduced motion (`sceneMode === "static"`): renders
 *   the stacked HTML `HeroSection` and `AboutSection` in normal reading order
 *   over the static fallback image.
 * - Before WebGL is ready: paints the HTML Hero immediately over the near-black
 *   background, then crossfades smoothly to the 3D scene and 3D title once ready.
 * - On desktop (`>= 768px`): places Hero controls and About biography on 3D
 *   Plates in the scene, next to the Manila horizon and beside the Sun.
 * - On phones (`< 768px`): keeps the 3D headings in the scene, places the
 *   current Hold's body text in a fixed bottom caption area, and draws a thin
 *   SVG leader line from the caption to its 3D object.
 */
export function HeroAboutStretch({ hero, about }: HeroAboutStretchProps) {
  const {
    sceneMode,
    sceneReady,
    timeline,
    layout,
    frame,
    flyToSection,
  } = useJourney();
  const [isResumeOpen, setIsResumeOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const anchors = useMemo(() => (layout ? anchoredContentLayout(layout) : null), [layout]);

  // Static fallback (no WebGL or prefers-reduced-motion): stacked HTML in normal reading order.
  if (sceneMode === "static") {
    return (
      <div className="pointer-events-auto">
        <HeroSection hero={hero} />
        <AboutSection about={about} />
      </div>
    );
  }

  const aboutHold = timeline.holdOf("about")!;
  // Extra 100dvh below About Hold lets #projects scroll in cleanly from below while the dim layer fades in.
  const stretchScreens = aboutHold.end + 1;

  const handleExploreProjects = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    flyToSection("projects");
  };

  return (
    <div className="relative pointer-events-none" style={{ height: `${stretchScreens * 100}dvh` }}>
      {/* Semantic HTML anchors & visually-hidden headings/lists in exact reading order. */}
      <section
        id="home"
        aria-label={hero.heading}
        className="pointer-events-none absolute inset-x-0 top-0 h-dvh"
      >
        <h1 className="sr-only">{hero.heading}</h1>
      </section>
      <section
        id="about"
        aria-label={about.heading}
        className="pointer-events-none absolute inset-x-0 h-dvh"
        style={{ top: `${aboutHold.start * 100}dvh` }}
      >
        <h2 className="sr-only">{about.heading}</h2>
        <ul className="sr-only" aria-label="Skills">
          {about.skills.map((skill) => (
            <li key={skill}>{skill}</li>
          ))}
        </ul>
      </section>

      {/* Immediate HTML Hero before WebGL is ready; fades out smoothly as the 3D title fades in. */}
      <div
        aria-hidden={sceneReady}
        className={cn(
          "fixed inset-0 z-20 flex flex-col items-center justify-center px-6 text-center transition-opacity duration-700 ease-out",
          sceneReady ? "opacity-0 pointer-events-none" : "opacity-100 pointer-events-auto",
        )}
      >
        <div className="mx-auto flex w-full max-w-5xl flex-col items-center">
          <p className="data-label mb-8 flex items-center gap-3 text-muted-foreground">
            <span className="h-px w-8 bg-hairline" aria-hidden="true" />
            {hero.name}
            <span className="h-px w-8 bg-hairline" aria-hidden="true" />
          </p>
          <H1 className="mb-8">
            {hero.headingParts.map((part, i) => (
              <span
                key={i}
                className={cn(
                  "inline-block",
                  part.highlight && "italic",
                  i < hero.headingParts.length - 1 && "mr-[0.25em]",
                )}
              >
                {part.text}
              </span>
            ))}
          </H1>
          <Markdown
            html={hero.body}
            className="mx-auto mb-10 max-w-xl text-base md:text-lg leading-relaxed text-muted-foreground"
          />
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <a
              href="#projects"
              onClick={handleExploreProjects}
              className={cn(BUTTON, INK_BUTTON)}
            >
              Explore Projects
            </a>
            {hero.resumeUrl && (
              <button
                type="button"
                onClick={() => setIsResumeOpen(true)}
                className={cn(
                  BUTTON,
                  "relative border border-hairline text-foreground hover:bg-foreground/10",
                )}
              >
                <FrameCorners />
                View Resume
              </button>
            )}
          </div>
          <p className="data-label mt-10 text-muted-foreground">
            Manila · {formatCoordinates(MANILA)}
          </p>
        </div>
      </div>

      {/* Live 3D Plates on desktop (>= 768px) */}
      {sceneReady && anchors && !isMobile && (
        <>
          <Plate
            id="hero-plate"
            anchor={anchors.hero.plateAnchor}
            restQuaternion={anchors.hero.plateRestQuaternion}
            holdDistance={anchors.hero.plateHoldDistance}
            backing="glow"
            className="w-[540px] text-center"
            getState={() => {
              const { scrollScreens, inAnchoredStretch } = frame.current;
              if (!inAnchoredStretch) return { opacity: 0, faceWeight: 0 };
              const sample = sampleTimeline(timeline, scrollScreens);
              if (sample.segment.kind === "hold" && sample.segment.waypoint === "home") {
                return { opacity: 1, faceWeight: 1 };
              }
              if (sample.segment.kind === "flight" && sample.segment.from === "home") {
                const fade = 1 - ramp(sample.t, 0.01, 0.13);
                const face = 1 - ramp(sample.t, 0, 0.08);
                return { opacity: fade, faceWeight: face };
              }
              return { opacity: 0, faceWeight: 0 };
            }}
          >
            <p className="data-label mb-3 text-muted-foreground">{hero.name}</p>
            <Markdown
              html={hero.body}
              className="mx-auto mb-6 max-w-md text-base leading-relaxed text-foreground/90"
            />
            <div className="flex items-center justify-center gap-4">
              <a
                href="#projects"
                onClick={handleExploreProjects}
                className={cn(BUTTON, INK_BUTTON)}
              >
                Explore Projects
              </a>
              {hero.resumeUrl && (
                <button
                  id="view-resume-button"
                  type="button"
                  onClick={() => setIsResumeOpen(true)}
                  className={cn(
                    BUTTON,
                    "relative border border-hairline bg-background/40 text-foreground hover:bg-foreground/10",
                  )}
                >
                  <FrameCorners />
                  View Resume
                </button>
              )}
            </div>
            <p className="data-label mt-6 flex items-center justify-center gap-3 text-[10px] text-muted-foreground">
              <span className="h-px w-8 bg-hairline" aria-hidden="true" />
              Horizon · Manila · {formatCoordinates(MANILA)}
              <span className="h-px w-8 bg-hairline" aria-hidden="true" />
            </p>
          </Plate>

          <Plate
            id="about-plate"
            anchor={anchors.about.plateAnchor}
            restQuaternion={anchors.about.plateRestQuaternion}
            holdDistance={anchors.about.plateHoldDistance}
            backing="framed"
            className="w-[380px] text-left"
            getState={() => {
              const { scrollScreens, inAnchoredStretch, dimWeight } = frame.current;
              const sample = sampleTimeline(timeline, scrollScreens);
              if (
                sample.segment.kind === "flight" &&
                sample.segment.from === "home" &&
                sample.segment.to === "about"
              ) {
                return {
                  opacity: ramp(sample.t, 0.84, 0.98),
                  faceWeight: ramp(sample.t, 0.88, 1.0),
                };
              }
              if (sample.segment.kind === "hold" && sample.segment.waypoint === "about") {
                const fadeForConstellation = 1 - ramp(sample.t, 0.7, 0.9);
                return { opacity: fadeForConstellation, faceWeight: 1 };
              }
              if (!inAnchoredStretch && dimWeight < 1) {
                return { opacity: 0, faceWeight: 0 };
              }
              return { opacity: 0, faceWeight: 0 };
            }}
          >
            <div className="mb-4 flex items-center gap-4">
              <Frame className="shrink-0 p-1">
                <Image
                  src={about.photo}
                  alt="Profile photo"
                  width={56}
                  height={56}
                  className="size-14 object-cover"
                />
              </Frame>
              <div>
                <p className="data-label text-[10px] text-accent">Biography · beside the Sun</p>
                <p className="mt-1 font-display text-2xl leading-none text-foreground">
                  {hero.name}
                </p>
              </div>
            </div>
            <Markdown
              html={about.intro}
              className="mb-3 text-sm leading-relaxed text-foreground"
            />
            <Markdown
              html={about.description}
              className="space-y-2.5 text-xs leading-relaxed text-muted-foreground"
            />
          </Plate>
        </>
      )}

      {/* Mobile (< 768px): fixed bottom caption area + thin SVG leader line to 3D object */}
      {sceneReady && anchors && isMobile && (
        <MobileHoldCaption
          hero={hero}
          about={about}
          anchors={anchors}
          onExploreProjects={handleExploreProjects}
          onOpenResume={() => setIsResumeOpen(true)}
        />
      )}

      {/* Flight captions (only during Flights, never during Holds) */}
      {sceneReady && <FlightCaptionOverlay />}

      {/* Shared Resume PDF Dialog */}
      {hero.resumeUrl && (
        <Dialog open={isResumeOpen} onOpenChange={setIsResumeOpen}>
          <DialogContent className="min-w-full h-full bg-background p-0 overflow-hidden flex flex-col">
            <DialogHeader className="p-4 md:p-6 border-b border-hairline flex flex-row items-center justify-between sm:text-left pr-16">
              <div className="flex flex-col gap-1">
                <DialogTitle className="font-display text-3xl font-normal text-foreground text-left">
                  Curriculum Vitae
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Embedded PDF viewer for {hero.name}&apos;s resume.
                </DialogDescription>
                <span className="data-label text-muted-foreground text-left">{hero.name}</span>
              </div>
              <a
                id="download-resume-button"
                href={hero.resumeUrl}
                download
                className={cn(BUTTON, INK_BUTTON, "mr-10 px-5 py-2.5")}
              >
                <IoDownload size={14} aria-hidden="true" />
                <span>Download PDF</span>
              </a>
            </DialogHeader>
            <div className="flex-1 w-full bg-background">
              <iframe
                src={`${hero.resumeUrl}#toolbar=0`}
                className="w-full h-full border-none"
                title="Resume PDF Viewer"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/**
 * Mono Flight caption that fades in and out at fixed sky stops during Flight 1,
 * and stays completely hidden during every Hold.
 */
function FlightCaptionOverlay() {
  const { timeline, frame } = useJourney();
  const containerRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLSpanElement>(null);
  const detailRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = containerRef.current;
      if (el) {
        if (!frame.current.inAnchoredStretch) {
          el.style.opacity = "0";
          el.style.visibility = "hidden";
        } else {
          const sample = sampleTimeline(timeline, frame.current.scrollScreens);
          const caption = flightCaptionAt(sample);
          if (!caption) {
            el.style.opacity = "0";
            el.style.visibility = "hidden";
          } else {
            el.style.visibility = "visible";
            el.style.opacity = caption.opacity.toFixed(3);
            if (titleRef.current && titleRef.current.textContent !== caption.title) {
              titleRef.current.textContent = caption.title;
            }
            if (detailRef.current && detailRef.current.textContent !== caption.detail) {
              detailRef.current.textContent = caption.detail;
            }
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [timeline, frame]);

  return (
    <div
      ref={containerRef}
      aria-live="polite"
      className="pointer-events-none invisible fixed bottom-16 left-6 z-30 md:bottom-8 md:left-8 [text-shadow:0_2px_18px_rgb(5_6_12/0.95),0_0_8px_rgb(5_6_12/0.95)]"
    >
      <p className="data-label flex items-center gap-2.5 text-foreground">
        <span className="inline-block h-px w-5 bg-accent" aria-hidden="true" />
        <span ref={titleRef} />
        <span className="text-muted-foreground" aria-hidden="true">·</span>
        <span ref={detailRef} className="text-accent" />
      </p>
    </div>
  );
}

/**
 * Mobile (< 768px) fixed bottom caption area for the current Hold, joined to
 * its 3D object in the scene by a thin SVG leader line.
 */
function MobileHoldCaption({
  hero,
  about,
  anchors,
  onExploreProjects,
  onOpenResume,
}: {
  hero: Section<"hero">;
  about: Section<"about">;
  anchors: ReturnType<typeof anchoredContentLayout>;
  onExploreProjects: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  onOpenResume: () => void;
}) {
  const { timeline, frame } = useJourney();
  const stage = usePlateStage();
  const heroBoxRef = useRef<HTMLDivElement>(null);
  const aboutBoxRef = useRef<HTMLDivElement>(null);
  const heroLineRef = useRef<SVGLineElement>(null);
  const heroDotRef = useRef<SVGCircleElement>(null);
  const aboutLineRef = useRef<SVGLineElement>(null);
  const aboutDotRef = useRef<SVGCircleElement>(null);

  const getHeroOpacity = () => {
    const { inAnchoredStretch, scrollScreens } = frame.current;
    if (!inAnchoredStretch) return 0;
    const sample = sampleTimeline(timeline, scrollScreens);
    if (sample.segment.kind === "hold" && sample.segment.waypoint === "home") return 1;
    if (sample.segment.kind === "flight" && sample.segment.from === "home") {
      return 1 - ramp(sample.t, 0.01, 0.1);
    }
    return 0;
  };

  const getAboutOpacity = () => {
    const { scrollScreens, dimWeight } = frame.current;
    const sample = sampleTimeline(timeline, scrollScreens);
    if (
      sample.segment.kind === "flight" &&
      sample.segment.from === "home" &&
      sample.segment.to === "about"
    ) {
      return ramp(sample.t, 0.88, 0.99);
    }
    if (sample.segment.kind === "hold" && sample.segment.waypoint === "about") {
      // Fade out near the end of About Hold so the Skill Constellation shines unobstructed on narrow screens.
      return 1 - ramp(sample.t, 0.62, 0.85);
    }
    return dimWeight < 1 ? 0 : 0;
  };

  const latestHeroOp = useRef(getHeroOpacity);
  const latestAboutOp = useRef(getAboutOpacity);
  useLayoutEffect(() => {
    latestHeroOp.current = getHeroOpacity;
    latestAboutOp.current = getAboutOpacity;
  });

  // Register SVG leader lines with the 3D camera projector.
  useEffect(() => {
    if (!stage) return;
    const cleanups: (() => void)[] = [];
    if (heroLineRef.current && heroDotRef.current) {
      cleanups.push(
        stage.registerLeader("mobile-hero", heroLineRef.current, heroDotRef.current, {
          id: "mobile-hero",
          anchor: anchors.hero.mobileLeaderAnchor,
          getOpacity: () => latestHeroOp.current(),
          getOrigin: (size) => {
            const rect = heroBoxRef.current?.getBoundingClientRect();
            return { x: size.width / 2, y: rect ? rect.top : size.height - 200 };
          },
        }),
      );
    }
    if (aboutLineRef.current && aboutDotRef.current) {
      cleanups.push(
        stage.registerLeader("mobile-about", aboutLineRef.current, aboutDotRef.current, {
          id: "mobile-about",
          anchor: anchors.about.mobileLeaderAnchor,
          getOpacity: () => latestAboutOp.current(),
          getOrigin: (size) => {
            const rect = aboutBoxRef.current?.getBoundingClientRect();
            return { x: size.width / 2, y: rect ? rect.top : size.height - 240 };
          },
        }),
      );
    }
    return () => cleanups.forEach((fn) => fn());
  }, [stage, anchors]);

  // Update bottom caption boxes smoothly without React re-renders.
  useEffect(() => {
    let raf = 0;
    const syncBox = (el: HTMLDivElement | null, opacity: number) => {
      if (!el) return;
      el.style.opacity = opacity.toFixed(3);
      el.style.visibility = opacity > 0.005 ? "visible" : "hidden";
      el.style.pointerEvents = opacity > 0.25 ? "auto" : "none";
    };
    const tick = () => {
      syncBox(heroBoxRef.current, latestHeroOp.current());
      syncBox(aboutBoxRef.current, latestAboutOp.current());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <>
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-20 h-full w-full overflow-visible"
      >
        <line
          ref={heroLineRef}
          stroke="var(--tick)"
          strokeWidth="1"
          strokeOpacity="0.65"
          style={{ opacity: 0 }}
        />
        <circle
          ref={heroDotRef}
          r="2.5"
          fill="var(--accent)"
          style={{ opacity: 0 }}
        />
        <line
          ref={aboutLineRef}
          stroke="var(--tick)"
          strokeWidth="1"
          strokeOpacity="0.65"
          style={{ opacity: 0 }}
        />
        <circle
          ref={aboutDotRef}
          r="2.5"
          fill="var(--accent)"
          style={{ opacity: 0 }}
        />
      </svg>

      {/* Hero fixed bottom caption */}
      <div
        ref={heroBoxRef}
        className="invisible fixed inset-x-3 bottom-3 z-30 border border-hairline bg-background/65 px-4 py-4 backdrop-blur-[2px]"
      >
        <FrameCorners />
        <p className="data-label mb-1.5 text-[10px] text-accent">
          {hero.name} · Manila · {formatCoordinates(MANILA)}
        </p>
        <Markdown
          html={hero.body}
          className="mb-4 text-sm leading-relaxed text-foreground/90"
        />
        <div className="flex flex-wrap gap-2.5">
          <a
            href="#projects"
            onClick={onExploreProjects}
            className={cn(BUTTON, INK_BUTTON, "px-4 py-2.5 text-[10px]")}
          >
            Explore Projects
          </a>
          {hero.resumeUrl && (
            <button
              id="view-resume-button"
              type="button"
              onClick={onOpenResume}
              className={cn(
                BUTTON,
                "relative border border-hairline px-4 py-2.5 text-[10px] text-foreground hover:bg-foreground/10",
              )}
            >
              <FrameCorners />
              View Resume
            </button>
          )}
        </div>
      </div>

      {/* About fixed bottom caption */}
      <div
        ref={aboutBoxRef}
        data-lenis-prevent
        className="invisible fixed inset-x-3 bottom-3 z-30 max-h-[46dvh] overflow-y-auto border border-hairline bg-background/70 px-3.5 py-3 backdrop-blur-[2px]"
      >
        <FrameCorners />
        <div className="mb-2 flex items-center gap-3">
          <Frame className="shrink-0 p-0.5">
            <Image
              src={about.photo}
              alt="Profile photo"
              width={40}
              height={40}
              className="size-9 object-cover"
            />
          </Frame>
          <div>
            <p className="data-label text-[9px] text-accent">Biography · beside the Sun</p>
            <p className="mt-0.5 font-display text-lg leading-none text-foreground">
              {hero.name}
            </p>
          </div>
        </div>
        <Markdown
          html={about.intro}
          className="mb-1.5 text-[13px] leading-snug text-foreground"
        />
        <Markdown
          html={about.description}
          className="space-y-1.5 text-[11.5px] leading-snug text-muted-foreground"
        />
      </div>
    </>
  );
}

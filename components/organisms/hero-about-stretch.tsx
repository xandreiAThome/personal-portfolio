"use client";

import type React from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Frame, FrameCorners } from "@/components/atoms/frame";
import { H1_CLASS } from "@/components/atoms/heading";
import { Markdown } from "@/components/atoms/markdown";
import { HeroActions, ResumeDialog } from "@/components/molecules/hero-actions";
import { HeroSection } from "@/components/organisms/hero-section";
import { AboutSection } from "@/components/organisms/about-section";
import { useJourney } from "@/components/organisms/journey-provider";
import { JOURNEY_STOP_ATTRIBUTE } from "@/lib/journey/plate-focus";
import { Plate } from "@/components/organisms/scene/plate-stage";
import { CaptionLeaderLine, usePhoneCaption } from "@/components/organisms/phone-caption";
import type { Section } from "@/lib/content";
import { anchoredContentLayout } from "@/lib/journey/anchors";
import { entryFlightCaption, sampleEntryView } from "@/lib/journey/entry-view";
import { flightCaptionAt } from "@/lib/journey/readout-text";
import { aboutPlateState, heroPlateState } from "@/lib/journey/plate";
import {
  isAboutHold,
  isAboutToSkillsFlight,
  isHoldAt,
  isHomeToAboutFlight,
  ramp,
  sampleTimeline,
} from "@/lib/journey/timeline";
import { formatCoordinates, MANILA } from "@/lib/sky/place";
import { cn } from "@/lib/utils";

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
 * - From SSR and before WebGL is ready: renders complete semantic HTML inside
 *   `#home` and `#about` in exact reading order, painting the immediate HTML
 *   Hero at once and crossfading smoothly to the 3D scene once WebGL is ready.
 * - On desktop (`>= 768px`): places Hero controls and About biography on
 *   in-place 3D Plates inside `#home` and `#about`, next to the Manila horizon
 *   and beside the Sun.
 * - On phones (`< 768px`): keeps the 3D headings in the scene, places the
 *   current Hold's body text in a fixed bottom caption area inside `#home` /
 *   `#about`, and draws a thin SVG leader line from the caption to its object.
 */
export function HeroAboutStretch({ hero, about }: HeroAboutStretchProps) {
  const {
    sceneMode,
    sceneReady,
    timeline,
    layout,
    frame,
    flyToSection,
    flyToStop,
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

  const getMobileHeroOpacity = () => {
    const { inAnchoredStretch, scrollScreens } = frame.current;
    if (!inAnchoredStretch) return 0;
    const sample = sampleTimeline(timeline, scrollScreens);
    if (isHoldAt(sample, "home")) return 1;
    if (isHomeToAboutFlight(sample)) return 1 - ramp(sample.t, 0.02, 0.2);
    return 0;
  };

  const getMobileAboutOpacity = () => {
    const { inAnchoredStretch, scrollScreens } = frame.current;
    if (!inAnchoredStretch) return 0;
    const sample = sampleTimeline(timeline, scrollScreens);
    if (isHomeToAboutFlight(sample)) return ramp(sample.t, 0.78, 0.96);
    if (isAboutHold(sample)) return 1;
    if (isAboutToSkillsFlight(sample)) return 1 - ramp(sample.t, 0.02, 0.16);
    return 0;
  };

  const latestMobileHeroOp = useRef(getMobileHeroOpacity);
  const latestMobileAboutOp = useRef(getMobileAboutOpacity);
  useLayoutEffect(() => {
    latestMobileHeroOp.current = getMobileHeroOpacity;
    latestMobileAboutOp.current = getMobileAboutOpacity;
  });

  // Phones: the bottom captions fade with their Plates, joined to their objects by leader lines.
  const captionsLive = sceneMode !== "static" && sceneReady && isMobile && anchors !== null;
  const {
    captionRef: mobileHeroBoxRef,
    lineRef: heroLineRef,
    dotRef: heroDotRef,
  } = usePhoneCaption({
    id: "hero",
    anchor: captionsLive ? anchors.hero.mobileLeaderAnchor : null,
    getOpacity: () => latestMobileHeroOp.current(),
  });
  const {
    captionRef: mobileAboutBoxRef,
    lineRef: aboutLineRef,
    dotRef: aboutDotRef,
  } = usePhoneCaption({
    id: "about",
    anchor: captionsLive ? anchors.about.mobileLeaderAnchor : null,
    getOpacity: () => latestMobileAboutOp.current(),
  });

  // Static fallback (no WebGL or prefers-reduced-motion): stacked HTML in normal reading order.
  if (sceneMode === "static") {
    return (
      <div className="pointer-events-auto">
        <HeroSection hero={hero} />
        <AboutSection about={about} />
      </div>
    );
  }

  const heroPlainHeading = hero.headingParts.map((part) => part.text).join(" ");
  const aboutHold = timeline.holdOf("about")!;
  const skillsHold = timeline.holdById("hold-skills")!;
  // Up to the end of the Skill Constellation Hold; `ProjectsStretch` continues the page from there.
  const stretchScreens = skillsHold.end;

  const handleExploreProjects = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    flyToSection("projects");
  };

  const heroProjection =
    sceneReady && anchors
      ? {
          anchor: anchors.hero.plateAnchor,
          restQuaternion: anchors.hero.plateRestQuaternion,
          holdDistance: anchors.hero.plateHoldDistance,
        }
      : null;

  const aboutProjection =
    sceneReady && anchors
      ? {
          anchor: anchors.about.plateAnchor,
          restQuaternion: anchors.about.plateRestQuaternion,
          holdDistance: anchors.about.plateHoldDistance,
        }
      : null;

  return (
    <div className="relative pointer-events-none" style={{ height: `${stretchScreens * 100}dvh` }}>
      {/* Section 1: Hero — strictly ONE <h1>, full SSR HTML, in-place Plate or mobile caption */}
      <section
        id="home"
        aria-label={heroPlainHeading}
        className="pointer-events-none absolute inset-x-0 top-0 h-dvh"
      >
        <h1 className="sr-only">{heroPlainHeading}</h1>

        {/* Immediate HTML Hero before WebGL is ready; hidden from AT and tab order once the 3D scene is ready. */}
        <div
          aria-hidden={sceneReady || undefined}
          inert={sceneReady || undefined}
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
            <p aria-hidden="true" className={cn(H1_CLASS, "mb-8")}>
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
            </p>
            <Markdown
              html={hero.body}
              className="mx-auto mb-10 max-w-xl text-base md:text-lg leading-relaxed text-muted-foreground"
            />
            <HeroActions
              resumeUrl={hero.resumeUrl}
              resumeButtonId={sceneReady ? undefined : "view-resume-button"}
              onExploreProjects={handleExploreProjects}
              onOpenResume={() => setIsResumeOpen(true)}
            />
            <p className="data-label mt-10 text-muted-foreground">
              Manila · {formatCoordinates(MANILA)}
            </p>
          </div>
        </div>

        {/* Live Hero controls: in-place 3D Plate on desktop, fixed bottom caption on phones */}
        {!isMobile ? (
          <Plate
            id="hero-plate"
            stop="home"
            projection={heroProjection}
            backing="glow"
            ariaHidden={!sceneReady}
            inert={!sceneReady}
            className="w-[540px] text-center"
            getState={() => {
              const { scrollScreens, inAnchoredStretch } = frame.current;
              if (!inAnchoredStretch) return { opacity: 0, faceWeight: 0 };
              return heroPlateState(sampleTimeline(timeline, scrollScreens));
            }}
          >
            <p className="data-label mb-3 text-muted-foreground">{hero.name}</p>
            <Markdown
              html={hero.body}
              className="mx-auto mb-6 max-w-md text-base leading-relaxed text-foreground/90"
            />
            <HeroActions
              resumeUrl={hero.resumeUrl}
              resumeButtonId={sceneReady ? "view-resume-button" : undefined}
              onExploreProjects={handleExploreProjects}
              onOpenResume={() => setIsResumeOpen(true)}
              className="flex-row items-center"
              resumeButtonClassName="bg-background/40"
            />
            <p className="data-label mt-6 flex items-center justify-center gap-3 text-[10px] text-muted-foreground">
              <span className="h-px w-8 bg-hairline" aria-hidden="true" />
              Horizon · Manila · {formatCoordinates(MANILA)}
              <span className="h-px w-8 bg-hairline" aria-hidden="true" />
            </p>
          </Plate>
        ) : (
          <div
            ref={mobileHeroBoxRef}
            {...{ [JOURNEY_STOP_ATTRIBUTE]: "home" }}
            aria-hidden={!sceneReady || undefined}
            inert={!sceneReady || undefined}
            className="pointer-events-none fixed inset-x-3 bottom-3 z-30 border border-hairline bg-background/65 px-4 py-4 opacity-0 backdrop-blur-[2px]"
          >
            <FrameCorners />
            <p className="data-label mb-1.5 text-[10px] text-accent">
              {hero.name} · Manila · {formatCoordinates(MANILA)}
            </p>
            <Markdown
              html={hero.body}
              className="mb-4 text-sm leading-relaxed text-foreground/90"
            />
            <HeroActions
              resumeUrl={hero.resumeUrl}
              resumeButtonId={sceneReady ? "view-resume-button" : undefined}
              onExploreProjects={handleExploreProjects}
              onOpenResume={() => setIsResumeOpen(true)}
              className="flex-row flex-wrap justify-start gap-2.5"
              buttonClassName="px-4 py-2.5 text-[10px]"
            />
          </div>
        )}
      </section>

      {/* Section 2: About — full SSR HTML (heading, photo, intro, description, skills) in reading order */}
      <section
        id="about"
        aria-label={about.heading}
        className="pointer-events-none absolute inset-x-0 h-dvh"
        style={{ top: `${aboutHold.start * 100}dvh` }}
      >
        <h2 className="sr-only">{about.heading}</h2>

        {!isMobile ? (
          <Plate
            id="about-plate"
            stop="about"
            projection={aboutProjection}
            align="top"
            backing="haze"
            className="w-[380px] text-left"
            getState={() => {
              const { scrollScreens, inAnchoredStretch } = frame.current;
              if (!inAnchoredStretch) return { opacity: 0, faceWeight: 0 };
              return aboutPlateState(sampleTimeline(timeline, scrollScreens));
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
              <p className="font-display text-2xl leading-none text-foreground">{hero.name}</p>
            </div>
            <Markdown
              html={about.intro}
              className="mb-3 text-sm leading-relaxed text-foreground"
            />
            <Markdown
              html={about.description}
              className="space-y-2.5 text-xs leading-relaxed text-foreground/75"
            />
          </Plate>
        ) : (
          <div
            ref={mobileAboutBoxRef}
            {...{ [JOURNEY_STOP_ATTRIBUTE]: "about" }}
            data-lenis-prevent
            className="pointer-events-none fixed inset-x-3 bottom-3 z-30 max-h-[42dvh] overflow-y-auto border border-hairline bg-background/70 px-3.5 py-3 opacity-0 backdrop-blur-[2px]"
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
              <p className="font-display text-lg leading-none text-foreground">{hero.name}</p>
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
        )}

        <h3 className="sr-only">Skill Constellation</h3>
        <ul className="sr-only" aria-label="Skills">
          {about.skills.map((skill) => (
            <li key={skill}>{skill}</li>
          ))}
        </ul>
      </section>

      {/* Mobile (< 768px): thin SVG leader lines from bottom captions to their 3D objects */}
      {sceneReady && anchors && isMobile && (
        <>
          <CaptionLeaderLine lineRef={heroLineRef} dotRef={heroDotRef} />
          <CaptionLeaderLine lineRef={aboutLineRef} dotRef={aboutDotRef} />
        </>
      )}

      {/* Hero scroll cue — subtle Star-chart prompt, fades out immediately on departure */}
      {sceneReady && (
        <HeroScrollCue
          isMobile={isMobile}
          mobileHeroBoxRef={mobileHeroBoxRef}
          onScrollDown={() => flyToStop("about")}
        />
      )}

      {/* Flight captions (only during Flights, never during Holds) */}
      {sceneReady && <FlightCaptionOverlay />}

      {/* Shared Resume PDF Dialog */}
      <ResumeDialog
        name={hero.name}
        resumeUrl={hero.resumeUrl}
        open={isResumeOpen}
        onOpenChange={setIsResumeOpen}
      />
    </div>
  );
}

/**
 * Mono Flight caption that fades in and out at fixed sky stops during the
 * Flights of the anchored stretch, and stays completely hidden
 * during every Hold.
 */
function FlightCaptionOverlay() {
  const { timeline, frame, entryViewRef, shownEntry, distances } = useJourney();
  const containerRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLSpanElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const detailRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = containerRef.current;
      if (el) {
        if (!frame.current.inAnchoredStretch) {
          el.style.opacity = "0";
          el.setAttribute("aria-hidden", "true");
        } else {
          const entryView = sampleEntryView(entryViewRef.current, performance.now());
          const sample = sampleTimeline(timeline, frame.current.scrollScreens);
          const caption =
            entryFlightCaption(entryView, distances) ?? flightCaptionAt(sample, distances);
          if (!caption) {
            el.style.opacity = "0";
            el.setAttribute("aria-hidden", "true");
          } else {
            el.removeAttribute("aria-hidden");
            el.style.opacity = caption.opacity.toFixed(3);
            if (titleRef.current && titleRef.current.textContent !== caption.title) {
              titleRef.current.textContent = caption.title;
            }
            const hasDetail = caption.detail.length > 0;
            if (dotRef.current) {
              dotRef.current.style.display = hasDetail ? "" : "none";
            }
            if (detailRef.current) {
              detailRef.current.style.display = hasDetail ? "" : "none";
              if (detailRef.current.textContent !== caption.detail) {
                detailRef.current.textContent = caption.detail;
              }
            }
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [timeline, frame, entryViewRef, distances]);

  return (
    <div
      ref={containerRef}
      aria-live="polite"
      aria-hidden="true"
      className={cn(
        "pointer-events-none fixed left-6 right-6 z-30 opacity-0 md:left-8 md:right-auto [text-shadow:0_2px_18px_rgb(5_6_12/0.95),0_0_8px_rgb(5_6_12/0.95)]",
        shownEntry ? "bottom-20 md:bottom-[76px]" : "bottom-16 md:bottom-8",
      )}
    >
      <p className="data-label flex flex-wrap items-center gap-x-2.5 gap-y-1 text-foreground">
        <span className="inline-block h-px w-5 bg-accent" aria-hidden="true" />
        <span ref={titleRef} className="whitespace-nowrap" />
        <span ref={dotRef} className="text-muted-foreground" aria-hidden="true">·</span>
        <span ref={detailRef} className="text-accent" />
      </p>
    </div>
  );
}

/**
 * Subtle Star-chart "Scroll" cue with a thin vertical hairline and chevron at
 * the bottom center of Hero Hold (tucked gently above the mobile bottom caption
 * on `< 768px`). Fades out smoothly as soon as the visitor departs Hero.
 */
function HeroScrollCue({
  isMobile,
  mobileHeroBoxRef,
  onScrollDown,
}: {
  isMobile: boolean;
  mobileHeroBoxRef: React.RefObject<HTMLDivElement | null>;
  onScrollDown: () => void;
}) {
  const { frame } = useJourney();
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = buttonRef.current;
      if (el) {
        const { inAnchoredStretch, scrollScreens } = frame.current;
        const opacity = inAnchoredStretch ? 1 - ramp(scrollScreens, 0.005, 0.04) : 0;
        el.style.opacity = opacity.toFixed(3);
        const active = opacity > 0.2;
        el.style.pointerEvents = active ? "auto" : "none";
        el.tabIndex = active ? 0 : -1;
        if (active) el.removeAttribute("aria-hidden");
        else el.setAttribute("aria-hidden", "true");

        if (isMobile) {
          const rect = mobileHeroBoxRef.current?.getBoundingClientRect();
          const bottomPx = rect ? Math.max(window.innerHeight - rect.top + 10, 12) : 200;
          el.style.bottom = `${Math.round(bottomPx)}px`;
        } else {
          el.style.bottom = "";
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [frame, isMobile, mobileHeroBoxRef]);

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onScrollDown}
      aria-label="Scroll to About"
      className={cn(
        "group fixed z-30 flex cursor-pointer items-center gap-2 text-muted-foreground transition-colors hover:text-accent focus-visible:text-accent focus-visible:outline-none [text-shadow:0_2px_14px_rgb(5_6_12/0.95)]",
        isMobile
          ? "left-4 flex-row"
          : "bottom-6 left-1/2 -translate-x-1/2 flex-col gap-1.5",
      )}
      style={{ opacity: 0 }}
    >
      <span className="data-label text-[10px] tracking-[0.22em]">Scroll</span>
      <span
        aria-hidden="true"
        className={cn(
          "flex items-center",
          isMobile ? "flex-row gap-1" : "flex-col",
        )}
      >
        {!isMobile && (
          <span className="block h-5 w-px bg-tick/80 transition-colors group-hover:bg-accent" />
        )}
        <svg
          width="9"
          height="6"
          viewBox="0 0 9 6"
          fill="none"
          className="text-tick transition-transform duration-300 group-hover:translate-y-0.5 group-hover:text-accent"
        >
          <path
            d="M1 1L4.5 4.5L8 1"
            stroke="currentColor"
            strokeWidth="1"
            strokeLinecap="square"
          />
        </svg>
      </span>
    </button>
  );
}

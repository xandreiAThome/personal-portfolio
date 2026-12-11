"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { FrameCorners } from "@/components/atoms/frame";
import { Markdown } from "@/components/atoms/markdown";
import { useJourney } from "@/components/organisms/journey-provider";
import { JOURNEY_STOP_ATTRIBUTE } from "@/lib/journey/plate-focus";
import { Plate, usePlateStage } from "@/components/organisms/scene/plate-stage";
import type { ItemAnchors } from "@/lib/journey/anchors";
import { introPlateState, sampleInspect } from "@/lib/journey/entry-inspect";
import { sampleTimeline, type ItemWaypointId } from "@/lib/journey/timeline";
import { cn } from "@/lib/utils";

export interface IntroIndexItem {
  readonly key: string;
  /** Short plate/figure index label, such as "01". */
  readonly number: string;
  /** Primary display name (Project title or Astrophoto object name). */
  readonly title: string;
  /** Secondary sky metadata (star name or catalog label). */
  readonly meta: string;
}

interface SectionIntroHoldProps {
  waypoint: ItemWaypointId;
  /** Eyebrow label, such as "Showcase" or "Deep sky". */
  eyebrow: string;
  /** Count label shown beside the eyebrow, such as "07 Projects". */
  countLabel: string;
  /** Rendered HTML intro copy from the section's markdown file. */
  body: string;
  /** Primary button label, such as "Explore projects". */
  ctaLabel: string;
  /** Compact index rows for jumping straight to any entry. */
  items: readonly IntroIndexItem[];
  /** 3D anchors for this section's Intro Plate and mobile leader line. */
  anchors: ItemAnchors | null;
  isMobile: boolean;
  /** Called when the visitor clicks the CTA or an index row. */
  onEnter: (index: number) => void;
}

/**
 * The Intro Hold for Projects or Astrophotos: a framed 3D Plate beside the
 * regional sky overview on desktop, or a fixed scrollable bottom caption with
 * a leader line on phones. Includes the section copy, a primary Explore CTA,
 * and a star-chart index with linked hover to the 3D sky.
 */
export function SectionIntroHold({
  waypoint,
  eyebrow,
  countLabel,
  body,
  ctaLabel,
  items,
  anchors,
  isMobile,
  onEnter,
}: SectionIntroHoldProps) {
  const { timeline, frame, inspectRef, sceneMode, sceneReady, activeStop, hoveredEntry, setHoveredEntry } =
    useJourney();
  const stage = usePlateStage();
  const captionRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<SVGLineElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const isLive = sceneMode === "live" && sceneReady;
  const isIntroActive = isLive && activeStop === waypoint;

  const getState = () => {
    if (sceneMode !== "live") {
      return { opacity: 0, faceWeight: 0 };
    }
    const sample = sampleTimeline(timeline, frame.current.scrollScreens);
    const inspect = sampleInspect(inspectRef.current, performance.now());
    return introPlateState(sample, inspect, waypoint);
  };

  const latestState = useRef(getState);
  useLayoutEffect(() => {
    latestState.current = getState;
  });

  // Phones: fade bottom caption smoothly with Intro Plate state.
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

  // Phones: leader line from caption edge to the overview center.
  useEffect(() => {
    if (!isMobile || !anchors || !stage || !lineRef.current || !dotRef.current) return;
    const leaderId = `mobile-${waypoint}-intro`;
    return stage.registerLeader(leaderId, lineRef.current, dotRef.current, {
      id: leaderId,
      anchor: anchors.mobileLeaderAnchor,
      getOpacity: () => latestState.current().opacity,
      getOrigin: (size) => {
        const rect = captionRef.current?.getBoundingClientRect();
        return { x: size.width / 2, y: rect ? rect.top : size.height - 220 };
      },
    });
  }, [isMobile, anchors, stage, waypoint]);

  const hoveredIndex = hoveredEntry?.section === waypoint ? hoveredEntry.index : null;

  const content = (
    <div data-intro-plate="true" className="text-left">
      <p className="data-label mb-3 flex items-center justify-between gap-3 text-[10px]">
        <span className="text-muted-foreground">{eyebrow}</span>
        <span className="text-accent">{countLabel}</span>
      </p>
      <Markdown
        html={body}
        className={cn(
          "leading-relaxed text-foreground/90",
          isMobile ? "mb-3 text-[13px]" : "mb-5 text-sm",
        )}
      />
      <button
        type="button"
        onClick={() => onEnter(0)}
        className={cn(
          "group flex w-full cursor-pointer items-center justify-between border border-accent/60 bg-accent/10 px-4 py-2.5 text-left transition-colors hover:border-accent hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent",
          isMobile ? "mb-3" : "mb-4",
        )}
      >
        <span className="data-label text-[10px] text-accent group-hover:text-foreground">
          {ctaLabel}
        </span>
        <span
          aria-hidden="true"
          className="font-mono text-xs text-accent transition-transform duration-300 group-hover:translate-x-0.5"
        >
          →
        </span>
      </button>

      {items.length > 0 && (
        <ol
          aria-label={`${eyebrow} index`}
          className={cn(
            "divide-y divide-hairline/60 border-t border-hairline/70",
            !isMobile && items.length > 6 && "max-h-56 overflow-y-auto pr-1",
          )}
          data-lenis-prevent
        >
          {items.map((item, index) => {
            const isHovered = hoveredIndex === index;
            return (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => onEnter(index)}
                  onPointerEnter={() => setHoveredEntry({ section: waypoint, index })}
                  onPointerLeave={() =>
                    setHoveredEntry(
                      hoveredEntry?.section === waypoint && hoveredEntry.index === index
                        ? null
                        : hoveredEntry,
                    )
                  }
                  onFocus={() => {
                    if (isIntroActive) setHoveredEntry({ section: waypoint, index });
                  }}
                  onBlur={() => setHoveredEntry(null)}
                  className={cn(
                    "group flex w-full cursor-pointer items-baseline justify-between gap-3 py-1.5 text-left transition-colors focus-visible:outline-none",
                    isHovered ? "text-accent" : "text-foreground/85 hover:text-accent",
                  )}
                >
                  <span className="flex min-w-0 items-baseline gap-2.5">
                    <span
                      className={cn(
                        "font-mono text-[10px] tabular-nums transition-colors",
                        isHovered ? "text-accent" : "text-muted-foreground group-hover:text-accent",
                      )}
                    >
                      {item.number}
                    </span>
                    <span className="truncate text-xs leading-snug">{item.title}</span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 font-mono text-[10px] transition-colors",
                      isHovered
                        ? "text-accent"
                        : "text-muted-foreground/80 group-hover:text-accent/90",
                    )}
                  >
                    {item.meta}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );

  return (
    <>
      {!isMobile ? (
        <Plate
          id={`${waypoint}-intro-plate`}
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
          isIntroPlate
          stop={waypoint}
          ariaHidden={!isLive}
          inert={!isLive}
          className="w-[400px] text-left"
          getState={() => latestState.current()}
        >
          {content}
        </Plate>
      ) : (
        <div
          ref={captionRef}
          data-lenis-prevent
          data-intro-plate="true"
          {...{ [JOURNEY_STOP_ATTRIBUTE]: waypoint }}
          aria-hidden={!isLive || undefined}
          inert={!isLive || undefined}
          className="pointer-events-none fixed inset-x-3 bottom-3 z-30 max-h-[42dvh] overflow-y-auto border border-hairline bg-background/75 px-3.5 py-3 opacity-0 backdrop-blur-[2px]"
        >
          <FrameCorners />
          {content}
        </div>
      )}
      {isMobile && anchors && (
        <svg
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-20 h-full w-full overflow-visible"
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
    </>
  );
}

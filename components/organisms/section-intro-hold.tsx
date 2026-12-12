"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { ActionCue } from "@/components/atoms/action-cue";
import { Markdown } from "@/components/atoms/markdown";
import { useJourney } from "@/components/organisms/journey-provider";
import { JOURNEY_STOP_ATTRIBUTE } from "@/lib/journey/plate-focus";
import { Plate } from "@/components/organisms/scene/plate-stage";
import { CaptionBox, CaptionLeaderLine, usePhoneCaption } from "@/components/organisms/phone-caption";
import { ITEM_PLATE_FIT_HEIGHT, type ItemAnchors } from "@/lib/journey/anchors";
import { introPlateState, sampleEntryView } from "@/lib/journey/entry-view";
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
  /** Eyebrow label, such as "Local Stellar Neighborhood" or "Deep sky". */
  eyebrow: string;
  /** Count label shown beside the eyebrow, such as "07 Projects". */
  countLabel: string;
  /** Rendered HTML intro copy from the section's markdown file. */
  body: string;
  /** Primary button label, such as "Start with the first project". */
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
  const { timeline, frame, entryViewRef, sceneMode, sceneReady, activeStop, hoveredEntry, setHoveredEntry } =
    useJourney();
  const isLive = sceneMode === "live" && sceneReady;
  const isIntroActive = isLive && activeStop === waypoint;

  const getState = () => {
    if (sceneMode !== "live") {
      return { opacity: 0, faceWeight: 0 };
    }
    const sample = sampleTimeline(timeline, frame.current.scrollScreens);
    const entryView = sampleEntryView(entryViewRef.current, performance.now());
    return introPlateState(sample, entryView, waypoint);
  };

  const latestState = useRef(getState);
  useLayoutEffect(() => {
    latestState.current = getState;
  });

  // Phones: the bottom caption fades with the Intro Plate state, joined to the overview center.
  const { captionRef, lineRef, dotRef } = usePhoneCaption({
    id: `${waypoint}-intro`,
    anchor: isMobile && anchors ? anchors.mobileLeaderAnchor : null,
    getOpacity: () => latestState.current().opacity,
  });

  const hoveredIndex = hoveredEntry?.section === waypoint ? hoveredEntry.index : null;
  const hintId = useId();

  const content = (
    <div data-intro-plate="true" className="text-left">
      <p className="data-label mb-3 flex items-center justify-between gap-3 text-[10px]">
        <span className="text-muted-foreground">{eyebrow}</span>
        <span className="text-accent">{countLabel}</span>
      </p>
      <Markdown
        html={body}
        className={cn(
          "text-foreground/90",
          isMobile ? "mb-2.5 text-[13px] leading-snug" : "mb-5 text-sm leading-relaxed",
        )}
      />
      <button
        type="button"
        onClick={() => onEnter(0)}
        className={cn("group block w-full cursor-pointer text-left", isMobile ? "mb-3" : "mb-5")}
      >
        <ActionCue
          label={ctaLabel}
          icon={ArrowRight}
          block
          className={cn("bg-accent/10", isMobile ? "py-2.5 text-[13px]" : "py-2.5")}
        />
      </button>

      {items.length > 0 && (
        <p id={hintId} className="mb-1.5 text-xs text-muted-foreground">
          Or jump to one:
        </p>
      )}
      {items.length > 0 && (
        <ol
          aria-label={`${eyebrow} index`}
          aria-describedby={hintId}
          className={cn(
            "border-t border-hairline/70",
            // Phones: two columns without the sky names, so the card stays short.
            isMobile ? "grid grid-cols-2 gap-x-3" : "divide-y divide-hairline/60",
          )}
        >
          {items.map((item, index) => {
            const isHovered = hoveredIndex === index;
            return (
              <li key={item.key} className={cn(isMobile && "border-b border-hairline/60")}>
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
                    "group flex w-full cursor-pointer items-center gap-3 px-2 text-left transition-colors focus-visible:bg-accent/10 focus-visible:-outline-offset-2",
                    isMobile ? "min-h-9 py-1.5" : "py-1.5",
                    isHovered ? "bg-accent/10 text-accent" : "text-foreground/85 hover:bg-accent/10 hover:text-accent",
                  )}
                >
                  <span className="flex min-w-0 items-baseline gap-2.5">
                    <span
                      className={cn(
                        "text-[10px] tabular-nums transition-colors",
                        isHovered ? "text-accent" : "text-muted-foreground group-hover:text-accent",
                      )}
                    >
                      {item.number}
                    </span>
                    <span className="truncate text-xs leading-snug">{item.title}</span>
                  </span>
                  {!isMobile && (
                    <>
                      <span
                        className={cn(
                          "ml-auto shrink-0 text-[10px] transition-colors",
                          isHovered
                            ? "text-accent"
                            : "text-muted-foreground/80 group-hover:text-accent/90",
                        )}
                      >
                        {item.meta}
                      </span>
                      <ChevronRight
                        aria-hidden="true"
                        className={cn(
                          "-ml-1 size-3.5 shrink-0 transition-[color,translate] duration-300",
                          isHovered
                            ? "text-accent motion-safe:translate-x-0.5"
                            : "text-muted-foreground group-hover:text-accent motion-safe:group-hover:translate-x-0.5",
                        )}
                      />
                    </>
                  )}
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
          align="top"
          fitHeight={ITEM_PLATE_FIT_HEIGHT}
          isIntroPlate
          stop={waypoint}
          className="w-[400px] text-left"
          getState={() => latestState.current()}
        >
          {content}
        </Plate>
      ) : (
        // Tall enough for the whole index on a phone: it scrolls only on a very short screen.
        <CaptionBox
          ref={captionRef}
          data-intro-plate="true"
          {...{ [JOURNEY_STOP_ATTRIBUTE]: waypoint }}
          className="bottom-3 max-h-[64dvh] bg-background/75"
        >
          {content}
        </CaptionBox>
      )}
      {isMobile && anchors && <CaptionLeaderLine lineRef={lineRef} dotRef={dotRef} />}
    </>
  );
}

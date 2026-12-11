"use client";

import type React from "react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { FrameCorners } from "@/components/atoms/frame";
import { useJourney } from "@/components/organisms/journey-provider";
import { JOURNEY_STOP_ATTRIBUTE } from "@/lib/journey/plate-focus";
import { itemHoldId } from "@/lib/journey/step-scroll";
import { Plate, usePlateStage } from "@/components/organisms/scene/plate-stage";
import type { ItemAnchors } from "@/lib/journey/anchors";
import { entryPlateState, sampleInspect } from "@/lib/journey/entry-inspect";
import type { ItemWaypointId } from "@/lib/journey/timeline";

interface ItemHoldProps {
  /** The Waypoint of the item: a Project or an Astrophoto. */
  waypoint: ItemWaypointId;
  /** The item's index in `order`. */
  index: number;
  /** A key that is unique on the page, such as `project-<slug>`. */
  id: string;
  /** The item's heading, visually hidden: the 3D heading in the scene shows it. */
  title: string;
  /** The id of the hidden heading, so the item's controls can name themselves by it. */
  titleId: string;
  /** The item's 3D anchors, or `null` before the live scene is ready. */
  anchors: ItemAnchors | null;
  isMobile: boolean;
  /** The classes of the Plate box on wide screens, such as its width. */
  plateClassName: string;
  /** The content of the Plate beside the star or object, on wide screens. */
  plate: React.ReactNode;
  /** The content of the bottom caption on phones (`< 768px`). */
  caption: React.ReactNode;
}

/**
 * One Project at its star or one Astrophoto at its object while being
 * inspected: a framed Plate on wide screens, or the fixed bottom caption on
 * phones (positioned cleanly above the EntryHud bar), joined to the star or
 * object by a leader line. Both fade and turn with cross-axis entry inspection.
 * A keyboard visitor who tabs into the Plate enters that entry automatically.
 */
export function ItemHold({
  waypoint,
  index,
  id,
  title,
  titleId,
  anchors,
  isMobile,
  plateClassName,
  plate,
  caption,
}: ItemHoldProps) {
  const { inspectRef, sceneMode, sceneReady } = useJourney();
  const stage = usePlateStage();
  const captionRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<SVGLineElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  // Every entry stays in the reading and Tab order: focus on one flies the camera to it.
  const isLive = sceneMode === "live" && sceneReady;

  const getState = () => {
    if (sceneMode !== "live") return { opacity: 0, faceWeight: 0 };
    return entryPlateState(sampleInspect(inspectRef.current, performance.now()), waypoint, index);
  };
  const latestState = useRef(getState);
  useLayoutEffect(() => {
    latestState.current = getState;
  });

  // Phones: the bottom caption fades with the entry Plate state.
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

  // Phones: a leader line joins the caption to the star or object.
  useEffect(() => {
    if (!isMobile || !anchors || !stage || !lineRef.current || !dotRef.current) return;
    const leaderId = `mobile-${id}`;
    return stage.registerLeader(leaderId, lineRef.current, dotRef.current, {
      id: leaderId,
      anchor: anchors.mobileLeaderAnchor,
      getOpacity: () => latestState.current().opacity,
      getOrigin: (size) => {
        const rect = captionRef.current?.getBoundingClientRect();
        return { x: size.width / 2, y: rect ? rect.top : size.height - 260 };
      },
    });
  }, [isMobile, anchors, stage, id]);

  return (
    <li>
      <h3 id={titleId} className="sr-only">
        {title}
      </h3>
      {!isMobile ? (
        <Plate
          id={`${id}-plate`}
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
          stop={itemHoldId(waypoint, index)}
          ariaHidden={!isLive}
          inert={!isLive}
          className={plateClassName}
          getState={() => latestState.current()}
        >
          {plate}
        </Plate>
      ) : (
        <div
          ref={captionRef}
          data-lenis-prevent
          {...{ [JOURNEY_STOP_ATTRIBUTE]: itemHoldId(waypoint, index) }}
          aria-hidden={!isLive || undefined}
          inert={!isLive || undefined}
          className="pointer-events-none fixed inset-x-3 bottom-[60px] z-30 max-h-[36dvh] overflow-y-auto border border-hairline bg-background/75 px-3.5 py-3 opacity-0 backdrop-blur-[2px]"
        >
          <FrameCorners />
          {caption}
        </div>
      )}
      {isMobile && anchors && (
        <svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-20 h-full w-full overflow-visible">
          <line ref={lineRef} stroke="var(--tick)" strokeWidth="1" strokeOpacity="0.65" style={{ opacity: 0 }} />
          <circle ref={dotRef} r="2.5" fill="var(--accent)" style={{ opacity: 0 }} />
        </svg>
      )}
    </li>
  );
}

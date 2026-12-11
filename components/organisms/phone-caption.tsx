"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { LABEL_OBSTACLE_MIN_OPACITY, usePlateStage } from "@/components/organisms/scene/plate-stage";
import type { Vec3 } from "@/lib/sky/vector";

interface PhoneCaptionOptions {
  /** A key that is unique on the page, for the leader line. */
  id: string;
  /** The object the leader line points to, or `null` to turn the caption's fade and line off. */
  anchor: Vec3 | null;
  /** The caption's live opacity (`0..1`), read every frame. */
  getOpacity: () => number;
  /** Where the leader line leaves the caption's top edge: its middle, or near its left end. */
  leaderFrom?: "center" | "left";
}

/**
 * The phone caption of a Hold (`< 768px`): fades the caption with its Plate
 * state every frame, joins it to its object with a leader line, and keeps
 * the scene labels from showing through it while it is active. Put the
 * returned `captionRef` on the caption and render `CaptionLeaderLine` with
 * the line and dot refs.
 */
export function usePhoneCaption({ id, anchor, getOpacity, leaderFrom = "center" }: PhoneCaptionOptions) {
  const stage = usePlateStage();
  const captionRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<SVGLineElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const latestOpacity = useRef(getOpacity);
  useLayoutEffect(() => {
    latestOpacity.current = getOpacity;
  });

  // The caption fades with its Plate state.
  useEffect(() => {
    if (!anchor) return;
    let raf = 0;
    const tick = () => {
      const el = captionRef.current;
      if (el) {
        const opacity = latestOpacity.current();
        el.style.opacity = opacity.toFixed(3);
        el.style.pointerEvents = opacity > 0.25 ? "auto" : "none";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [anchor]);

  // A leader line joins the caption's top edge to the object.
  useEffect(() => {
    if (!anchor || !stage || !lineRef.current || !dotRef.current) return;
    const leaderId = `mobile-${id}`;
    return stage.registerLeader(leaderId, lineRef.current, dotRef.current, {
      id: leaderId,
      anchor,
      getOpacity: () => latestOpacity.current(),
      getOrigin: (size) => {
        const rect = captionRef.current?.getBoundingClientRect();
        if (leaderFrom === "left") {
          return rect ? { x: rect.left + 40, y: rect.top } : { x: 52, y: size.height - 260 };
        }
        return { x: size.width / 2, y: rect ? rect.top : size.height - 240 };
      },
    });
  }, [anchor, stage, id, leaderFrom]);

  // The scene labels keep clear of the caption while it shows.
  useEffect(() => {
    if (!anchor || !stage) return;
    return stage.registerLabelObstacle(`caption-${id}`, () => {
      const el = captionRef.current;
      if (!el || latestOpacity.current() <= LABEL_OBSTACLE_MIN_OPACITY) return null;
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { left, top, right, bottom };
    });
  }, [anchor, stage, id]);

  return { captionRef, lineRef, dotRef };
}

/** The leader line and the dot at its object, drawn over the scene. */
export function CaptionLeaderLine({
  lineRef,
  dotRef,
  arrivalChrome = false,
}: {
  lineRef: RefObject<SVGLineElement | null>;
  dotRef: RefObject<SVGCircleElement | null>;
  /** True for the Hero caption's line: the Arrival hides it with the caption (see `globals.css`). */
  arrivalChrome?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      data-arrival-chrome={arrivalChrome ? "" : undefined}
      className="pointer-events-none fixed inset-0 z-20 h-full w-full overflow-visible"
    >
      <line ref={lineRef} stroke="var(--tick)" strokeWidth="1" strokeOpacity="0.65" style={{ opacity: 0 }} />
      <circle ref={dotRef} r="2.5" fill="var(--accent)" style={{ opacity: 0 }} />
    </svg>
  );
}

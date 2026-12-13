"use client";

import type React from "react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { FrameCorners } from "@/shared/ui/frame";
import { LABEL_OBSTACLE_MIN_OPACITY, LeaderLine, usePlateStage } from "@/features/journey/scene/plate-stage";
import type { Globe } from "@/features/journey/lib/globe-point";
import type { Vec3 } from "@/features/sky/lib/vector";
import { cn } from "@/shared/lib/utils";

interface CaptionBoxProps extends React.ComponentProps<"div"> {
  /** The classes of the inner box that scrolls, such as its padding. */
  contentClassName?: string;
}

/**
 * The framed box of a phone caption, fixed above the bottom of the screen.
 * Give it a `max-h-*` class: a taller content scrolls in an inner box, so
 * the corner ticks, which sit 1px outside the border, never make the caption
 * scroll sideways. Put `usePhoneCaption`'s `captionRef` on it as `ref`.
 */
export function CaptionBox({ className, contentClassName, children, ...props }: CaptionBoxProps) {
  return (
    <div
      data-lenis-prevent
      {...props}
      className={cn(
        "pointer-events-none fixed inset-x-3 z-30 flex flex-col border border-hairline opacity-0 backdrop-blur-[2px]",
        className,
      )}
    >
      <FrameCorners />
      <div className={cn("min-h-0 overflow-y-auto overscroll-contain px-3.5 py-3", contentClassName)}>
        {children}
      </div>
    </div>
  );
}

interface PhoneCaptionOptions {
  /** A key that is unique on the page, for the leader line. */
  id: string;
  /** The object the leader line points to, or `null` to turn the caption's fade and line off. */
  anchor: Vec3 | null;
  /** The caption's live opacity (`0..1`), read every frame. */
  getOpacity: () => number;
  /** Where the leader line leaves the caption's top edge: its middle, or near its left end. */
  leaderFrom?: "center" | "left";
  /** The globe that `anchor` sits on: the line points to its visible edge while the anchor is on the far side. */
  globe?: Globe;
}

/**
 * The phone caption of a Hold (`< 768px`): fades the caption with its Plate
 * state every frame, joins it to its object with a leader line, and keeps
 * the scene labels from showing through it while it is active. Put the
 * returned `captionRef` on the caption and render `CaptionLeaderLine` with
 * the line and dot refs.
 */
export function usePhoneCaption({ id, anchor, getOpacity, leaderFrom = "center", globe }: PhoneCaptionOptions) {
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
      globe,
      getOpacity: () => latestOpacity.current(),
      getOrigin: (size) => {
        const rect = captionRef.current?.getBoundingClientRect();
        if (leaderFrom === "left") {
          return rect ? { x: rect.left + 40, y: rect.top } : { x: 52, y: size.height - 260 };
        }
        return { x: size.width / 2, y: rect ? rect.top : size.height - 240 };
      },
    });
  }, [anchor, stage, id, leaderFrom, globe]);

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
export const CaptionLeaderLine = LeaderLine;

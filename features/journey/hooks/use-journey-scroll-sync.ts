"use client";

/* eslint-disable react-hooks/preserve-manual-memoization -- `updateScroll`'s
   deps deliberately list the shared ref objects, not their `.current`
   values (the refs are stable; `.current` changes must not recreate the
   callback), which the compiler's inferred deps cannot match. */
import { useCallback, useEffect, useRef } from "react";
import { useLenis } from "lenis/react";
import { currentWaypoint, journeyProgress } from "@/features/journey/lib/progress";
import { sampleTimeline } from "@/features/journey/lib/timeline";
import {
  resolveActiveStop,
  type ControlledStopId,
} from "@/features/journey/lib/step-scroll";
import { entryViewSection } from "@/features/journey/lib/entry-view";
import type { WaypointId } from "@/features/journey/lib/waypoints";
import type { JourneyFrameState } from "../organisms/journey-provider";
import type { JourneyProviderState } from "./journey-provider-state";
import type { useEntryLifecycle } from "./use-entry-lifecycle";
import type { useSectionHash } from "./use-section-hash";
import type { useStepScrollState } from "./use-step-scroll-state";

/**
 * Scroll sync: owns the frame/progress refs, turns the Lenis (or native)
 * scroll position into Journey progress and stop state in `updateScroll`,
 * keeps the provider-owned `lenisRef` synced with the `useLenis` instance,
 * releases the direct-flight target lock when the visitor interrupts, and
 * smooths the scroll velocity in a rAF loop. The measurement hook feeds it
 * through `updateScroll`; step-scroll reads the flight flag through
 * `isFlightActive`/`setFlightActive` instead of writing the frame itself.
 */
export function useJourneyScrollSync(
  providerState: Pick<
    JourneyProviderState,
    | "mode"
    | "timeline"
    | "anchoredEnd"
    | "holdRanges"
    | "controlledStopsRef"
    | "waypointsRef"
    | "verticalStopRef"
    | "currentSectionRef"
    | "lenisRef"
    | "setCurrent"
    | "setVerticalStop"
  >,
  entryApi: ReturnType<typeof useEntryLifecycle>,
  hashApi: ReturnType<typeof useSectionHash>,
  stepStateApi: ReturnType<typeof useStepScrollState>,
) {
  const {
    mode,
    timeline,
    anchoredEnd,
    holdRanges,
    controlledStopsRef,
    waypointsRef,
    verticalStopRef,
    currentSectionRef,
    lenisRef,
    setCurrent,
    setVerticalStop,
  } = providerState;
  const { clearEntryView, settleEntryViewNow } = entryApi;
  const { releaseDirectTarget } = hashApi;
  const { syncStepStateFromScroll } = stepStateApi;

  const progress = useRef({ from: 0, to: 0, t: 0 });
  const frame = useRef<JourneyFrameState>({
    scrollScreens: 0,
    speedScreensPerSec: 0,
    inAnchoredStretch: false,
    isFlightActive: false,
  });

  const setFlightActive = useCallback((active: boolean) => {
    frame.current.isFlightActive = active;
  }, []);
  const isFlightActive = useCallback(() => frame.current.isFlightActive, []);

  const updateScroll = useCallback(
    (scrollPx: number) => {
      const vh = Math.max(window.innerHeight, 1);
      const scrollScreens = Math.max(scrollPx / vh, 0);
      const liveAnchored = mode === "live";

      frame.current.scrollScreens = scrollScreens;
      frame.current.inAnchoredStretch = liveAnchored;

      if (liveAnchored) {
        const synced = syncStepStateFromScroll(
          controlledStopsRef.current,
          scrollPx,
          performance.now(),
        );
        frame.current.isFlightActive = synced.flight !== null;
      } else {
        frame.current.isFlightActive = false;
      }

      progress.current = journeyProgress(scrollPx, holdRanges.current);

      let nextIdx = currentWaypoint(progress.current);
      if (liveAnchored) {
        const sample = sampleTimeline(timeline, Math.min(scrollScreens, anchoredEnd));
        const wpId: WaypointId =
          sample.span.kind === "hold"
            ? sample.span.waypoint
            : sample.t < 0.5
              ? sample.span.from
              : sample.span.to;
        const idx = waypointsRef.current.findIndex((w) => w.sectionId === wpId);
        if (idx >= 0) nextIdx = idx;
      }
      setCurrent(nextIdx);

      const nextWpId: WaypointId = waypointsRef.current[nextIdx]?.sectionId ?? "home";
      if (waypointsRef.current.length > 0) {
        currentSectionRef.current = nextWpId;
      }
      const nextStop: ControlledStopId = liveAnchored
        ? resolveActiveStop(timeline, scrollScreens, nextWpId)
        : nextWpId;
      verticalStopRef.current = nextStop;
      setVerticalStop(nextStop);

      // If the visitor scrolled outside the open Entry's Section Hold (e.g. native scrollbar drag), release the Entry view.
      const openSection = entryViewSection(settleEntryViewNow(performance.now()));
      if (openSection !== null) {
        const hold = timeline.holdOf(openSection);
        const outsideHold =
          !hold || scrollScreens < hold.start - 0.15 || scrollScreens > hold.end + 0.15;
        if (outsideHold) {
          clearEntryView();
        }
      }
    },
    [
      mode,
      timeline,
      anchoredEnd,
      clearEntryView,
      settleEntryViewNow,
      syncStepStateFromScroll,
      controlledStopsRef,
      currentSectionRef,
      holdRanges,
      setCurrent,
      setVerticalStop,
      verticalStopRef,
      waypointsRef,
    ],
  );

  const lenis = useLenis(
    (instance) => {
      updateScroll(instance.scroll);
      if (instance.isScrolling === "native") {
        releaseDirectTarget();
      }
    },
    [updateScroll, releaseDirectTarget],
  );
  useEffect(() => {
    lenisRef.current = lenis;
  }, [lenis, lenisRef]);

  // If the visitor interrupts a click-scroll in static mode with wheel or touch, release the target lock.
  useEffect(() => {
    if (!lenis || mode === "live") return;
    return lenis.on("virtual-scroll", releaseDirectTarget);
  }, [lenis, mode, releaseDirectTarget]);

  // Smoothly measure scroll velocity and decay it cleanly to 0 when the visitor stops scrolling.
  useEffect(() => {
    let raf = 0;
    let lastScreens = frame.current.scrollScreens;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const vh = Math.max(window.innerHeight, 1);
      const currentScreens = Math.max(window.scrollY / vh, 0);
      const dt = Math.max((now - lastTime) / 1000, 1e-3);
      const rawSpeed = (currentScreens - lastScreens) / dt;
      frame.current.speedScreensPerSec +=
        (rawSpeed - frame.current.speedScreensPerSec) * Math.min(dt * 10, 1);
      if (Math.abs(frame.current.speedScreensPerSec) < 0.002 && Math.abs(rawSpeed) < 0.001) {
        frame.current.speedScreensPerSec = 0;
      }
      lastScreens = currentScreens;
      lastTime = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return { updateScroll, frame, progress, setFlightActive, isFlightActive };
}

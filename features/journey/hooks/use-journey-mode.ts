"use client";

/* eslint-disable react-hooks/immutability, react-hooks/preserve-manual-memoization -- the hooks mutate the provider-owned refs
   in the shared bag by design (ticket 12); arriving via props, the rules treat them
   as immutable/render-derived, which does not hold for the ref bag. */
import { useCallback, useEffect, useRef } from "react";
import { useLenis } from "lenis/react";
import { currentWaypoint, journeyProgress, sectionHoldRanges } from "@/features/journey/lib/progress";
import { sampleTimeline } from "@/features/journey/lib/timeline";
import {
  buildControlledStops,
  createStepScrollState,
  resolveActiveStop,
  syncStopFromScroll,
  type ControlledStopId,
} from "@/features/journey/lib/step-scroll";
import { settleEntryView, entryViewSection } from "@/features/journey/lib/entry-view";
import { WAYPOINTS, type WaypointId } from "@/features/journey/lib/waypoints";
import type { JourneyBag } from "./journey-bag";
import type { useEntryLifecycle } from "./use-entry-lifecycle";
import type { useSectionHash } from "./use-section-hash";

/**
 * Scene mode and measurement: scene-ready/failure and accessible-mode
 * callbacks, `updateScroll`, the Lenis wiring (including the static-mode
 * virtual-scroll interrupt, kept beside `useLenis`), the scroll-velocity
 * smoothing, and the measure effect that feeds the step-scroll state.
 * Owns the Lenis ref, created beside `useLenis` and returned for the
 * step-scroll Flights.
 */
export function useJourneyMode(
  bag: JourneyBag,
  entryApi: ReturnType<typeof useEntryLifecycle>,
  hashApi: ReturnType<typeof useSectionHash>,
) {
  const {
    mode,
    timeline,
    anchoredEnd,
    frame,
    progress,
    stepStateRef,
    controlledStopsRef,
    holdRanges,
    waypointsRef,
    verticalStopRef,
    currentSectionRef,
    entryViewRef,
    setCurrent,
    setVerticalStop,
    setWaypoints,
    setSceneFailed,
    setSceneReady,
    updateAccessibleMode,
  } = bag;
  const { clearEntryView, resetEntryView } = entryApi;
  const { releaseDirectTarget } = hashApi;

  const reportSceneFailure = useCallback(() => {
    setSceneFailed(true);
    clearEntryView();
  }, [clearEntryView, setSceneFailed]);
  const markSceneReady = useCallback(() => setSceneReady(true), [setSceneReady]);
  const setAccessibleMode = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        setSceneReady(false);
        clearEntryView();
      }
      updateAccessibleMode(enabled);
    },
    [updateAccessibleMode, clearEntryView, setSceneReady],
  );

  // Keep entryViewRef clean if WebGL/mode leaves live mode outside explicit toggles.
  useEffect(() => {
    if (mode !== "live") resetEntryView();
  }, [mode, resetEntryView]);

  const updateScroll = useCallback(
    (scrollPx: number) => {
      const vh = Math.max(window.innerHeight, 1);
      const scrollScreens = Math.max(scrollPx / vh, 0);
      const liveAnchored = mode === "live";

      frame.current.scrollScreens = scrollScreens;
      frame.current.inAnchoredStretch = liveAnchored;

      if (liveAnchored) {
        stepStateRef.current = syncStopFromScroll(
          stepStateRef.current,
          controlledStopsRef.current,
          scrollPx,
          performance.now(),
        );
        frame.current.isFlightActive = stepStateRef.current.flight !== null;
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
      const openSection = entryViewSection(settleEntryView(entryViewRef, performance.now()));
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
      controlledStopsRef,
      currentSectionRef,
      entryViewRef,
      frame,
      holdRanges,
      progress,
      setCurrent,
      setVerticalStop,
      stepStateRef,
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
  const lenisRef = useRef(lenis);
  useEffect(() => {
    lenisRef.current = lenis;
  }, [lenis]);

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
  }, [frame]);

  useEffect(() => {
    const measure = () => {
      const present = WAYPOINTS.flatMap((waypoint) => {
        const element = document.getElementById(waypoint.sectionId);
        return element ? [{ waypoint, element }] : [];
      });
      const viewportHeight = window.innerHeight;
      const maxScroll = Math.max(document.documentElement.scrollHeight - viewportHeight, 0);

      if (mode === "live") {
        const homeHold = timeline.holdOf("home")!;
        const aboutHold = timeline.holdOf("about")!;
        const skillsHold = timeline.holdById("hold-skills")!;
        const projectsHold = timeline.holdOf("projects")!;
        const astrophotosHold = timeline.holdOf("astrophotos");
        const contactHold = timeline.holdOf("contact")!;
        holdRanges.current = present.map(({ waypoint, element }) => {
          if (waypoint.sectionId === "home") {
            return {
              start: Math.min(homeHold.start * viewportHeight, maxScroll),
              end: Math.min(homeHold.end * viewportHeight, maxScroll),
            };
          }
          if (waypoint.sectionId === "about") {
            return {
              start: Math.min(aboutHold.start * viewportHeight, maxScroll),
              end: Math.min(skillsHold.end * viewportHeight, maxScroll),
            };
          }
          if (waypoint.sectionId === "projects") {
            return {
              start: Math.min(projectsHold.start * viewportHeight, maxScroll),
              end: Math.min(projectsHold.end * viewportHeight, maxScroll),
            };
          }
          if (waypoint.sectionId === "astrophotos" && astrophotosHold) {
            return {
              start: Math.min(astrophotosHold.start * viewportHeight, maxScroll),
              end: Math.min(astrophotosHold.end * viewportHeight, maxScroll),
            };
          }
          if (waypoint.sectionId === "contact") {
            return {
              start: Math.min(contactHold.start * viewportHeight, maxScroll),
              end: Math.min(contactHold.end * viewportHeight, maxScroll),
            };
          }
          const rect = element.getBoundingClientRect();
          const top = rect.top + window.scrollY;
          const start = Math.min(top, maxScroll);
          const end = Math.min(Math.max(start, top + rect.height - viewportHeight), maxScroll);
          return { start, end };
        });
        controlledStopsRef.current = buildControlledStops({
          timeline,
          viewportHeight,
          maxScrollPx: maxScroll,
        });
      } else {
        const boxes = present.map(({ element }) => {
          const rect = element.getBoundingClientRect();
          return { top: rect.top + window.scrollY, height: rect.height };
        });
        holdRanges.current = sectionHoldRanges(boxes, viewportHeight, maxScroll);
        controlledStopsRef.current = [];
        stepStateRef.current = createStepScrollState(0);
        frame.current.isFlightActive = false;
      }

      const nextWaypoints = present.map(({ waypoint }) => waypoint);
      waypointsRef.current = nextWaypoints;
      setWaypoints((previous) => {
        const same =
          previous.length === nextWaypoints.length &&
          previous.every((w, i) => w === nextWaypoints[i]);
        return same ? previous : nextWaypoints;
      });
      updateScroll(window.scrollY);
    };

    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [mode, timeline, anchoredEnd, updateScroll, controlledStopsRef, frame, holdRanges, setWaypoints, stepStateRef, waypointsRef]);

  return { lenisRef, reportSceneFailure, markSceneReady, setAccessibleMode };
}

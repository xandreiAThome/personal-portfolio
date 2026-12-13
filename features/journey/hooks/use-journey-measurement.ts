"use client";

import { useEffect } from "react";
import { sectionHoldRanges } from "@/features/journey/lib/progress";
import {
  buildControlledStops,
} from "@/features/journey/lib/step-scroll";
import { WAYPOINTS } from "@/features/journey/lib/waypoints";
import type { JourneyProviderState } from "./journey-provider-state";
import type { useJourneyScrollSync } from "./use-journey-scroll-sync";
import type { useStepScrollState } from "./use-step-scroll-state";

/**
 * Measurement: watches the page (body `ResizeObserver` + window resize) and
 * builds the hold ranges, controlled stops, and present waypoints the
 * scroll sync and step-scroll consume, then re-syncs the scroll position.
 * In static mode it also resets the step-scroll state and the flight flag
 * through their owning hooks.
 */
export function useJourneyMeasurement(
  providerState: Pick<
    JourneyProviderState,
    | "mode"
    | "timeline"
    | "anchoredEnd"
    | "holdRanges"
    | "controlledStopsRef"
    | "waypointsRef"
    | "setWaypoints"
  >,
  scrollSyncApi: ReturnType<typeof useJourneyScrollSync>,
  stepStateApi: ReturnType<typeof useStepScrollState>,
) {
  const {
    mode,
    timeline,
    anchoredEnd,
    holdRanges,
    controlledStopsRef,
    waypointsRef,
    setWaypoints,
  } = providerState;
  const { updateScroll, setFlightActive } = scrollSyncApi;
  const { resetStepState } = stepStateApi;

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
        resetStepState();
        setFlightActive(false);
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
  }, [
    mode,
    timeline,
    anchoredEnd,
    updateScroll,
    setFlightActive,
    resetStepState,
    controlledStopsRef,
    holdRanges,
    setWaypoints,
    waypointsRef,
  ]);
}

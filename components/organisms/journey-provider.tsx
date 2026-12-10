"use client";

import type React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useLenis } from "lenis/react";
import { CLICK_SCROLL } from "@/lib/motion";
import {
  currentWaypoint,
  journeyProgress,
  sectionStops,
  type JourneyProgress,
  type Stop,
} from "@/lib/journey/progress";
import { WAYPOINTS, type Waypoint } from "@/lib/journey/waypoints";

interface Journey {
  /** The Waypoints whose Section is on the page, in Journey order. */
  waypoints: readonly Waypoint[];
  /**
   * The Journey progress for the current scroll position. It changes on every
   * scroll frame without a re-render, so read it in an animation frame.
   */
  progress: RefObject<JourneyProgress>;
  /** The index in `waypoints` of the Waypoint the visitor is at. */
  current: number;
  /** Scrolls to the Section of a Waypoint, so the camera flies there. */
  flyTo: (index: number) => void;
}

const JourneyContext = createContext<Journey | null>(null);

export function useJourney() {
  const journey = useContext(JourneyContext);
  if (!journey) throw new Error("useJourney must be used inside <JourneyProvider>");
  return journey;
}

/**
 * Turns the Lenis scroll position into Journey progress. The Journey visits
 * the Sections that are on the page, in Waypoint order.
 */
export function JourneyProvider({ children }: { children: React.ReactNode }) {
  const [waypoints, setWaypoints] = useState<readonly Waypoint[]>([]);
  const [current, setCurrent] = useState(0);
  const stops = useRef<Stop[]>([]);
  const progress = useRef<JourneyProgress>({ from: 0, to: 0, t: 0 });

  const update = useCallback((scroll: number) => {
    progress.current = journeyProgress(scroll, stops.current);
    setCurrent(currentWaypoint(progress.current));
  }, []);

  const lenis = useLenis((instance) => update(instance.scroll), [update]);

  useEffect(() => {
    const measure = () => {
      const present = WAYPOINTS.flatMap((waypoint) => {
        const element = document.getElementById(waypoint.sectionId);
        return element ? [{ waypoint, element }] : [];
      });
      const boxes = present.map(({ element }) => {
        const rect = element.getBoundingClientRect();
        return { top: rect.top + window.scrollY, height: rect.height };
      });
      const viewportHeight = window.innerHeight;
      const maxScroll = document.documentElement.scrollHeight - viewportHeight;
      stops.current = sectionStops(boxes, viewportHeight, maxScroll);
      setWaypoints((previous) => {
        const next = present.map(({ waypoint }) => waypoint);
        const same =
          previous.length === next.length && previous.every((w, i) => w === next[i]);
        return same ? previous : next;
      });
      update(window.scrollY);
    };

    // The observer also calls `measure` once when it starts.
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [update]);

  const flyTo = useCallback(
    (index: number) => {
      const stop = stops.current[index];
      if (!stop) return;
      if (lenis) lenis.scrollTo(stop.start, CLICK_SCROLL);
      else window.scrollTo({ top: stop.start, behavior: "smooth" });
    },
    [lenis],
  );

  const journey = useMemo(
    () => ({ waypoints, progress, current, flyTo }),
    [waypoints, current, flyTo],
  );

  return <JourneyContext.Provider value={journey}>{children}</JourneyContext.Provider>;
}

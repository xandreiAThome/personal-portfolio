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
import { clickScrollTo } from "@/lib/motion";
import {
  currentWaypoint,
  journeyProgress,
  sectionHoldRanges,
  type JourneyProgress,
  type HoldRange,
} from "@/lib/journey/progress";
import { WAYPOINTS, type Waypoint } from "@/lib/journey/waypoints";
import { useReducedMotion, useWebGL } from "@/lib/browser-support";
import { homeSkyTime, sceneMode, type SceneMode } from "@/lib/scene-mode";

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
  /**
   * The moment of the sky above Manila that the Home Sky shows: the moment of
   * the visit in the live scene, or the capture time of the static image.
   */
  skyTime: Date;
  /** What the backdrop shows: the live scene, its static image, or nothing yet. */
  sceneMode: SceneMode;
  /** Tells that the live scene broke, so the static image shows instead. */
  reportSceneFailure: () => void;
  /**
   * The index, in `order`, of the Astrophoto in the middle of the screen. At
   * the Astrophotos Waypoint, the camera turns toward its object.
   */
  activeAstrophoto: number;
  setActiveAstrophoto: (index: number) => void;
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
  const [activeAstrophoto, setActiveAstrophoto] = useState(0);
  // Nothing renders this on the server, so the server's time does not reach the page.
  const [visitTime] = useState(readVisitTime);
  const webgl = useWebGL();
  const reducedMotion = useReducedMotion();
  const [sceneFailed, setSceneFailed] = useState(false);
  const mode = sceneMode({ webgl, reducedMotion, failed: sceneFailed });
  const skyTime = homeSkyTime(mode, visitTime);
  const reportSceneFailure = useCallback(() => setSceneFailed(true), []);
  const holdRanges = useRef<HoldRange[]>([]);
  const progress = useRef<JourneyProgress>({ from: 0, to: 0, t: 0 });

  const update = useCallback((scroll: number) => {
    progress.current = journeyProgress(scroll, holdRanges.current);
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
      holdRanges.current = sectionHoldRanges(boxes, viewportHeight, maxScroll);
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
      const holdRange = holdRanges.current[index];
      if (holdRange) clickScrollTo(lenis, holdRange.start);
    },
    [lenis],
  );

  const journey = useMemo(
    () => ({
      waypoints,
      progress,
      current,
      flyTo,
      skyTime,
      sceneMode: mode,
      reportSceneFailure,
      activeAstrophoto,
      setActiveAstrophoto,
    }),
    [waypoints, current, flyTo, skyTime, mode, reportSceneFailure, activeAstrophoto],
  );

  return <JourneyContext.Provider value={journey}>{children}</JourneyContext.Provider>;
}

/**
 * Now, or the time in the `sky-time` URL parameter (any time `Date` reads,
 * such as `?sky-time=2026-12-10T14:00:00Z`), to compare the Home Sky with a
 * planetarium app.
 */
function readVisitTime(): Date {
  if (typeof window === "undefined") return new Date();
  const wanted = new URLSearchParams(window.location.search).get("sky-time");
  const time = wanted ? new Date(wanted) : new Date();
  return Number.isNaN(time.getTime()) ? new Date() : time;
}

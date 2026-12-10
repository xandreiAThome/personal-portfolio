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
  type HoldRange,
  type JourneyProgress,
} from "@/lib/journey/progress";
import {
  buildTimeline,
  sampleTimeline,
  type JourneyTimeline,
} from "@/lib/journey/timeline";
import {
  buildControlledStops,
  canScrollInDirection,
  completeFlight,
  createStepScrollState,
  flightDurationSec,
  flightEasing,
  handleStepGesture,
  PROJECTS_BOUNDARY_TOLERANCE_PX,
  requestDirectFlight,
  resolveActiveStop,
  SETTLE_COOLDOWN_MS,
  shouldBypassStepScroll,
  syncStopFromScroll,
  type ControlledStop,
  type ControlledStopId,
  type JourneyStopId,
  type ScrollDirection,
  type StepScrollState,
} from "@/lib/journey/step-scroll";
import { WAYPOINTS, type Waypoint, type WaypointId } from "@/lib/journey/waypoints";
import { useAccessibleMode, useReducedMotion, useWebGL } from "@/lib/browser-support";
import {
  homeSkyTime,
  sceneMode,
  showAccessibleModeOption,
  type SceneMode,
} from "@/lib/scene-mode";
import { sceneLayout, type SceneLayout } from "@/lib/sky/layout";
import { PlateStageProvider } from "@/components/organisms/scene/plate-stage";

export interface JourneyFrameState {
  /** Current vertical scroll in viewport screen heights (`scrollY / innerHeight`). */
  scrollScreens: number;
  /** Signed smoothed scroll speed in screen heights per second. */
  speedScreensPerSec: number;
  /** Opacity of the 40% dark dim layer (`0` in Hero -> About, `1` for Projects -> Contact). */
  dimWeight: number;
  /** True while the timeline owns the camera (Hero Hold, Flight 1, About Hold in live mode). */
  inAnchoredStretch: boolean;
  /** True while a controlled step-scroll Flight is actively animating. */
  isFlightActive: boolean;
}

interface Journey {
  /** The Waypoints whose Section is on the page, in Journey order. */
  waypoints: readonly Waypoint[];
  /** Full timeline of alternating Holds and Flights in screen heights. */
  timeline: JourneyTimeline;
  /**
   * The Journey progress for the current scroll position. It changes on every
   * scroll frame without a re-render, so read it in an animation frame.
   */
  progress: RefObject<JourneyProgress>;
  /** Frame-by-frame scroll/timeline metrics read in `useFrame` and `rAF` without re-renders. */
  frame: RefObject<JourneyFrameState>;
  /** The index in `waypoints` of the Waypoint the visitor is at. */
  current: number;
  /** Active Journey stop id, including the Skill Constellation sub-stop (`skills`). */
  activeStop: JourneyStopId;
  /** Scrolls to the Hold of a Waypoint by index, so the camera flies there. */
  flyTo: (index: number) => void;
  /** Scrolls to the Hold of a Waypoint by Section id, so the camera flies there. */
  flyToSection: (sectionId: WaypointId) => void;
  /** Flies directly to any Journey stop (`home`, `about`, `skills`, `projects`, `astrophotos`, `contact`). */
  flyToStop: (stopId: JourneyStopId) => void;
  /**
   * The moment of the sky above Manila that the Home Sky shows: the moment of
   * the visit in the live scene, or the capture time of the static image.
   */
  skyTime: Date;
  /** Shared sky layout for `skyTime`, computed once in live mode. */
  layout: SceneLayout | null;
  /** What the backdrop shows: the live scene, its static image, or nothing yet. */
  sceneMode: SceneMode;
  /** True when the visitor explicitly opted into the static accessible mode. */
  accessibleMode: boolean;
  /** Switches between the live 3D Journey and static accessible mode. */
  setAccessibleMode: (enabled: boolean) => void;
  /** True when OS reduced motion is detected and the live 3D scene is supported. */
  canToggleAccessibleMode: boolean;
  /** True once the WebGL canvas has initialized and drawn. */
  sceneReady: boolean;
  /** Called by SceneBackdrop when the WebGL scene is ready to fade in. */
  markSceneReady: () => void;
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

interface JourneyProviderProps {
  projectCount?: number;
  astrophotoCount?: number;
  children: React.ReactNode;
}

/**
 * Turns the Lenis scroll position into Journey progress and timeline state.
 * The Hero -> About stretch is driven by the pure Journey timeline in screen
 * heights; Projects, Astrophotos, and Contact below About keep their DOM-measured
 * hold ranges until tickets 08–10 replace them.
 */
export function JourneyProvider({
  projectCount = 7,
  astrophotoCount = 3,
  children,
}: JourneyProviderProps) {
  const [waypoints, setWaypoints] = useState<readonly Waypoint[]>([]);
  const [current, setCurrent] = useState(0);
  const [activeStop, setActiveStop] = useState<JourneyStopId>("home");
  const [activeAstrophoto, setActiveAstrophoto] = useState(0);
  const [visitTime] = useState(readVisitTime);
  const webgl = useWebGL();
  const reducedMotion = useReducedMotion();
  const [accessibleMode, updateAccessibleMode] = useAccessibleMode();
  const [sceneFailed, setSceneFailed] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const mode = sceneMode({ webgl, accessibleMode, failed: sceneFailed });
  const canToggleAccessibleMode = showAccessibleModeOption({
    webgl,
    reducedMotion,
    failed: sceneFailed,
  });
  const skyTime = homeSkyTime(mode, visitTime);
  const reportSceneFailure = useCallback(() => setSceneFailed(true), []);
  const markSceneReady = useCallback(() => setSceneReady(true), []);
  const setAccessibleMode = useCallback(
    (enabled: boolean) => {
      if (enabled) setSceneReady(false);
      updateAccessibleMode(enabled);
    },
    [updateAccessibleMode],
  );
  const effectiveSceneReady = mode === "live" && sceneReady;

  const timeline = useMemo(
    () => buildTimeline({ projectCount, astrophotoCount }),
    [projectCount, astrophotoCount],
  );
  const layout = useMemo(
    () => (mode === "live" ? sceneLayout(skyTime) : null),
    [mode, skyTime],
  );

  const holdRanges = useRef<HoldRange[]>([]);
  const waypointsRef = useRef<readonly Waypoint[]>([]);
  const controlledStopsRef = useRef<readonly ControlledStop[]>([]);
  const stepStateRef = useRef<StepScrollState>(createStepScrollState(0));
  const flightTokenRef = useRef(0);
  const activeStopRef = useRef<JourneyStopId>("home");
  const progress = useRef<JourneyProgress>({ from: 0, to: 0, t: 0 });
  const frame = useRef<JourneyFrameState>({
    scrollScreens: 0,
    speedScreensPerSec: 0,
    dimWeight: 0,
    inAnchoredStretch: false,
    isFlightActive: false,
  });

  const skillsHoldEnd = timeline.holdById("hold-skills")?.end ?? 7.0;

  const updateScroll = useCallback(
    (scrollPx: number) => {
      const vh = Math.max(window.innerHeight, 1);
      const scrollScreens = Math.max(scrollPx / vh, 0);
      const liveAnchored = mode === "live";

      frame.current.scrollScreens = scrollScreens;
      frame.current.inAnchoredStretch = liveAnchored && scrollScreens < skillsHoldEnd;
      frame.current.dimWeight = liveAnchored
        ? Math.min(Math.max((scrollScreens - skillsHoldEnd) / 0.75, 0), 1)
        : 1;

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
      if (liveAnchored && scrollScreens <= skillsHoldEnd + 0.005) {
        const sample = sampleTimeline(timeline, Math.min(scrollScreens, skillsHoldEnd));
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
      const nextStop: JourneyStopId = liveAnchored
        ? resolveActiveStop(timeline, scrollScreens, nextWpId)
        : nextWpId;
      activeStopRef.current = nextStop;
      setActiveStop(nextStop);
    },
    [mode, timeline, skillsHoldEnd],
  );

  const lenis = useLenis((instance) => updateScroll(instance.scroll), [updateScroll]);
  const lenisRef = useRef(lenis);
  useEffect(() => {
    lenisRef.current = lenis;
  }, [lenis]);

  const executeFlight = useCallback(
    (targetPx: number, durationSec: number, isControlled: boolean) => {
      const token = ++flightTokenRef.current;
      frame.current.isFlightActive = true;
      const instance = lenisRef.current;
      if (instance) {
        instance.scrollTo(targetPx, {
          duration: durationSec,
          easing: flightEasing,
          force: true,
          onComplete: () => {
            if (flightTokenRef.current !== token) return;
            if (isControlled) {
              stepStateRef.current = completeFlight(
                stepStateRef.current,
                controlledStopsRef.current,
                performance.now(),
              );
            }
            frame.current.isFlightActive = false;
          },
        });
      } else {
        window.scrollTo({ top: targetPx, behavior: "smooth" });
        if (isControlled) {
          stepStateRef.current = completeFlight(
            stepStateRef.current,
            controlledStopsRef.current,
            performance.now() + Math.round(durationSec * 1000),
          );
        }
        frame.current.isFlightActive = false;
      }
    },
    [],
  );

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
          const rect = element.getBoundingClientRect();
          const top = rect.top + window.scrollY;
          const start = Math.min(top, maxScroll);
          const end = Math.min(Math.max(start, top + rect.height - viewportHeight), maxScroll);
          return { start, end };
        });
        const projectsEl = document.getElementById("projects");
        const projectsTopPx = projectsEl
          ? projectsEl.getBoundingClientRect().top + window.scrollY
          : (skillsHold.end + 1) * viewportHeight;
        controlledStopsRef.current = buildControlledStops({
          timeline,
          viewportHeight,
          projectsTopPx,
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
  }, [mode, timeline, updateScroll]);

  // Attach controlled step-scroll listeners (wheel, touch swipe, keyboard) in live 3D mode.
  useEffect(() => {
    if (mode !== "live") return;

    const TOUCH_SWIPE_THRESHOLD_PX = 40;
    let touchStart: {
      x: number;
      y: number;
      target: EventTarget | null;
      handled: boolean;
    } | null = null;

    const hasOpenDialog = () => document.querySelector('[role="dialog"]') !== null;
    const isInOpenMenu = (target: EventTarget | null) =>
      target instanceof Element && target.closest('[role="menu"]') !== null;
    const hasScrollableAncestor = (target: EventTarget | null, direction: ScrollDirection) => {
      let node = target instanceof Element ? target : null;
      while (node && node !== document.body && node !== document.documentElement) {
        const overflowY = window.getComputedStyle(node).overflowY;
        if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
          if (
            canScrollInDirection(
              {
                scrollTop: node.scrollTop,
                scrollHeight: node.scrollHeight,
                clientHeight: node.clientHeight,
              },
              direction,
            )
          ) {
            return true;
          }
        }
        node = node.parentElement;
      }
      return false;
    };

    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) < 1 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const direction: ScrollDirection = event.deltaY > 0 ? 1 : -1;
      if (
        shouldBypassStepScroll({
          sceneMode: mode,
          hasOpenDialog: hasOpenDialog(),
          kind: "wheel",
          inOpenMenu: isInOpenMenu(event.target),
          hasScrollableAncestor: hasScrollableAncestor(event.target, direction),
        })
      ) {
        return;
      }

      const transition = handleStepGesture(stepStateRef.current, controlledStopsRef.current, {
        direction,
        scrollY: window.scrollY,
        nowMs: performance.now(),
      });
      stepStateRef.current = transition.state;
      if (transition.action === "pass-through") return;

      event.preventDefault();
      event.stopPropagation();
      if (transition.action === "fly") {
        executeFlight(transition.targetPx, transition.durationSec, true);
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        touchStart = null;
        return;
      }
      const touch = event.touches[0];
      touchStart = {
        x: touch.clientX,
        y: touch.clientY,
        target: event.target,
        handled: false,
      };
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!touchStart || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touchStart.x - touch.clientX;
      const dy = touchStart.y - touch.clientY;
      if (Math.abs(dy) < 6 || Math.abs(dx) > Math.abs(dy)) return;

      const direction: ScrollDirection = dy > 0 ? 1 : -1;
      if (
        shouldBypassStepScroll({
          sceneMode: mode,
          hasOpenDialog: hasOpenDialog(),
          kind: "touch",
          inOpenMenu: isInOpenMenu(touchStart.target),
          hasScrollableAncestor: hasScrollableAncestor(touchStart.target, direction),
        })
      ) {
        return;
      }

      const stops = controlledStopsRef.current;
      const projectsStop = stops[stops.length - 1];
      const nowMs = performance.now();
      const scrollY = window.scrollY;
      if (!stepStateRef.current.flight && projectsStop) {
        if (scrollY > projectsStop.targetPx + PROJECTS_BOUNDARY_TOLERANCE_PX) return;
        if (scrollY >= projectsStop.targetPx - PROJECTS_BOUNDARY_TOLERANCE_PX && direction === 1) {
          const inCooldown =
            stepStateRef.current.lastArrivalAtMs !== null &&
            stepStateRef.current.lastDirection === 1 &&
            nowMs - stepStateRef.current.lastArrivalAtMs < SETTLE_COOLDOWN_MS;
          if (!inCooldown) return;
        }
        if (scrollY <= 2 && direction === -1) return;
      }

      event.preventDefault();
      if (!touchStart.handled && Math.abs(dy) >= TOUCH_SWIPE_THRESHOLD_PX) {
        touchStart.handled = true;
        const transition = handleStepGesture(stepStateRef.current, stops, {
          direction,
          scrollY,
          nowMs,
        });
        stepStateRef.current = transition.state;
        if (transition.action === "fly") {
          executeFlight(transition.targetPx, transition.durationSec, true);
        }
      }
    };

    const onTouchEnd = () => {
      touchStart = null;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      let direction: ScrollDirection | null = null;
      if (event.key === "ArrowDown" || event.key === "PageDown") direction = 1;
      else if (event.key === "ArrowUp" || event.key === "PageUp") direction = -1;
      else if (event.key === " " || event.key === "Spacebar") {
        direction = event.shiftKey ? -1 : 1;
      }
      if (direction === null) return;

      const active =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : event.target instanceof HTMLElement
            ? event.target
            : null;
      if (
        shouldBypassStepScroll({
          sceneMode: mode,
          hasOpenDialog: hasOpenDialog(),
          kind: "keyboard",
          key: event.key,
          hasModifierKey: event.metaKey || event.ctrlKey || event.altKey,
          targetTagName: active?.tagName,
          targetRole: active?.getAttribute("role"),
          targetIsContentEditable: active?.isContentEditable,
          inOpenMenu: isInOpenMenu(active),
        })
      ) {
        return;
      }

      const transition = handleStepGesture(stepStateRef.current, controlledStopsRef.current, {
        direction,
        scrollY: window.scrollY,
        nowMs: performance.now(),
      });
      stepStateRef.current = transition.state;
      if (transition.action === "pass-through") return;

      event.preventDefault();
      if (transition.action === "fly") {
        executeFlight(transition.targetPx, transition.durationSec, true);
      }
    };

    window.addEventListener("wheel", onWheel, { capture: true, passive: false });
    window.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
    window.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
    window.addEventListener("touchend", onTouchEnd, { capture: true, passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { capture: true, passive: true });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("wheel", onWheel, { capture: true });
      window.removeEventListener("touchstart", onTouchStart, { capture: true });
      window.removeEventListener("touchmove", onTouchMove, { capture: true });
      window.removeEventListener("touchend", onTouchEnd, { capture: true });
      window.removeEventListener("touchcancel", onTouchEnd, { capture: true });
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mode, executeFlight]);

  const flyToStop = useCallback(
    (stopId: JourneyStopId) => {
      if (mode !== "live") {
        const sectionId: WaypointId = stopId === "skills" ? "about" : stopId;
        const idx = waypointsRef.current.findIndex((w) => w.sectionId === sectionId);
        const holdRange = idx >= 0 ? holdRanges.current[idx] : undefined;
        if (holdRange) {
          clickScrollTo(lenisRef.current, holdRange.start);
          return;
        }
        const el = document.getElementById(sectionId);
        if (el) clickScrollTo(lenisRef.current, el);
        return;
      }

      const isControlledStop =
        stopId === "home" || stopId === "about" || stopId === "skills" || stopId === "projects";
      if (isControlledStop) {
        const plan = requestDirectFlight(stepStateRef.current, controlledStopsRef.current, {
          targetId: stopId as ControlledStopId,
          scrollY: window.scrollY,
          nowMs: performance.now(),
        });
        if (!plan) return;
        stepStateRef.current = plan.state;
        executeFlight(plan.targetPx, plan.durationSec, true);
        return;
      }

      // Lower free-scroll Waypoints (Astrophotos, Contact): interrupt any active flight and fly directly.
      const stops = controlledStopsRef.current;
      stepStateRef.current = createStepScrollState(Math.max(stops.length - 1, 0));
      const idx = waypointsRef.current.findIndex((w) => w.sectionId === stopId);
      const holdRange = idx >= 0 ? holdRanges.current[idx] : undefined;
      const targetPx =
        holdRange?.start ??
        (() => {
          const el = document.getElementById(stopId);
          return el ? el.getBoundingClientRect().top + window.scrollY : null;
        })();
      if (targetPx === null || Math.abs(window.scrollY - targetPx) <= 2) return;
      const durationSec = Math.max(flightDurationSec(activeStopRef.current, stopId), 1.6);
      executeFlight(targetPx, durationSec, false);
    },
    [mode, executeFlight],
  );

  const flyTo = useCallback(
    (index: number) => {
      const wp = waypointsRef.current[index];
      if (wp) {
        flyToStop(wp.sectionId);
        return;
      }
      const holdRange = holdRanges.current[index];
      if (holdRange) clickScrollTo(lenisRef.current, holdRange.start);
    },
    [flyToStop],
  );

  const flyToSection = useCallback(
    (sectionId: WaypointId) => {
      flyToStop(sectionId);
    },
    [flyToStop],
  );

  const journey = useMemo<Journey>(
    () => ({
      waypoints,
      timeline,
      progress,
      frame,
      current,
      activeStop,
      flyTo,
      flyToSection,
      flyToStop,
      skyTime,
      layout,
      sceneMode: mode,
      accessibleMode,
      setAccessibleMode,
      canToggleAccessibleMode,
      sceneReady: effectiveSceneReady,
      markSceneReady,
      reportSceneFailure,
      activeAstrophoto,
      setActiveAstrophoto,
    }),
    [
      waypoints,
      timeline,
      current,
      activeStop,
      flyTo,
      flyToSection,
      flyToStop,
      skyTime,
      layout,
      mode,
      accessibleMode,
      setAccessibleMode,
      canToggleAccessibleMode,
      effectiveSceneReady,
      markSceneReady,
      reportSceneFailure,
      activeAstrophoto,
    ],
  );

  return (
    <JourneyContext.Provider value={journey}>
      <PlateStageProvider>{children}</PlateStageProvider>
    </JourneyContext.Provider>
  );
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

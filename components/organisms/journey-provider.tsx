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
  type CameraPose,
  type HoldRange,
  type JourneyProgress,
} from "@/lib/journey/progress";
import {
  anchoredStretchEnd,
  buildTimeline,
  sampleTimeline,
  type ItemWaypointId,
  type JourneyTimeline,
} from "@/lib/journey/timeline";
import {
  flightDistanceOptions,
  type AstrophotoTargetDistance,
  type FlightDistanceOptions,
  type ProjectStarDistance,
} from "@/lib/journey/readout-text";
import {
  buildControlledStops,
  canScrollInDirection,
  completeFlight,
  createStepScrollState,
  flightDurationSec,
  flightTargetOf,
  HANDOFF_TOLERANCE_PX,
  handleStepGesture,
  itemHoldId,
  itemIndexIn,
  parseItemHoldId,
  requestDirectFlight,
  resolveActiveStop,
  SETTLE_COOLDOWN_MS,
  shouldBypassStepScroll,
  syncStopFromScroll,
  timelineFlightEasing,
  type ControlledStop,
  type ControlledStopId,
  type JourneyStopId,
  type ScrollDirection,
  type StepScrollState,
} from "@/lib/journey/step-scroll";
import {
  createIdleInspect,
  currentEntry,
  INSPECT_DURATIONS_MS,
  isExitingEntry,
  isInspecting,
  sectionUnderInspection,
  settleInspect,
  startDepartInspect,
  startEnterInspect,
  startExitInspect,
  startSwitchInspect,
  wrapEntryIndex,
  type EntryInspectState,
  type EntryRef,
} from "@/lib/journey/entry-inspect";
import { WAYPOINTS, type Waypoint, type WaypointId } from "@/lib/journey/waypoints";
import { useAccessibleMode, useReducedMotion, useWebGL } from "@/lib/browser-support";
import {
  homeSkyTime,
  sceneMode,
  showAccessibleModeOption,
  type SceneMode,
} from "@/lib/scene-mode";
import { sceneLayout, type SceneLayout } from "@/lib/sky/layout";
import {
  nextSectionHash,
  replaceUrlHash,
  sectionIdFromHash,
  stopSectionId,
} from "@/lib/section-hash";
import { PlateStageProvider } from "@/components/organisms/scene/plate-stage";
import { usePlateFocusFlights } from "@/lib/journey/plate-focus";

export type { EntryRef };

export interface JourneyFrameState {
  /** Current vertical scroll in viewport screen heights (`scrollY / innerHeight`). */
  scrollScreens: number;
  /** Signed smoothed scroll speed in screen heights per second. */
  speedScreensPerSec: number;
  /**
   * True while the timeline owns the camera: in live mode, once the page is
   * measured, for the whole Journey from the Hero Hold to the Contact Hold.
   */
  inAnchoredStretch: boolean;
  /** True while a controlled vertical step-scroll Flight is actively animating. */
  isFlightActive: boolean;
}

interface Journey {
  /** The Waypoints whose Section is on the page, in Journey order. */
  waypoints: readonly Waypoint[];
  /** Full vertical timeline of section-level Holds and Flights in screen heights. */
  timeline: JourneyTimeline;
  /**
   * The Journey progress for the current scroll position. It changes on every
   * scroll frame without a re-render, so read it in an animation frame.
   */
  progress: RefObject<JourneyProgress>;
  /** Frame-by-frame scroll/timeline metrics read in `useFrame` and `rAF` without re-renders. */
  frame: RefObject<JourneyFrameState>;
  /** Mutable 60fps cross-axis entry inspection state read in `useFrame` and `rAF`. */
  inspectRef: RefObject<EntryInspectState>;
  /** Latest live camera pose (before ambient drift), updated each frame by `CameraRig`. */
  cameraPoseRef: RefObject<CameraPose | null>;
  /** The index in `waypoints` of the Waypoint the visitor is at. */
  current: number;
  /**
   * Active Journey stop id: `home`, `about`, `skills`, `projects`,
   * `projects-<i>`, `astrophotos`, `astrophotos-<i>`, or `contact`.
   */
  activeStop: JourneyStopId;
  /** The currently inspected Project or Astrophoto entry, or `null` at section overviews. */
  inspectedEntry: EntryRef | null;
  /** Linked hover state between an Intro Plate index row and its 3D sky star/object. */
  hoveredEntry: EntryRef | null;
  /** Updates linked hover state for an Intro Plate / 3D sky target. */
  setHoveredEntry: (entry: EntryRef | null) => void;
  /** Enters (or switches to) a specific Project or Astrophoto entry, flying to its section first if needed. */
  enterEntry: (entry: EntryRef, options?: { onArrive?: () => void }) => void;
  /** Cycles to the next (+1) or previous (-1) entry in the currently inspected section (wrapping). */
  stepEntry: (delta: 1 | -1) => void;
  /** Flies smoothly back from the currently inspected entry to its section's Intro overview. */
  exitEntry: () => void;
  /** Total count of Projects and visible Astrophotos. */
  entryCounts: Record<ItemWaypointId, number>;
  /** The live distances, the Project stars and the Astrophoto objects that the readout and the Flight captions count between. */
  distances: FlightDistanceOptions;
  /** Where the anchored stretch ends, in screen heights: the end of the Contact Hold. See `anchoredStretchEnd`. */
  anchoredEnd: number;
  /** Scrolls to the Hold of a Waypoint by index, so the camera flies there. */
  flyTo: (index: number) => void;
  /** Scrolls to the Hold of a Waypoint by Section id, so the camera flies there. */
  flyToSection: (sectionId: WaypointId) => void;
  /**
   * Flies directly to any Journey stop (`home`, `about`, `skills`, `projects`,
   * `projects-<i>`, `astrophotos`, `astrophotos-<i>`, `contact`). `onArrive` runs once the camera
   * is there (at once if it already is).
   */
  flyToStop: (stopId: JourneyStopId, options?: { onArrive?: () => void }) => void;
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
  /** The index, in `order`, of the Astrophoto being inspected, or `null` away from an Astrophoto entry. */
  activeAstrophoto: number | null;
}

const JourneyContext = createContext<Journey | null>(null);

export function useJourney() {
  const journey = useContext(JourneyContext);
  if (!journey) throw new Error("useJourney must be used inside <JourneyProvider>");
  return journey;
}

interface JourneyProviderProps {
  /** The star of each Project, in `order`. */
  projectStars?: readonly ProjectStarDistance[];
  /** Known Project slugs, so active `#project-<slug>` hashes are preserved during section sync. */
  projectSlugs?: readonly string[];
  /** The object of each Astrophoto that is not a draft, in `order`. */
  astrophotoTargets?: readonly AstrophotoTargetDistance[];
  children: React.ReactNode;
}

const NO_PROJECT_STARS: readonly ProjectStarDistance[] = [];
const NO_PROJECT_SLUGS: readonly string[] = [];
const NO_ASTROPHOTO_TARGETS: readonly AstrophotoTargetDistance[] = [];

/**
 * How long the camera blends off an entry into a vertical Flight of
 * `durationSec`: a little over half of it, at most 1.1 s.
 */
function departBlendMs(durationSec: number) {
  return Math.min(Math.round(durationSec * 1000 * 0.55), 1100);
}

/**
 * Turns the Lenis scroll position into Journey progress and vertical timeline
 * state, and coordinates cross-axis opt-in entry inspection for Projects and
 * Astrophotos.
 */
export function JourneyProvider({
  projectStars = NO_PROJECT_STARS,
  projectSlugs = NO_PROJECT_SLUGS,
  astrophotoTargets = NO_ASTROPHOTO_TARGETS,
  children,
}: JourneyProviderProps) {
  const projectCount = projectStars.length;
  const astrophotoCount = astrophotoTargets.length;
  const [waypoints, setWaypoints] = useState<readonly Waypoint[]>([]);
  const [current, setCurrent] = useState(0);
  const [verticalStop, setVerticalStop] = useState<ControlledStopId>("home");
  const [inspectedEntry, setInspectedEntry] = useState<EntryRef | null>(null);
  const [hoveredEntry, setHoveredEntry] = useState<EntryRef | null>(null);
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
  const effectiveSceneReady = mode === "live" && sceneReady;

  const entryCounts = useMemo<Record<ItemWaypointId, number>>(
    () => ({ projects: projectCount, astrophotos: astrophotoCount }),
    [projectCount, astrophotoCount],
  );
  const timeline = useMemo(
    () => buildTimeline({ projectCount, astrophotoCount }),
    [projectCount, astrophotoCount],
  );
  const layout = useMemo(
    () => (mode === "live" ? sceneLayout(skyTime) : null),
    [mode, skyTime],
  );
  const distances = useMemo(
    () => flightDistanceOptions(layout, projectStars, astrophotoTargets),
    [layout, projectStars, astrophotoTargets],
  );

  const holdRanges = useRef<HoldRange[]>([]);
  const waypointsRef = useRef<readonly Waypoint[]>([]);
  const controlledStopsRef = useRef<readonly ControlledStop[]>([]);
  const stepStateRef = useRef<StepScrollState>(createStepScrollState(0));
  const flightTokenRef = useRef(0);
  const verticalStopRef = useRef<ControlledStopId>("home");
  const currentSectionRef = useRef<WaypointId | null>(null);
  const prevSectionIdRef = useRef<WaypointId | null>(null);
  const directTargetRef = useRef<WaypointId | null>(null);
  const inspectRef = useRef<EntryInspectState>(createIdleInspect());
  const inspectTokenRef = useRef(0);
  const inspectTimerRef = useRef<number | null>(null);
  const cameraPoseRef = useRef<CameraPose | null>(null);
  const progress = useRef<JourneyProgress>({ from: 0, to: 0, t: 0 });
  const frame = useRef<JourneyFrameState>({
    scrollScreens: 0,
    speedScreensPerSec: 0,
    inAnchoredStretch: false,
    isFlightActive: false,
  });

  const anchoredEnd = anchoredStretchEnd(timeline);
  const currentSectionId: WaypointId | null = waypoints[current]?.sectionId ?? null;

  const syncSectionHash = useCallback(
    (sectionId: WaypointId) => {
      if (typeof window === "undefined") return;
      const next = nextSectionHash({
        currentHash: window.location.hash,
        sectionId,
        projectSlugs,
      });
      if (next !== null) {
        replaceUrlHash(next);
      }
    },
    [projectSlugs],
  );

  const releaseDirectTarget = useCallback(() => {
    if (directTargetRef.current === null) return;
    directTargetRef.current = null;
    if (currentSectionRef.current !== null) {
      syncSectionHash(currentSectionRef.current);
    }
  }, [syncSectionHash]);

  const clearInspectTimer = useCallback(() => {
    if (inspectTimerRef.current !== null) {
      window.clearTimeout(inspectTimerRef.current);
      inspectTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearInspectTimer, [clearInspectTimer]);

  /** Cancels any pending settle timeout and returns a new token, so older timeouts do nothing. */
  const restartInspect = useCallback(() => {
    clearInspectTimer();
    inspectTokenRef.current += 1;
    return inspectTokenRef.current;
  }, [clearInspectTimer]);

  /** Back to the main vertical Journey, with no entry. */
  const resetInspect = useCallback(() => {
    restartInspect();
    inspectRef.current = createIdleInspect();
  }, [restartInspect]);

  /** Settles the entry Flight after `delayMs`, unless a newer one started, then calls `onSettled`. */
  const settleAfter = useCallback((token: number, delayMs: number, onSettled?: () => void) => {
    inspectTimerRef.current = window.setTimeout(() => {
      if (inspectTokenRef.current !== token) return;
      inspectTimerRef.current = null;
      settleInspect(inspectRef, performance.now());
      onSettled?.();
    }, delayMs);
  }, []);

  const clearInspect = useCallback(() => {
    resetInspect();
    setInspectedEntry(null);
    setHoveredEntry(null);
  }, [resetInspect]);

  const reportSceneFailure = useCallback(() => {
    setSceneFailed(true);
    clearInspect();
  }, [clearInspect]);
  const markSceneReady = useCallback(() => setSceneReady(true), []);
  const setAccessibleMode = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        setSceneReady(false);
        clearInspect();
      }
      updateAccessibleMode(enabled);
    },
    [updateAccessibleMode, clearInspect],
  );

  // Keep inspectRef clean if WebGL/mode leaves live mode outside explicit toggles.
  useEffect(() => {
    if (mode !== "live") resetInspect();
  }, [mode, resetInspect]);

  const departFromEntry = useCallback(
    (nowMs = performance.now(), durationMs?: number) => {
      const settled = settleInspect(inspectRef, nowMs);
      const from = currentEntry(settled);
      if (!from || (!isInspecting(settled) && !isExitingEntry(settled))) return false;
      restartInspect();
      const livePose = cameraPoseRef.current;
      inspectRef.current = livePose
        ? startDepartInspect(from.section, from.index, nowMs, livePose, durationMs)
        : createIdleInspect();
      setInspectedEntry(null);
      setHoveredEntry(null);
      return true;
    },
    [restartInspect],
  );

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

      // If the visitor scrolled outside the inspected section's Hold (e.g. native scrollbar drag), release inspection.
      const inspectSection = sectionUnderInspection(settleInspect(inspectRef, performance.now()));
      if (inspectSection !== null) {
        const hold = timeline.holdOf(inspectSection);
        const outsideHold =
          !hold || scrollScreens < hold.start - 0.15 || scrollScreens > hold.end + 0.15;
        if (outsideHold) {
          clearInspect();
        }
      }
    },
    [mode, timeline, anchoredEnd, clearInspect],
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

  const executeFlight = useCallback(
    (
      targetPx: number,
      durationSec: number,
      isControlled: boolean,
      onArrive?: () => void,
      directSectionTarget?: WaypointId,
    ) => {
      const token = ++flightTokenRef.current;
      if (directSectionTarget) {
        directTargetRef.current = directSectionTarget;
        syncSectionHash(directSectionTarget);
      } else {
        releaseDirectTarget();
      }
      frame.current.isFlightActive = true;
      const instance = lenisRef.current;
      if (instance) {
        const vh = Math.max(window.innerHeight, 1);
        const easing = timelineFlightEasing(
          timeline,
          instance.scroll / vh,
          targetPx / vh,
        );
        instance.scrollTo(targetPx, {
          duration: durationSec,
          easing,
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
            releaseDirectTarget();
            onArrive?.();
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
        releaseDirectTarget();
        onArrive?.();
      }
    },
    [timeline, syncSectionHash, releaseDirectTarget],
  );

  const launchInspect = useCallback(
    (entry: EntryRef, onArrive?: () => void) => {
      const { section } = entry;
      const count = entryCounts[section];
      if (count <= 0) {
        onArrive?.();
        return;
      }
      const index = Math.min(Math.max(entry.index, 0), count - 1);
      const nowMs = performance.now();
      const settled = settleInspect(inspectRef, nowMs);

      // Short-circuit if already settled on (or already flying into) this exact entry.
      if (settled.section === section && settled.index === index) {
        setInspectedEntry({ section, index });
        if (!settled.flight) {
          onArrive?.();
          return;
        }
        if (onArrive) {
          const remaining = settled.flight.startedAtMs + settled.flight.durationMs - nowMs;
          settleAfter(restartInspect(), Math.max(remaining, 0), onArrive);
        }
        return;
      }

      const token = restartInspect();
      // Clear any leftover vertical arrival cooldown so intentional downward scroll exits cleanly.
      stepStateRef.current = {
        ...stepStateRef.current,
        lastArrivalAtMs: null,
        lastDirection: null,
      };
      const livePose = cameraPoseRef.current ?? undefined;
      const fromIndex = settled.section === section ? (currentEntry(settled)?.index ?? null) : null;

      const next =
        fromIndex !== null
          ? startSwitchInspect(section, fromIndex, index, nowMs, livePose)
          : startEnterInspect(section, index, nowMs, livePose);

      inspectRef.current = next;
      setInspectedEntry({ section, index });
      setHoveredEntry(null);
      settleAfter(token, next.flight?.durationMs ?? 0, onArrive);
    },
    [entryCounts, restartInspect, settleAfter],
  );

  const exitEntry = useCallback(() => {
    const nowMs = performance.now();
    const settled = settleInspect(inspectRef, nowMs);
    const from = currentEntry(settled);
    if (!from || isExitingEntry(settled)) return;

    const token = restartInspect();
    const livePose = cameraPoseRef.current ?? undefined;
    const next = startExitInspect(from.section, from.index, nowMs, livePose);
    inspectRef.current = next;
    setInspectedEntry(null);
    setHoveredEntry(null);

    // Prevent leftover upward trackpad momentum from immediately stepping to the previous section.
    stepStateRef.current = {
      ...stepStateRef.current,
      lastArrivalAtMs: nowMs + INSPECT_DURATIONS_MS.exit,
      lastDirection: -1,
    };

    settleAfter(token, INSPECT_DURATIONS_MS.exit);
  }, [restartInspect, settleAfter]);

  const flyToStop = useCallback(
    (stopId: JourneyStopId, options?: { onArrive?: () => void }) => {
      const onArrive = options?.onArrive;
      const itemTarget = parseItemHoldId(stopId);
      const sectionId = stopSectionId(stopId);

      if (mode !== "live") {
        const token = ++flightTokenRef.current;
        syncSectionHash(sectionId);
        if (lenisRef.current?.isStopped) {
          directTargetRef.current = null;
          onArrive?.();
          return;
        }
        directTargetRef.current = lenisRef.current ? sectionId : null;
        const finishStatic = () => {
          if (flightTokenRef.current !== token) return;
          releaseDirectTarget();
          onArrive?.();
        };
        const idx = waypointsRef.current.findIndex((w) => w.sectionId === sectionId);
        const holdRange = idx >= 0 ? holdRanges.current[idx] : undefined;
        if (holdRange) {
          clickScrollTo(lenisRef.current, holdRange.start, { onComplete: finishStatic });
        } else {
          const el = document.getElementById(sectionId);
          if (el) clickScrollTo(lenisRef.current, el, { onComplete: finishStatic });
          else finishStatic();
        }
        return;
      }

      const nowMs = performance.now();
      const target = flightTargetOf(stopId);

      // Clicking "Projects" or "Astrophotos" while inspecting an entry inside that section returns smoothly to its Intro.
      if (!itemTarget && (target === "projects" || target === "astrophotos")) {
        const settled = settleInspect(inspectRef, nowMs);
        if (settled.section === target && isInspecting(settled)) {
          syncSectionHash(sectionId);
          exitEntry();
          onArrive?.();
          return;
        }
      }

      // Entering or switching an entry inside the section we are already settled on.
      if (itemTarget && verticalStopRef.current === itemTarget.waypoint && !frame.current.isFlightActive) {
        const sectionStop = controlledStopsRef.current.find((s) => s.id === itemTarget.waypoint);
        if (sectionStop && Math.abs(window.scrollY - sectionStop.targetPx) <= 24) {
          syncSectionHash(sectionId);
          launchInspect({ section: itemTarget.waypoint, index: itemTarget.index }, onArrive);
          return;
        }
      }

      // Leaving any currently inspected entry (or active exit flight) into a vertical Flight.
      departFromEntry(nowMs, target === "contact" ? 1500 : undefined);

      const finish = itemTarget
        ? () => launchInspect({ section: itemTarget.waypoint, index: itemTarget.index }, onArrive)
        : onArrive;

      if (controlledStopsRef.current.some((stop) => stop.id === target)) {
        const plan = requestDirectFlight(stepStateRef.current, controlledStopsRef.current, {
          targetId: target,
          scrollY: window.scrollY,
          nowMs,
        });
        if (!plan) {
          syncSectionHash(sectionId);
          finish?.();
          return;
        }
        stepStateRef.current = plan.state;
        executeFlight(plan.targetPx, plan.durationSec, true, finish, sectionId);
        return;
      }

      // Before the page is measured there are no controlled stops: fly to the Section directly.
      const stops = controlledStopsRef.current;
      stepStateRef.current = createStepScrollState(Math.max(stops.length - 1, 0));
      const idx = waypointsRef.current.findIndex((w) => w.sectionId === target);
      const holdRange = idx >= 0 ? holdRanges.current[idx] : undefined;
      const targetPx =
        holdRange?.start ??
        (() => {
          const el = document.getElementById(target);
          return el ? el.getBoundingClientRect().top + window.scrollY : null;
        })();
      if (targetPx === null || Math.abs(window.scrollY - targetPx) <= 2) {
        syncSectionHash(sectionId);
        finish?.();
        return;
      }
      const durationSec = Math.max(flightDurationSec(verticalStopRef.current, target), 1.6);
      executeFlight(targetPx, durationSec, false, finish, sectionId);
    },
    [
      mode,
      executeFlight,
      exitEntry,
      launchInspect,
      departFromEntry,
      syncSectionHash,
      releaseDirectTarget,
    ],
  );

  const enterEntry = useCallback(
    (entry: EntryRef, options?: { onArrive?: () => void }) => {
      flyToStop(itemHoldId(entry.section, entry.index), options);
    },
    [flyToStop],
  );

  const stepEntry = useCallback(
    (delta: 1 | -1) => {
      const settled = settleInspect(inspectRef, performance.now());
      if (!isInspecting(settled)) return;
      const { section, index } = currentEntry(settled)!;
      const count = entryCounts[section];
      if (count <= 1) return;
      launchInspect({ section, index: wrapEntryIndex(index, delta, count) });
    },
    [entryCounts, launchInspect],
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
  }, [mode, timeline, anchoredEnd, updateScroll]);

  // Attach controlled vertical step-scroll & cross-axis entry gesture listeners in live 3D mode.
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

    const isInspectActive = (nowMs: number) => {
      const settled = settleInspect(inspectRef, nowMs);
      return { inspecting: isInspecting(settled), exiting: isExitingEntry(settled) };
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

      const nowMs = performance.now();
      const { inspecting, exiting } = isInspectActive(nowMs);

      if (exiting && direction === -1) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (inspecting && direction === -1) {
        event.preventDefault();
        event.stopPropagation();
        exitEntry();
        return;
      }

      const transition = handleStepGesture(stepStateRef.current, controlledStopsRef.current, {
        direction,
        scrollY: window.scrollY,
        nowMs,
      });
      if (transition.action === "ignore") {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (inspecting || exiting) {
        departFromEntry(
          nowMs,
          transition.action === "pass-through" ? 1100 : departBlendMs(transition.durationSec),
        );
      }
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
      const nowMs = performance.now();

      // Horizontal swipe cycles entries while inspecting Projects or Astrophotos.
      if (Math.abs(dx) >= 10 && Math.abs(dx) > Math.abs(dy)) {
        if (
          isInspecting(settleInspect(inspectRef, nowMs)) &&
          !hasOpenDialog() &&
          !isInOpenMenu(touchStart.target)
        ) {
          event.preventDefault();
          if (!touchStart.handled && Math.abs(dx) >= TOUCH_SWIPE_THRESHOLD_PX) {
            touchStart.handled = true;
            stepEntry(dx > 0 ? 1 : -1);
          }
        }
        return;
      }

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

      const { inspecting, exiting } = isInspectActive(nowMs);
      if (inspecting || (exiting && direction === -1)) {
        event.preventDefault();
        if (!touchStart.handled && Math.abs(dy) >= TOUCH_SWIPE_THRESHOLD_PX) {
          touchStart.handled = true;
          if (direction === -1) {
            if (inspecting) exitEntry();
          } else {
            const transition = handleStepGesture(stepStateRef.current, controlledStopsRef.current, {
              direction,
              scrollY: window.scrollY,
              nowMs,
            });
            if (transition.action === "ignore") return;
            if (transition.action === "fly") {
              departFromEntry(nowMs, departBlendMs(transition.durationSec));
              stepStateRef.current = transition.state;
              executeFlight(transition.targetPx, transition.durationSec, true);
            } else if (transition.action === "pass-through") {
              flyToStop("contact");
            }
          }
        }
        return;
      }

      const stops = controlledStopsRef.current;
      const boundaryStop = stops[stops.length - 1];
      const scrollY = window.scrollY;
      if (!stepStateRef.current.flight && boundaryStop) {
        if (scrollY > boundaryStop.targetPx + HANDOFF_TOLERANCE_PX) return;
        if (scrollY >= boundaryStop.targetPx - HANDOFF_TOLERANCE_PX && direction === 1) {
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
      const active =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : event.target instanceof HTMLElement
            ? event.target
            : null;

      const bypass = () =>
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
        });

      const nowMs = performance.now();

      // Escape exits entry inspection back to the section Intro (when no modal dialog is open).
      if (event.key === "Escape") {
        if (hasOpenDialog() || isInOpenMenu(active)) return;
        if (isInspecting(settleInspect(inspectRef, nowMs))) {
          event.preventDefault();
          exitEntry();
        }
        return;
      }

      // Left / Right arrows cycle entries (or enter entry 0 from an Intro Hold on ArrowRight).
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (bypass()) return;
        if (isInspecting(settleInspect(inspectRef, nowMs))) {
          event.preventDefault();
          stepEntry(event.key === "ArrowRight" ? 1 : -1);
          return;
        }
        if (
          event.key === "ArrowRight" &&
          !frame.current.isFlightActive &&
          (verticalStopRef.current === "projects" || verticalStopRef.current === "astrophotos")
        ) {
          event.preventDefault();
          launchInspect({ section: verticalStopRef.current, index: 0 });
        }
        return;
      }

      let direction: ScrollDirection | null = null;
      if (event.key === "ArrowDown" || event.key === "PageDown") direction = 1;
      else if (event.key === "ArrowUp" || event.key === "PageUp") direction = -1;
      else if (event.key === " " || event.key === "Spacebar") {
        direction = event.shiftKey ? -1 : 1;
      }
      if (direction === null) return;
      if (bypass()) return;

      const { inspecting, exiting } = isInspectActive(nowMs);

      if (exiting && direction === -1) {
        event.preventDefault();
        return;
      }
      if (inspecting && direction === -1) {
        event.preventDefault();
        exitEntry();
        return;
      }

      const transition = handleStepGesture(stepStateRef.current, controlledStopsRef.current, {
        direction,
        scrollY: window.scrollY,
        nowMs,
      });
      if (transition.action === "ignore") {
        event.preventDefault();
        return;
      }
      if (transition.action === "pass-through") {
        if ((inspecting || exiting) && direction === 1) {
          event.preventDefault();
          flyToStop("contact");
        }
        return;
      }

      if (inspecting || exiting) {
        departFromEntry(nowMs, departBlendMs(transition.durationSec));
      }
      stepStateRef.current = transition.state;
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
  }, [mode, executeFlight, exitEntry, departFromEntry, stepEntry, launchInspect, flyToStop]);

  // Keep the URL #id in sync when scrolling to a new Section.
  useEffect(() => {
    if (mode === "pending" || currentSectionId === null) return;
    currentSectionRef.current = currentSectionId;
    const prev = prevSectionIdRef.current;
    prevSectionIdRef.current = currentSectionId;
    if (prev === null || directTargetRef.current !== null) return;
    if (prev !== currentSectionId) {
      syncSectionHash(currentSectionId);
    }
  }, [mode, currentSectionId, syncSectionHash]);

  // If the visitor interrupts a click-scroll in static mode with wheel or touch, release the target lock.
  useEffect(() => {
    if (!lenis || mode === "live") return;
    return lenis.on("virtual-scroll", releaseDirectTarget);
  }, [lenis, mode, releaseDirectTarget]);

  // Follow manual URL hash changes (such as editing the address bar) to the matching Section.
  useEffect(() => {
    const onHashChange = () => {
      const target = sectionIdFromHash(window.location.hash, waypointsRef.current);
      if (!target || target === currentSectionRef.current) return;
      flyToStop(target);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [flyToStop]);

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

  const effectiveInspectedEntry = mode === "live" ? inspectedEntry : null;
  const effectiveHoveredEntry = mode === "live" ? hoveredEntry : null;
  const activeStop: JourneyStopId = effectiveInspectedEntry
    ? itemHoldId(effectiveInspectedEntry.section, effectiveInspectedEntry.index)
    : verticalStop;

  usePlateFocusFlights({
    enabled: effectiveSceneReady,
    activeStop,
    stops: controlledStopsRef,
    flyToStop,
  });

  const journey = useMemo<Journey>(
    () => ({
      waypoints,
      timeline,
      progress,
      frame,
      inspectRef,
      cameraPoseRef,
      current,
      activeStop,
      inspectedEntry: effectiveInspectedEntry,
      hoveredEntry: effectiveHoveredEntry,
      setHoveredEntry,
      enterEntry,
      stepEntry,
      exitEntry,
      entryCounts,
      distances,
      anchoredEnd,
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
      activeAstrophoto: itemIndexIn(activeStop, "astrophotos"),
    }),
    [
      waypoints,
      timeline,
      current,
      activeStop,
      effectiveInspectedEntry,
      effectiveHoveredEntry,
      enterEntry,
      stepEntry,
      exitEntry,
      entryCounts,
      distances,
      anchoredEnd,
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

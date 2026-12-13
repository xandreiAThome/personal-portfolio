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
import { clickScrollTo } from "@/shared/lib/motion";
import {
  currentWaypoint,
  journeyProgress,
  sectionHoldRanges,
  type CameraPose,
  type HoldRange,
  type JourneyProgress,
} from "@/features/journey/lib/progress";
import {
  anchoredStretchEnd,
  buildTimeline,
  sampleTimeline,
  type ItemWaypointId,
  type JourneyTimeline,
} from "@/features/journey/lib/timeline";
import {
  flightDistanceOptions,
  type AstrophotoTargetDistance,
  type FlightDistanceOptions,
  type ProjectStarDistance,
} from "@/features/journey/lib/readout-text";
import {
  buildControlledStops,
  canScrollInDirection,
  completeFlight,
  createStepScrollState,
  flightDurationSec,
  flightTargetOf,
  HANDOFF_TOLERANCE_PX,
  handleStepGesture,
  entryId,
  itemIndexIn,
  parseEntryId,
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
} from "@/features/journey/lib/step-scroll";
import {
  createIdleEntryView,
  currentEntry,
  ENTRY_FLIGHT_MS,
  entryScrollTarget,
  gateEntryScroll,
  isExitingEntry,
  isInEntry,
  entryViewSection,
  settleEntryView,
  startLeaveEntry,
  startOpenEntry,
  startCloseEntry,
  startSwitchEntry,
  wrapEntryIndex,
  type EntryViewState,
  type EntryRef,
} from "@/features/journey/lib/entry-view";
import { WAYPOINTS, type Waypoint, type WaypointId } from "@/features/journey/lib/waypoints";
import {
  sampleArrival,
  shouldPlayArrival,
  skipArrival,
  startArrival,
  type ArrivalState,
} from "@/features/journey/lib/arrival";
import { useAccessibleMode, useReducedMotion, useWebGL } from "@/shared/lib/browser-support";
import {
  homeSkyTime,
  sceneMode,
  showAccessibleModeOption,
  type SceneMode,
} from "@/features/journey/lib/scene-mode";
import { sceneLayout, type SceneLayout } from "@/features/sky/lib/layout";
import {
  nextSectionHash,
  replaceUrlHash,
  sectionIdFromHash,
  stopSectionId,
} from "@/features/journey/lib/section-hash";
import { PlateStageProvider } from "@/features/journey/scene/plate-stage";
import { usePlateFocusFlights } from "@/features/journey/lib/plate-focus";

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
  /** Mutable 60fps Entry view state read in `useFrame` and `rAF`. */
  entryViewRef: RefObject<EntryViewState>;
  /** Latest live camera pose (before ambient drift), updated each frame by `CameraRig`. */
  cameraPoseRef: RefObject<CameraPose | null>;
  /** The Arrival: the descent from the edge of space to the Hero view. Read it with `sampleArrival`. */
  arrivalRef: RefObject<ArrivalState>;
  /** Turns the Arrival off before it starts, for example when the visitor skips the loading screen. */
  cancelArrival: () => void;
  /** The index in `waypoints` of the Waypoint the visitor is at. */
  current: number;
  /**
   * Active Journey stop id: `home`, `about`, `skills`, `projects`,
   * `projects-<i>`, `astrophotos`, `astrophotos-<i>`, or `contact`.
   */
  activeStop: JourneyStopId;
  /** The open Project or Astrophoto Entry, or `null` at section overviews. */
  shownEntry: EntryRef | null;
  /** Linked hover state between an Intro Plate index row and its 3D sky star/object. */
  hoveredEntry: EntryRef | null;
  /** Updates linked hover state for an Intro Plate / 3D sky target. */
  setHoveredEntry: (entry: EntryRef | null) => void;
  /** Enters (or switches to) a specific Project or Astrophoto entry, flying to its section first if needed. */
  enterEntry: (entry: EntryRef, options?: { onArrive?: () => void }) => void;
  /** Cycles to the next (+1) or previous (-1) entry in the Section of the open Entry (wrapping). */
  stepEntry: (delta: 1 | -1) => void;
  /** Flies smoothly back from the open Entry to its section's Intro overview. */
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
  /** The index, in `order`, of the Astrophoto open in its Entry, or `null` away from an Astrophoto entry. */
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
 * state, and coordinates opt-in Entry views for Projects and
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
  const [shownEntry, setShownEntry] = useState<EntryRef | null>(null);
  // Until when scroll input in an Entry is ignored: one scroll gesture moves one Entry (see `gateEntryScroll`).
  const entryScrollBusyUntilRef = useRef(0);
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
  const entryViewRef = useRef<EntryViewState>(createIdleEntryView());
  const entryViewTokenRef = useRef(0);
  const entryViewTimerRef = useRef<number | null>(null);
  const cameraPoseRef = useRef<CameraPose | null>(null);
  const arrivalRef = useRef<ArrivalState>({ status: "off" });
  const arrivalDecidedRef = useRef(false);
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

  const clearEntryViewTimer = useCallback(() => {
    if (entryViewTimerRef.current !== null) {
      window.clearTimeout(entryViewTimerRef.current);
      entryViewTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearEntryViewTimer, [clearEntryViewTimer]);

  /** Cancels any pending settle timeout and returns a new token, so older timeouts do nothing. */
  const restartEntryView = useCallback(() => {
    clearEntryViewTimer();
    entryViewTokenRef.current += 1;
    return entryViewTokenRef.current;
  }, [clearEntryViewTimer]);

  /** Back to the main vertical Journey, with no entry. */
  const resetEntryView = useCallback(() => {
    restartEntryView();
    entryViewRef.current = createIdleEntryView();
  }, [restartEntryView]);

  /** Settles the entry Flight after `delayMs`, unless a newer one started, then calls `onSettled`. */
  const settleAfter = useCallback((token: number, delayMs: number, onSettled?: () => void) => {
    entryViewTimerRef.current = window.setTimeout(() => {
      if (entryViewTokenRef.current !== token) return;
      entryViewTimerRef.current = null;
      settleEntryView(entryViewRef, performance.now());
      onSettled?.();
    }, delayMs);
  }, []);

  const clearEntryView = useCallback(() => {
    resetEntryView();
    setShownEntry(null);
    setHoveredEntry(null);
  }, [resetEntryView]);

  const reportSceneFailure = useCallback(() => {
    setSceneFailed(true);
    clearEntryView();
  }, [clearEntryView]);
  const markSceneReady = useCallback(() => setSceneReady(true), []);
  const setAccessibleMode = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        setSceneReady(false);
        clearEntryView();
      }
      updateAccessibleMode(enabled);
    },
    [updateAccessibleMode, clearEntryView],
  );

  // Keep entryViewRef clean if WebGL/mode leaves live mode outside explicit toggles.
  useEffect(() => {
    if (mode !== "live") resetEntryView();
  }, [mode, resetEntryView]);

  const departFromEntry = useCallback(
    (nowMs = performance.now(), durationMs?: number) => {
      const settled = settleEntryView(entryViewRef, nowMs);
      const from = currentEntry(settled);
      if (!from || (!isInEntry(settled) && !isExitingEntry(settled))) return false;
      restartEntryView();
      const livePose = cameraPoseRef.current;
      entryViewRef.current = livePose
        ? startLeaveEntry(from.section, from.index, nowMs, livePose, durationMs)
        : createIdleEntryView();
      setShownEntry(null);
      setHoveredEntry(null);
      return true;
    },
    [restartEntryView],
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
    [mode, timeline, anchoredEnd, clearEntryView],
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

  const launchEntryFlight = useCallback(
    (entry: EntryRef, onArrive?: () => void) => {
      const { section } = entry;
      const count = entryCounts[section];
      if (count <= 0) {
        onArrive?.();
        return;
      }
      const index = Math.min(Math.max(entry.index, 0), count - 1);
      const nowMs = performance.now();
      const settled = settleEntryView(entryViewRef, nowMs);

      // Short-circuit if already settled on (or already flying into) this exact entry.
      if (settled.section === section && settled.index === index) {
        setShownEntry({ section, index });
        if (!settled.flight) {
          onArrive?.();
          return;
        }
        if (onArrive) {
          const remaining = settled.flight.startedAtMs + settled.flight.durationMs - nowMs;
          settleAfter(restartEntryView(), Math.max(remaining, 0), onArrive);
        }
        return;
      }

      const token = restartEntryView();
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
          ? startSwitchEntry(section, fromIndex, index, nowMs, livePose)
          : startOpenEntry(section, index, nowMs, livePose);

      entryViewRef.current = next;
      setShownEntry({ section, index });
      setHoveredEntry(null);
      settleAfter(token, next.flight?.durationMs ?? 0, onArrive);
    },
    [entryCounts, restartEntryView, settleAfter],
  );

  const exitEntry = useCallback(() => {
    const nowMs = performance.now();
    const settled = settleEntryView(entryViewRef, nowMs);
    const from = currentEntry(settled);
    if (!from || isExitingEntry(settled)) return;

    const token = restartEntryView();
    const livePose = cameraPoseRef.current ?? undefined;
    const next = startCloseEntry(from.section, from.index, nowMs, livePose);
    entryViewRef.current = next;
    setShownEntry(null);
    setHoveredEntry(null);

    // Prevent leftover upward trackpad momentum from immediately stepping to the previous section.
    stepStateRef.current = {
      ...stepStateRef.current,
      lastArrivalAtMs: nowMs + ENTRY_FLIGHT_MS.exit,
      lastDirection: -1,
    };

    settleAfter(token, ENTRY_FLIGHT_MS.exit);
  }, [restartEntryView, settleAfter]);

  const flyToStop = useCallback(
    (stopId: JourneyStopId, options?: { onArrive?: () => void }) => {
      const onArrive = options?.onArrive;
      const itemTarget = parseEntryId(stopId);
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

      // Clicking "Projects" or "Astrophotos" while in an Entry inside that section returns smoothly to its Intro.
      if (!itemTarget && (target === "projects" || target === "astrophotos")) {
        const settled = settleEntryView(entryViewRef, nowMs);
        if (settled.section === target && isInEntry(settled)) {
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
          launchEntryFlight({ section: itemTarget.waypoint, index: itemTarget.index }, onArrive);
          return;
        }
      }

      // Leaving any open Entry (or active exit flight) into a vertical Flight.
      departFromEntry(nowMs, target === "contact" ? 1500 : undefined);

      const finish = itemTarget
        ? () => launchEntryFlight({ section: itemTarget.waypoint, index: itemTarget.index }, onArrive)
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
      launchEntryFlight,
      departFromEntry,
      syncSectionHash,
      releaseDirectTarget,
    ],
  );

  const enterEntry = useCallback(
    (entry: EntryRef, options?: { onArrive?: () => void }) => {
      flyToStop(entryId(entry.section, entry.index), options);
    },
    [flyToStop],
  );

  const stepEntry = useCallback(
    (delta: 1 | -1) => {
      const settled = settleEntryView(entryViewRef, performance.now());
      if (!isInEntry(settled)) return;
      const { section, index } = currentEntry(settled)!;
      const count = entryCounts[section];
      if (count <= 1) return;
      launchEntryFlight({ section, index: wrapEntryIndex(index, delta, count) });
    },
    [entryCounts, launchEntryFlight],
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

  /**
   * Marks the root element while the Arrival hides the interface over the
   * scene: `data-arrival="hidden"` during the descent, `"landing"` while it
   * fades in. See `globals.css`. Runs until the interface shows.
   */
  const arrivalChromeRaf = useRef(0);
  const syncArrivalChrome = useCallback(() => {
    cancelAnimationFrame(arrivalChromeRaf.current);
    const root = document.documentElement;
    const tick = () => {
      const { chrome } = sampleArrival(arrivalRef.current, performance.now());
      if (chrome === "shown") {
        delete root.dataset.arrival;
        return;
      }
      if (root.dataset.arrival !== chrome) root.dataset.arrival = chrome;
      arrivalChromeRaf.current = requestAnimationFrame(tick);
    };
    tick();
  }, []);
  useEffect(() => () => cancelAnimationFrame(arrivalChromeRaf.current), []);

  const arrivalConditions = useCallback(
    () => ({
      hash: window.location.hash,
      scrollScreens: window.scrollY / Math.max(window.innerHeight, 1),
      homeHoldEnd: timeline.holdOf("home")?.end ?? 0,
    }),
    [timeline],
  );

  // Decide once per load, before the scene loads, whether the Arrival plays.
  useEffect(() => {
    if (arrivalDecidedRef.current || mode !== "live" || sceneReady) return;
    arrivalDecidedRef.current = true;
    if (!shouldPlayArrival(arrivalConditions())) return;
    arrivalRef.current = { status: "armed" };
    syncArrivalChrome();
  }, [mode, sceneReady, arrivalConditions, syncArrivalChrome]);

  // Start the Arrival as the scene shows, if the Journey still starts at the Hero.
  useEffect(() => {
    if (!effectiveSceneReady || arrivalRef.current.status !== "armed") return;
    arrivalRef.current = shouldPlayArrival(arrivalConditions())
      ? startArrival(arrivalRef.current, performance.now())
      : { status: "off" };
    syncArrivalChrome();
  }, [effectiveSceneReady, arrivalConditions, syncArrivalChrome]);

  const cancelArrival = useCallback(() => {
    if (arrivalRef.current.status !== "armed") return;
    arrivalRef.current = { status: "off" };
    syncArrivalChrome();
  }, [syncArrivalChrome]);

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

    /**
     * During the Arrival, the first wheel turn, touch, key press or click
     * jumps to its end. The input that skips it does not scroll the page:
     * the rest of that wheel gesture and that touch are swallowed.
     */
    let wheelQuietUntil = 0;
    let wheelSwallowEnd = 0;
    let swallowTouch = false;
    const skipArrivalNow = (nowMs: number) => {
      const before = arrivalRef.current;
      if (before.status !== "playing") return false;
      arrivalRef.current = skipArrival(before, nowMs);
      if (arrivalRef.current === before) return false;
      syncArrivalChrome();
      return true;
    };
    const swallowsWheel = (event: WheelEvent) => {
      const nowMs = performance.now();
      if (skipArrivalNow(nowMs)) {
        wheelSwallowEnd = nowMs + 1500;
      } else if (nowMs >= wheelQuietUntil || nowMs >= wheelSwallowEnd) {
        return false;
      }
      // A wheel gesture (with trackpad inertia) ends after a short pause.
      wheelQuietUntil = nowMs + 400;
      event.preventDefault();
      event.stopPropagation();
      return true;
    };
    const onPointerDown = () => {
      skipArrivalNow(performance.now());
    };

    const isEntryViewActive = (nowMs: number) => {
      const settled = settleEntryView(entryViewRef, nowMs);
      return { inEntry: isInEntry(settled), exiting: isExitingEntry(settled) };
    };

    /**
     * One scroll step in an Entry (wheel, vertical swipe or Up/Down keys): the
     * next or previous Entry, or back to the Intro Hold from the first one.
     * Returns "leave" from the last Entry on scroll down, so the caller flies
     * on to the next section; "handled" otherwise, also when the step is
     * ignored because the last one is still under way.
     */
    const scrollInEntry = (direction: ScrollDirection, nowMs: number): "handled" | "leave" => {
      const settled = settleEntryView(entryViewRef, nowMs);
      const entry = currentEntry(settled);
      if (!entry) return "handled";
      const target = entryScrollTarget(entry.index, entryCounts[entry.section], direction);
      const flightEnd = settled.flight ? settled.flight.startedAtMs + settled.flight.durationMs : 0;
      const stepMs =
        target.kind === "entry"
          ? ENTRY_FLIGHT_MS.switch
          : target.kind === "intro"
            ? ENTRY_FLIGHT_MS.exit
            : ENTRY_FLIGHT_MS.depart;
      const gate = gateEntryScroll(Math.max(entryScrollBusyUntilRef.current, flightEnd), nowMs, stepMs);
      entryScrollBusyUntilRef.current = gate.busyUntilMs;
      if (!gate.step) return "handled";
      if (target.kind === "next-section") return "leave";
      if (target.kind === "intro") exitEntry();
      else launchEntryFlight({ section: entry.section, index: target.index });
      return "handled";
    };

    const onWheel = (event: WheelEvent) => {
      if (swallowsWheel(event)) return;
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
      const { inEntry, exiting } = isEntryViewActive(nowMs);

      if (exiting && direction === -1) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (inEntry && scrollInEntry(direction, nowMs) === "handled") {
        event.preventDefault();
        event.stopPropagation();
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
      if (inEntry || exiting) {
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
      if (skipArrivalNow(performance.now())) swallowTouch = true;
      if (swallowTouch) {
        touchStart = null;
        return;
      }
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
      if (swallowTouch) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (!touchStart || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touchStart.x - touch.clientX;
      const dy = touchStart.y - touch.clientY;
      const nowMs = performance.now();

      // Horizontal swipe cycles entries in a Project or Astrophoto Entry.
      if (Math.abs(dx) >= 10 && Math.abs(dx) > Math.abs(dy)) {
        if (
          isInEntry(settleEntryView(entryViewRef, nowMs)) &&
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

      const { inEntry, exiting } = isEntryViewActive(nowMs);
      if (inEntry || (exiting && direction === -1)) {
        event.preventDefault();
        // Keep Lenis from seeing the gesture: its native touch branch stops the Flight.
        event.stopPropagation();
        if (!touchStart.handled && Math.abs(dy) >= TOUCH_SWIPE_THRESHOLD_PX) {
          touchStart.handled = true;
          if (!inEntry || scrollInEntry(direction, nowMs) === "handled") return;
          if (direction === 1) {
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
      // Keep Lenis from seeing the gesture: its native touch branch stops the Flight.
      event.stopPropagation();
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

    const onTouchEnd = (event: TouchEvent) => {
      if (swallowTouch) {
        if (event.touches.length === 0) swallowTouch = false;
        event.stopPropagation();
        return;
      }
      // A swipe that started a Flight must not reach Lenis, or its touch inertia stops the Flight.
      if (touchStart?.handled) event.stopPropagation();
      touchStart = null;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (skipArrivalNow(performance.now())) {
        // Tab still moves the focus. Any other key only ends the Arrival.
        if (event.key !== "Tab") event.preventDefault();
        return;
      }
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

      // Escape closes the Entry and goes back to the section Intro (when no modal dialog is open).
      if (event.key === "Escape") {
        if (hasOpenDialog() || isInOpenMenu(active)) return;
        if (isInEntry(settleEntryView(entryViewRef, nowMs))) {
          event.preventDefault();
          exitEntry();
        }
        return;
      }

      // Left / Right arrows cycle entries (or enter entry 0 from an Intro Hold on ArrowRight).
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (bypass()) return;
        if (isInEntry(settleEntryView(entryViewRef, nowMs))) {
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
          launchEntryFlight({ section: verticalStopRef.current, index: 0 });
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

      const { inEntry, exiting } = isEntryViewActive(nowMs);

      if (exiting && direction === -1) {
        event.preventDefault();
        return;
      }
      if (inEntry && scrollInEntry(direction, nowMs) === "handled") {
        event.preventDefault();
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
        if ((inEntry || exiting) && direction === 1) {
          event.preventDefault();
          flyToStop("contact");
        }
        return;
      }

      if (inEntry || exiting) {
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
    window.addEventListener("pointerdown", onPointerDown, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, { capture: true });
      window.removeEventListener("wheel", onWheel, { capture: true });
      window.removeEventListener("touchstart", onTouchStart, { capture: true });
      window.removeEventListener("touchmove", onTouchMove, { capture: true });
      window.removeEventListener("touchend", onTouchEnd, { capture: true });
      window.removeEventListener("touchcancel", onTouchEnd, { capture: true });
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    mode,
    executeFlight,
    exitEntry,
    departFromEntry,
    stepEntry,
    launchEntryFlight,
    flyToStop,
    syncArrivalChrome,
    entryCounts,
  ]);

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

  const effectiveShownEntry = mode === "live" ? shownEntry : null;
  const effectiveHoveredEntry = mode === "live" ? hoveredEntry : null;
  const activeStop: JourneyStopId = effectiveShownEntry
    ? entryId(effectiveShownEntry.section, effectiveShownEntry.index)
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
      entryViewRef,
      cameraPoseRef,
      arrivalRef,
      cancelArrival,
      current,
      activeStop,
      shownEntry: effectiveShownEntry,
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
      cancelArrival,
      waypoints,
      timeline,
      current,
      activeStop,
      effectiveShownEntry,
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

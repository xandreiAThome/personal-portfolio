"use client";

import type React from "react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  type CameraPose,
  type HoldRange,
  type JourneyProgress,
} from "@/features/journey/lib/progress";
import {
  anchoredStretchEnd,
  buildTimeline,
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
  entryId,
  itemIndexIn,
  type ControlledStop,
  type ControlledStopId,
  type JourneyStopId,
} from "@/features/journey/lib/step-scroll";
import type Lenis from "lenis";
import { type EntryViewState, type EntryRef } from "@/features/journey/lib/entry-view";
import { type Waypoint, type WaypointId } from "@/features/journey/lib/waypoints";
import { type ArrivalState } from "@/features/journey/lib/arrival";
import { useAccessibleMode, useReducedMotion, useWebGL } from "@/shared/lib/browser-support";
import {
  homeSkyTime,
  sceneMode,
  showAccessibleModeOption,
  type SceneMode,
} from "@/features/journey/lib/scene-mode";
import { sceneLayout, type SceneLayout } from "@/features/sky/lib/layout";
import { PlateStageProvider } from "@/features/journey/scene/plate-stage";
import { usePlateFocusFlights } from "@/features/journey/lib/plate-focus";
import type { JourneyProviderState } from "@/features/journey/hooks/journey-provider-state";
import { useArrival } from "@/features/journey/hooks/use-arrival";
import { useEntryLifecycle } from "@/features/journey/hooks/use-entry-lifecycle";
import { useJourneyMeasurement } from "@/features/journey/hooks/use-journey-measurement";
import { useJourneyMode } from "@/features/journey/hooks/use-journey-mode";
import { useJourneyScrollSync } from "@/features/journey/hooks/use-journey-scroll-sync";
import { useSectionHash } from "@/features/journey/hooks/use-section-hash";
import { useStepScroll } from "@/features/journey/hooks/use-step-scroll";
import { useStepScrollState } from "@/features/journey/hooks/use-step-scroll-state";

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

  // Refs shared across hooks live here (see `JourneyProviderState`); refs a
  // single hook owns are created in that hook (entry view, arrival, frame,
  // progress, step-scroll state, …) and read back from its return value.
  const holdRanges = useRef<HoldRange[]>([]);
  const waypointsRef = useRef<readonly Waypoint[]>([]);
  const controlledStopsRef = useRef<readonly ControlledStop[]>([]);
  const verticalStopRef = useRef<ControlledStopId>("home");
  const currentSectionRef = useRef<WaypointId | null>(null);
  const directTargetRef = useRef<WaypointId | null>(null);
  // The Lenis instance, synced by `useJourneyScrollSync` from `useLenis`.
  const lenisRef = useRef<Lenis | undefined>(undefined);
  const anchoredEnd = anchoredStretchEnd(timeline);
  const currentSectionId: WaypointId | null = waypoints[current]?.sectionId ?? null;

  const providerState: JourneyProviderState = {
    setWaypoints,
    setCurrent,
    setVerticalStop,
    setShownEntry,
    setHoveredEntry,
    setSceneReady,
    setSceneFailed,
    updateAccessibleMode,
    mode,
    sceneReady,
    effectiveSceneReady,
    timeline,
    entryCounts,
    anchoredEnd,
    currentSectionId,
    projectSlugs,
    holdRanges,
    waypointsRef,
    controlledStopsRef,
    verticalStopRef,
    currentSectionRef,
    directTargetRef,
    lenisRef,
  };

  // `useSectionHash` follows manual hash edits through the latest `flyToStop`.
  const flyToStopRef = useRef<Journey["flyToStop"] | null>(null);

  // Call order is load-bearing: the step-scroll state owner is created
  // first (the entry lifecycle, scroll sync, measurement, and step-scroll
  // call its methods), then entry and hash sync, the Arrival, and mode;
  // scroll sync next (it owns the frame/progress refs and `updateScroll`),
  // measurement after it (it calls `updateScroll`), and step-scroll last
  // (it calls all of them).
  const stepStateApi = useStepScrollState();
  const entryApi = useEntryLifecycle(providerState, stepStateApi);
  const hashApi = useSectionHash(providerState, flyToStopRef);
  const arrivalApi = useArrival(providerState);
  const modeApi = useJourneyMode(providerState, entryApi);
  const scrollSyncApi = useJourneyScrollSync(providerState, entryApi, hashApi, stepStateApi);
  useJourneyMeasurement(providerState, scrollSyncApi, stepStateApi);
  const scrollApi = useStepScroll(
    providerState,
    entryApi,
    hashApi,
    arrivalApi,
    stepStateApi,
    scrollSyncApi,
  );

  const { arrivalRef, cancelArrival } = arrivalApi;
  const { entryViewRef, cameraPoseRef, stepEntry, exitEntry } = entryApi;
  const { frame, progress } = scrollSyncApi;
  const { enterEntry, flyTo, flyToSection, flyToStop } = scrollApi;
  const { setAccessibleMode, markSceneReady, reportSceneFailure } = modeApi;

  useEffect(() => {
    flyToStopRef.current = flyToStop;
  }, [flyToStop]);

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
      arrivalRef,
      cameraPoseRef,
      entryViewRef,
      frame,
      progress,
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

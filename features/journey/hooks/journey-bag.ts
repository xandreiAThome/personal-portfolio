"use client";

import type { Dispatch, RefObject, SetStateAction } from "react";
import type {
  CameraPose,
  HoldRange,
  JourneyProgress,
} from "@/features/journey/lib/progress";
import type { ItemWaypointId, JourneyTimeline } from "@/features/journey/lib/timeline";
import type {
  AstrophotoTargetDistance,
  FlightDistanceOptions,
  ProjectStarDistance,
} from "@/features/journey/lib/readout-text";
import type {
  ControlledStop,
  ControlledStopId,
  StepScrollState,
} from "@/features/journey/lib/step-scroll";
import type { EntryRef, EntryViewState } from "@/features/journey/lib/entry-view";
import type { Waypoint, WaypointId } from "@/features/journey/lib/waypoints";
import type { ArrivalState } from "@/features/journey/lib/arrival";
import type { SceneMode } from "@/features/journey/lib/scene-mode";
import type { SceneLayout } from "@/features/sky/lib/layout";
import type { JourneyFrameState } from "../organisms/journey-provider";

/**
 * The single shared state/refs bag owned by `JourneyProvider` and passed to
 * every journey hook. Hooks destructure the fields they use; the ref objects
 * and state setters inside stay identical across renders, so the callbacks'
 * dependency behaviour is unchanged. (The Lenis ref is the one exception: it
 * is created inside `useJourneyMode`, beside `useLenis`, and returned.)
 */
export interface JourneyBag {
  // State values and setters
  waypoints: readonly Waypoint[];
  current: number;
  verticalStop: ControlledStopId;
  shownEntry: EntryRef | null;
  hoveredEntry: EntryRef | null;
  setWaypoints: Dispatch<SetStateAction<readonly Waypoint[]>>;
  setCurrent: Dispatch<SetStateAction<number>>;
  setVerticalStop: Dispatch<SetStateAction<ControlledStopId>>;
  setShownEntry: Dispatch<SetStateAction<EntryRef | null>>;
  setHoveredEntry: Dispatch<SetStateAction<EntryRef | null>>;
  // Scene/mode state
  sceneReady: boolean;
  setSceneReady: Dispatch<SetStateAction<boolean>>;
  sceneFailed: boolean;
  setSceneFailed: Dispatch<SetStateAction<boolean>>;
  accessibleMode: boolean;
  updateAccessibleMode: (enabled: boolean) => void;
  webgl: boolean | null;
  reducedMotion: boolean | null;
  visitTime: Date;
  // Derived values, computed by the provider before calling the hooks
  mode: SceneMode;
  effectiveSceneReady: boolean;
  canToggleAccessibleMode: boolean;
  skyTime: Date;
  layout: SceneLayout | null;
  timeline: JourneyTimeline;
  entryCounts: Record<ItemWaypointId, number>;
  distances: FlightDistanceOptions;
  anchoredEnd: number;
  currentSectionId: WaypointId | null;
  // Props-derived inputs
  projectSlugs: readonly string[];
  projectStars: readonly ProjectStarDistance[];
  astrophotoTargets: readonly AstrophotoTargetDistance[];
  projectCount: number;
  astrophotoCount: number;
  // Refs
  entryScrollBusyUntilRef: RefObject<number>;
  holdRanges: RefObject<HoldRange[]>;
  waypointsRef: RefObject<readonly Waypoint[]>;
  controlledStopsRef: RefObject<readonly ControlledStop[]>;
  stepStateRef: RefObject<StepScrollState>;
  flightTokenRef: RefObject<number>;
  verticalStopRef: RefObject<ControlledStopId>;
  currentSectionRef: RefObject<WaypointId | null>;
  prevSectionIdRef: RefObject<WaypointId | null>;
  directTargetRef: RefObject<WaypointId | null>;
  entryViewRef: RefObject<EntryViewState>;
  entryViewTokenRef: RefObject<number>;
  entryViewTimerRef: RefObject<number | null>;
  cameraPoseRef: RefObject<CameraPose | null>;
  arrivalRef: RefObject<ArrivalState>;
  arrivalDecidedRef: RefObject<boolean>;
  progress: RefObject<JourneyProgress>;
  frame: RefObject<JourneyFrameState>;
  arrivalChromeRaf: RefObject<number>;
}

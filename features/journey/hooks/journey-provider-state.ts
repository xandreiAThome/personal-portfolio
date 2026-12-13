"use client";

import type { Dispatch, RefObject, SetStateAction } from "react";
import type Lenis from "lenis";
import type { HoldRange } from "@/features/journey/lib/progress";
import type { ItemWaypointId, JourneyTimeline } from "@/features/journey/lib/timeline";
import type {
  ControlledStop,
  ControlledStopId,
} from "@/features/journey/lib/step-scroll";
import type { EntryRef } from "@/features/journey/lib/entry-view";
import type { Waypoint, WaypointId } from "@/features/journey/lib/waypoints";
import type { SceneMode } from "@/features/journey/lib/scene-mode";

/**
 * The provider-owned state shared between the journey hooks: the React state
 * values and setters the hooks read or write, the derived scene values
 * computed by `JourneyProvider` before calling the hooks, and the handful of
 * refs that several hooks genuinely share (the measured ranges/stops, the
 * stop/section mirrors, the direct-flight target, and the Lenis instance).
 * Each hook declares a `Pick` of only the fields it uses, so a field a hook
 * never reads cannot be passed to it. Refs owned by a single concern (entry
 * view, arrival, frame, step-scroll state, …) live in their owning hook
 * instead of here.
 */
export interface JourneyProviderState {
  // React state setters the hooks write (the values themselves stay in the
  // provider, for the context value it assembles)
  setWaypoints: Dispatch<SetStateAction<readonly Waypoint[]>>;
  setCurrent: Dispatch<SetStateAction<number>>;
  setVerticalStop: Dispatch<SetStateAction<ControlledStopId>>;
  setShownEntry: Dispatch<SetStateAction<EntryRef | null>>;
  setHoveredEntry: Dispatch<SetStateAction<EntryRef | null>>;
  setSceneReady: Dispatch<SetStateAction<boolean>>;
  setSceneFailed: Dispatch<SetStateAction<boolean>>;
  updateAccessibleMode: (enabled: boolean) => void;
  // Derived values, computed by the provider before calling the hooks
  mode: SceneMode;
  sceneReady: boolean;
  effectiveSceneReady: boolean;
  timeline: JourneyTimeline;
  entryCounts: Record<ItemWaypointId, number>;
  anchoredEnd: number;
  currentSectionId: WaypointId | null;
  projectSlugs: readonly string[];
  // Refs shared across hooks (written by the measurement/scroll-sync hooks,
  // read by the flight, gesture, and hash hooks)
  holdRanges: RefObject<HoldRange[]>;
  waypointsRef: RefObject<readonly Waypoint[]>;
  controlledStopsRef: RefObject<readonly ControlledStop[]>;
  verticalStopRef: RefObject<ControlledStopId>;
  currentSectionRef: RefObject<WaypointId | null>;
  directTargetRef: RefObject<WaypointId | null>;
  lenisRef: RefObject<Lenis | undefined>;
}

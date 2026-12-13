"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import {
  nextSectionHash,
  replaceUrlHash,
  sectionIdFromHash,
} from "@/features/journey/lib/section-hash";
import type { JourneyStopId } from "@/features/journey/lib/step-scroll";
import type { WaypointId } from "@/features/journey/lib/waypoints";
import type { JourneyProviderState } from "./journey-provider-state";

/**
 * URL-hash sync: `syncSectionHash`/`releaseDirectTarget`, the scroll → hash
 * effect, and following manual hash edits to a Flight. The hashchange effect
 * calls the latest `flyToStop` through a ref the provider keeps current,
 * because `flyToStop` is created by `useStepScroll`, which itself needs
 * `syncSectionHash`/`releaseDirectTarget` from this hook.
 */
export function useSectionHash(
  providerState: Pick<
    JourneyProviderState,
    | "projectSlugs"
    | "directTargetRef"
    | "currentSectionRef"
    | "waypointsRef"
    | "mode"
    | "currentSectionId"
  >,
  flyToStopRef: RefObject<
    ((stopId: JourneyStopId, options?: { onArrive?: () => void }) => void) | null
  >,
) {
  const {
    projectSlugs,
    directTargetRef,
    currentSectionRef,
    waypointsRef,
    mode,
    currentSectionId,
  } = providerState;

  const prevSectionIdRef = useRef<WaypointId | null>(null);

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
  }, [syncSectionHash, currentSectionRef, directTargetRef]);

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
  }, [mode, currentSectionId, syncSectionHash, currentSectionRef, directTargetRef]);

  useEffect(() => {
    const onHashChange = () => {
      const target = sectionIdFromHash(window.location.hash, waypointsRef.current);
      if (!target || target === currentSectionRef.current) return;
      flyToStopRef.current?.(target);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [flyToStopRef, currentSectionRef, waypointsRef]);

  return { syncSectionHash, releaseDirectTarget };
}

"use client";

import { useCallback, useEffect } from "react";
import type { JourneyProviderState } from "./journey-provider-state";
import type { useEntryLifecycle } from "./use-entry-lifecycle";

/**
 * Scene mode only: the scene-ready/failure and accessible-mode callbacks,
 * and keeping the entry view clean when the mode leaves live mode outside
 * an explicit toggle. Scroll sync (`useJourneyScrollSync`) and measurement
 * (`useJourneyMeasurement`) are separate hooks, so mode state changes for
 * one reason.
 */
export function useJourneyMode(
  providerState: Pick<
    JourneyProviderState,
    "mode" | "setSceneFailed" | "setSceneReady" | "updateAccessibleMode"
  >,
  entryApi: ReturnType<typeof useEntryLifecycle>,
) {
  const { mode, setSceneFailed, setSceneReady, updateAccessibleMode } = providerState;
  const { clearEntryView, resetEntryView } = entryApi;

  const reportSceneFailure = useCallback(() => {
    setSceneFailed(true);
    clearEntryView();
  }, [clearEntryView, setSceneFailed]);
  const markSceneReady = useCallback(() => setSceneReady(true), [setSceneReady]);
  const setAccessibleMode = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        setSceneReady(false);
        clearEntryView();
      }
      updateAccessibleMode(enabled);
    },
    [updateAccessibleMode, clearEntryView, setSceneReady],
  );

  // Keep entryViewRef clean if WebGL/mode leaves live mode outside explicit toggles.
  useEffect(() => {
    if (mode !== "live") resetEntryView();
  }, [mode, resetEntryView]);

  return { reportSceneFailure, markSceneReady, setAccessibleMode };
}

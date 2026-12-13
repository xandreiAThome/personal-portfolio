"use client";

import { useCallback, useRef } from "react";
import {
  completeFlight,
  createStepScrollState,
  syncStopFromScroll,
  type ControlledStop,
  type StepScrollState,
} from "@/features/journey/lib/step-scroll";

/**
 * Owns the step-scroll state ref and the only ways other hooks change it.
 * Created first in `JourneyProvider`, before the hooks that call these
 * methods (the entry lifecycle arms/clears the arrival cooldown, the scroll
 * sync follows external scrolling, the measurement resets it in static
 * mode, and step-scroll replaces it with gesture/flight transitions).
 * Callers read through `getStepState` and write through these methods, so
 * no other hook reaches into the ref directly.
 */
export function useStepScrollState() {
  const stepStateRef = useRef<StepScrollState>(createStepScrollState(0));

  const getStepState = useCallback(() => stepStateRef.current, []);

  const replaceStepState = useCallback((next: StepScrollState) => {
    stepStateRef.current = next;
  }, []);

  const resetStepState = useCallback((initialStopIndex = 0) => {
    stepStateRef.current = createStepScrollState(initialStopIndex);
  }, []);

  /** Keeps the state synced when the visitor scrolls externally; returns the synced state. */
  const syncStepStateFromScroll = useCallback(
    (stops: readonly ControlledStop[], scrollPx: number, nowMs: number) => {
      stepStateRef.current = syncStopFromScroll(stepStateRef.current, stops, scrollPx, nowMs);
      return stepStateRef.current;
    },
    [],
  );

  /** Marks the active controlled Flight as arrived and records the settle time. */
  const completeStepFlight = useCallback(
    (stops: readonly ControlledStop[], nowMs: number) => {
      stepStateRef.current = completeFlight(stepStateRef.current, stops, nowMs);
    },
    [],
  );

  /** Clears the arrival cooldown, so the next scroll gesture steps freely. */
  const clearArrivalCooldown = useCallback(() => {
    stepStateRef.current = {
      ...stepStateRef.current,
      lastArrivalAtMs: null,
      lastDirection: null,
    };
  }, []);

  /** Guards the arrival cooldown until `untilMs`, so leftover momentum does not step at once. */
  const guardArrivalCooldown = useCallback((untilMs: number) => {
    stepStateRef.current = {
      ...stepStateRef.current,
      lastArrivalAtMs: untilMs,
      lastDirection: -1,
    };
  }, []);

  return {
    getStepState,
    replaceStepState,
    resetStepState,
    syncStepStateFromScroll,
    completeStepFlight,
    clearArrivalCooldown,
    guardArrivalCooldown,
  };
}

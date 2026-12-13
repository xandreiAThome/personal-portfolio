"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  skipArrival,
  sampleArrival,
  shouldPlayArrival,
  startArrival,
  type ArrivalState,
} from "@/features/journey/lib/arrival";
import type { JourneyProviderState } from "./journey-provider-state";

/**
 * The Arrival: owns the arrival refs, chrome arming on the root element, the
 * decide-once and start effects, and `cancelArrival`. The step-scroll
 * gesture skips a playing Arrival through `skipArrivalIfPlaying`, so it
 * never writes the arrival ref itself.
 */
export function useArrival(
  providerState: Pick<
    JourneyProviderState,
    "timeline" | "mode" | "sceneReady" | "effectiveSceneReady"
  >,
) {
  const { timeline, mode, sceneReady, effectiveSceneReady } = providerState;

  const arrivalRef = useRef<ArrivalState>({ status: "off" });
  const arrivalDecidedRef = useRef(false);
  const arrivalChromeRaf = useRef(0);

  /**
   * Marks the root element while the Arrival hides the interface over the
   * scene: `data-arrival="hidden"` during the descent, `"landing"` while it
   * fades in. See `globals.css`. Runs until the interface shows.
   */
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

  /** Jumps a playing Arrival to its end; returns true when it skipped (or was already at its end). */
  const skipArrivalIfPlaying = useCallback(
    (nowMs: number) => {
      const before = arrivalRef.current;
      if (before.status !== "playing") return false;
      arrivalRef.current = skipArrival(before, nowMs);
      if (arrivalRef.current === before) return false;
      syncArrivalChrome();
      return true;
    },
    [syncArrivalChrome],
  );

  return { arrivalRef, syncArrivalChrome, cancelArrival, skipArrivalIfPlaying };
}

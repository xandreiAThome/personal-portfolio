"use client";

import { useCallback, useEffect } from "react";
import { sampleArrival, shouldPlayArrival, startArrival } from "@/features/journey/lib/arrival";
import type { JourneyBag } from "./journey-bag";

/**
 * The Arrival: chrome arming on the root element, the decide-once and start
 * effects, and `cancelArrival`. The step-scroll gesture skips a playing
 * Arrival through the returned `syncArrivalChrome`.
 */
export function useArrival(bag: JourneyBag) {
  const {
    arrivalRef,
    arrivalDecidedRef,
    arrivalChromeRaf,
    timeline,
    mode,
    sceneReady,
    effectiveSceneReady,
  } = bag;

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
  }, [arrivalChromeRaf, arrivalRef]);
  useEffect(() => () => cancelAnimationFrame(arrivalChromeRaf.current), [arrivalChromeRaf]);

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
  }, [mode, sceneReady, arrivalConditions, syncArrivalChrome, arrivalDecidedRef, arrivalRef]);

  // Start the Arrival as the scene shows, if the Journey still starts at the Hero.
  useEffect(() => {
    if (!effectiveSceneReady || arrivalRef.current.status !== "armed") return;
    arrivalRef.current = shouldPlayArrival(arrivalConditions())
      ? startArrival(arrivalRef.current, performance.now())
      : { status: "off" };
    syncArrivalChrome();
  }, [effectiveSceneReady, arrivalConditions, syncArrivalChrome, arrivalRef]);

  const cancelArrival = useCallback(() => {
    if (arrivalRef.current.status !== "armed") return;
    arrivalRef.current = { status: "off" };
    syncArrivalChrome();
  }, [syncArrivalChrome, arrivalRef]);

  return { syncArrivalChrome, cancelArrival };
}

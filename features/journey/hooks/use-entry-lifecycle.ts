"use client";

import { useCallback, useEffect } from "react";
import {
  createIdleEntryView,
  currentEntry,
  ENTRY_FLIGHT_MS,
  isExitingEntry,
  isInEntry,
  settleEntryView,
  startCloseEntry,
  startLeaveEntry,
  startOpenEntry,
  startSwitchEntry,
  wrapEntryIndex,
  type EntryRef,
} from "@/features/journey/lib/entry-view";
import type { JourneyBag } from "./journey-bag";

/**
 * Entry-view lifecycle: the settle timers and the open/switch/step/exit/
 * depart callbacks over the shared bag. `enterEntry` lives in
 * `useStepScroll` (it is a Flight to the entry's stop); `stepEntry` here
 * calls `launchEntryFlight` directly.
 */
export function useEntryLifecycle(bag: JourneyBag) {
  const {
    entryViewRef,
    entryViewTokenRef,
    entryViewTimerRef,
    cameraPoseRef,
    stepStateRef,
    setShownEntry,
    setHoveredEntry,
    entryCounts,
  } = bag;

  const clearEntryViewTimer = useCallback(() => {
    if (entryViewTimerRef.current !== null) {
      window.clearTimeout(entryViewTimerRef.current);
      entryViewTimerRef.current = null;
    }
  }, [entryViewTimerRef]);

  useEffect(() => clearEntryViewTimer, [clearEntryViewTimer]);

  /** Cancels any pending settle timeout and returns a new token, so older timeouts do nothing. */
  const restartEntryView = useCallback(() => {
    clearEntryViewTimer();
    entryViewTokenRef.current += 1;
    return entryViewTokenRef.current;
  }, [clearEntryViewTimer, entryViewTokenRef]);

  /** Back to the main vertical Journey, with no entry. */
  const resetEntryView = useCallback(() => {
    restartEntryView();
    entryViewRef.current = createIdleEntryView();
  }, [restartEntryView, entryViewRef]);

  /** Settles the entry Flight after `delayMs`, unless a newer one started, then calls `onSettled`. */
  const settleAfter = useCallback((token: number, delayMs: number, onSettled?: () => void) => {
    entryViewTimerRef.current = window.setTimeout(() => {
      if (entryViewTokenRef.current !== token) return;
      entryViewTimerRef.current = null;
      settleEntryView(entryViewRef, performance.now());
      onSettled?.();
    }, delayMs);
  }, [entryViewRef, entryViewTimerRef, entryViewTokenRef]);

  const clearEntryView = useCallback(() => {
    resetEntryView();
    setShownEntry(null);
    setHoveredEntry(null);
  }, [resetEntryView, setHoveredEntry, setShownEntry]);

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
    [restartEntryView, cameraPoseRef, entryViewRef, setHoveredEntry, setShownEntry],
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
    [entryCounts, restartEntryView, settleAfter, cameraPoseRef, entryViewRef, setHoveredEntry, setShownEntry, stepStateRef],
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
  }, [restartEntryView, settleAfter, cameraPoseRef, entryViewRef, setHoveredEntry, setShownEntry, stepStateRef]);

  const stepEntry = useCallback(
    (delta: 1 | -1) => {
      const settled = settleEntryView(entryViewRef, performance.now());
      if (!isInEntry(settled)) return;
      const { section, index } = currentEntry(settled)!;
      const count = entryCounts[section];
      if (count <= 1) return;
      launchEntryFlight({ section, index: wrapEntryIndex(index, delta, count) });
    },
    [entryCounts, launchEntryFlight, entryViewRef],
  );

  return {
    clearEntryView,
    resetEntryView,
    departFromEntry,
    launchEntryFlight,
    exitEntry,
    stepEntry,
  };
}

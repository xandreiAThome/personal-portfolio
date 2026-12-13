"use client";

import { useCallback, useEffect, useRef } from "react";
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
import type { CameraPose } from "@/features/journey/lib/progress";
import type { JourneyProviderState } from "./journey-provider-state";
import type { useStepScrollState } from "./use-step-scroll-state";

/**
 * Entry-view lifecycle: the settle timers and the open/switch/step/exit/
 * depart callbacks. Owns the entry-view refs (and the camera pose ref the
 * scene writes through the context); the step-scroll arrival cooldown is
 * not touched directly — the callbacks go through the step-scroll state
 * hook's `clearArrivalCooldown`/`guardArrivalCooldown`. `enterEntry` lives
 * in `useStepScroll` (it is a Flight to the entry's stop); `stepEntry` here
 * calls `launchEntryFlight` directly. `settleEntryViewNow` is the settle
 * other hooks need, so they never write the entry view ref themselves.
 */
export function useEntryLifecycle(
  providerState: Pick<JourneyProviderState, "setShownEntry" | "setHoveredEntry" | "entryCounts">,
  stepStateApi: ReturnType<typeof useStepScrollState>,
) {
  const { setShownEntry, setHoveredEntry, entryCounts } = providerState;
  const { clearArrivalCooldown, guardArrivalCooldown } = stepStateApi;

  const entryViewRef = useRef(createIdleEntryView());
  const entryViewTokenRef = useRef(0);
  const entryViewTimerRef = useRef<number | null>(null);
  const cameraPoseRef = useRef<CameraPose | null>(null);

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

  /** Settles the entry view at `nowMs` and returns it — the entry-owned part of a settle. */
  const settleEntryViewNow = useCallback(
    (nowMs: number) => settleEntryView(entryViewRef, nowMs),
    [],
  );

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
    [restartEntryView, setHoveredEntry, setShownEntry],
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
      clearArrivalCooldown();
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
    [
      entryCounts,
      restartEntryView,
      settleAfter,
      clearArrivalCooldown,
      setHoveredEntry,
      setShownEntry,
    ],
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
    guardArrivalCooldown(nowMs + ENTRY_FLIGHT_MS.exit);

    settleAfter(token, ENTRY_FLIGHT_MS.exit);
  }, [restartEntryView, settleAfter, guardArrivalCooldown, setHoveredEntry, setShownEntry]);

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

  return {
    entryViewRef,
    cameraPoseRef,
    settleEntryViewNow,
    clearEntryView,
    resetEntryView,
    departFromEntry,
    launchEntryFlight,
    exitEntry,
    stepEntry,
  };
}

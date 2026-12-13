"use client";

/* eslint-disable react-hooks/immutability -- the hooks mutate the provider-owned refs
   in the shared bag by design (ticket 12); arriving via props, the rule treats them
   as immutable, which does not hold for the ref bag. */
import { useCallback, useEffect, type RefObject } from "react";
import type Lenis from "lenis";
import { clickScrollTo } from "@/shared/lib/motion";
import {
  canScrollInDirection,
  completeFlight,
  createStepScrollState,
  flightDurationSec,
  flightTargetOf,
  HANDOFF_TOLERANCE_PX,
  handleStepGesture,
  entryId,
  parseEntryId,
  requestDirectFlight,
  SETTLE_COOLDOWN_MS,
  shouldBypassStepScroll,
  timelineFlightEasing,
  type JourneyStopId,
  type ScrollDirection,
} from "@/features/journey/lib/step-scroll";
import {
  currentEntry,
  ENTRY_FLIGHT_MS,
  entryScrollTarget,
  gateEntryScroll,
  isExitingEntry,
  isInEntry,
  settleEntryView,
  type EntryRef,
} from "@/features/journey/lib/entry-view";
import { skipArrival } from "@/features/journey/lib/arrival";
import { stopSectionId } from "@/features/journey/lib/section-hash";
import type { WaypointId } from "@/features/journey/lib/waypoints";
import type { JourneyBag } from "./journey-bag";
import type { useArrival } from "./use-arrival";
import type { useEntryLifecycle } from "./use-entry-lifecycle";
import type { useSectionHash } from "./use-section-hash";

/**
 * How long the camera blends off an entry into a vertical Flight of
 * `durationSec`: a little over half of it, at most 1.1 s.
 */
function departBlendMs(durationSec: number) {
  return Math.min(Math.round(durationSec * 1000 * 0.55), 1100);
}

/**
 * Step-scroll Flights and gestures: `executeFlight`, `flyToStop` (and the
 * `enterEntry`/`flyTo`/`flyToSection` wrappers) plus the wheel/touch/key/
 * pointer gesture effect. Cross-calls the entry lifecycle, the section-hash
 * sync, and the Arrival chrome sync through the APIs passed in.
 */
export function useStepScroll(
  bag: JourneyBag,
  entryApi: ReturnType<typeof useEntryLifecycle>,
  hashApi: ReturnType<typeof useSectionHash>,
  arrivalApi: ReturnType<typeof useArrival>,
  lenisRef: RefObject<Lenis | undefined>,
) {
  const {
    mode,
    timeline,
    stepStateRef,
    controlledStopsRef,
    flightTokenRef,
    directTargetRef,
    frame,
    verticalStopRef,
    waypointsRef,
    holdRanges,
    entryViewRef,
    entryScrollBusyUntilRef,
    entryCounts,
    arrivalRef,
  } = bag;
  const { departFromEntry, launchEntryFlight, exitEntry, stepEntry } = entryApi;
  const { syncSectionHash, releaseDirectTarget } = hashApi;
  const { syncArrivalChrome } = arrivalApi;

  const executeFlight = useCallback(
    (
      targetPx: number,
      durationSec: number,
      isControlled: boolean,
      onArrive?: () => void,
      directSectionTarget?: WaypointId,
    ) => {
      const token = ++flightTokenRef.current;
      if (directSectionTarget) {
        directTargetRef.current = directSectionTarget;
        syncSectionHash(directSectionTarget);
      } else {
        releaseDirectTarget();
      }
      frame.current.isFlightActive = true;
      const instance = lenisRef.current;
      if (instance) {
        const vh = Math.max(window.innerHeight, 1);
        const easing = timelineFlightEasing(
          timeline,
          instance.scroll / vh,
          targetPx / vh,
        );
        instance.scrollTo(targetPx, {
          duration: durationSec,
          easing,
          force: true,
          onComplete: () => {
            if (flightTokenRef.current !== token) return;
            if (isControlled) {
              stepStateRef.current = completeFlight(
                stepStateRef.current,
                controlledStopsRef.current,
                performance.now(),
              );
            }
            frame.current.isFlightActive = false;
            releaseDirectTarget();
            onArrive?.();
          },
        });
      } else {
        window.scrollTo({ top: targetPx, behavior: "smooth" });
        if (isControlled) {
          stepStateRef.current = completeFlight(
            stepStateRef.current,
            controlledStopsRef.current,
            performance.now() + Math.round(durationSec * 1000),
          );
        }
        frame.current.isFlightActive = false;
        releaseDirectTarget();
        onArrive?.();
      }
    },
    [timeline, syncSectionHash, releaseDirectTarget, controlledStopsRef, directTargetRef, flightTokenRef, frame, lenisRef, stepStateRef],
  );

  const flyToStop = useCallback(
    (stopId: JourneyStopId, options?: { onArrive?: () => void }) => {
      const onArrive = options?.onArrive;
      const itemTarget = parseEntryId(stopId);
      const sectionId = stopSectionId(stopId);

      if (mode !== "live") {
        const token = ++flightTokenRef.current;
        syncSectionHash(sectionId);
        if (lenisRef.current?.isStopped) {
          directTargetRef.current = null;
          onArrive?.();
          return;
        }
        directTargetRef.current = lenisRef.current ? sectionId : null;
        const finishStatic = () => {
          if (flightTokenRef.current !== token) return;
          releaseDirectTarget();
          onArrive?.();
        };
        const idx = waypointsRef.current.findIndex((w) => w.sectionId === sectionId);
        const holdRange = idx >= 0 ? holdRanges.current[idx] : undefined;
        if (holdRange) {
          clickScrollTo(lenisRef.current, holdRange.start, { onComplete: finishStatic });
        } else {
          const el = document.getElementById(sectionId);
          if (el) clickScrollTo(lenisRef.current, el, { onComplete: finishStatic });
          else finishStatic();
        }
        return;
      }

      const nowMs = performance.now();
      const target = flightTargetOf(stopId);

      // Clicking "Projects" or "Astrophotos" while in an Entry inside that section returns smoothly to its Intro.
      if (!itemTarget && (target === "projects" || target === "astrophotos")) {
        const settled = settleEntryView(entryViewRef, nowMs);
        if (settled.section === target && isInEntry(settled)) {
          syncSectionHash(sectionId);
          exitEntry();
          onArrive?.();
          return;
        }
      }

      // Entering or switching an entry inside the section we are already settled on.
      if (itemTarget && verticalStopRef.current === itemTarget.waypoint && !frame.current.isFlightActive) {
        const sectionStop = controlledStopsRef.current.find((s) => s.id === itemTarget.waypoint);
        if (sectionStop && Math.abs(window.scrollY - sectionStop.targetPx) <= 24) {
          syncSectionHash(sectionId);
          launchEntryFlight({ section: itemTarget.waypoint, index: itemTarget.index }, onArrive);
          return;
        }
      }

      // Leaving any open Entry (or active exit flight) into a vertical Flight.
      departFromEntry(nowMs, target === "contact" ? 1500 : undefined);

      const finish = itemTarget
        ? () => launchEntryFlight({ section: itemTarget.waypoint, index: itemTarget.index }, onArrive)
        : onArrive;

      if (controlledStopsRef.current.some((stop) => stop.id === target)) {
        const plan = requestDirectFlight(stepStateRef.current, controlledStopsRef.current, {
          targetId: target,
          scrollY: window.scrollY,
          nowMs,
        });
        if (!plan) {
          syncSectionHash(sectionId);
          finish?.();
          return;
        }
        stepStateRef.current = plan.state;
        executeFlight(plan.targetPx, plan.durationSec, true, finish, sectionId);
        return;
      }

      // Before the page is measured there are no controlled stops: fly to the Section directly.
      const stops = controlledStopsRef.current;
      stepStateRef.current = createStepScrollState(Math.max(stops.length - 1, 0));
      const idx = waypointsRef.current.findIndex((w) => w.sectionId === target);
      const holdRange = idx >= 0 ? holdRanges.current[idx] : undefined;
      const targetPx =
        holdRange?.start ??
        (() => {
          const el = document.getElementById(target);
          return el ? el.getBoundingClientRect().top + window.scrollY : null;
        })();
      if (targetPx === null || Math.abs(window.scrollY - targetPx) <= 2) {
        syncSectionHash(sectionId);
        finish?.();
        return;
      }
      const durationSec = Math.max(flightDurationSec(verticalStopRef.current, target), 1.6);
      executeFlight(targetPx, durationSec, false, finish, sectionId);
    },
    [
      mode,
      executeFlight,
      exitEntry,
      launchEntryFlight,
      departFromEntry,
      syncSectionHash,
      releaseDirectTarget,
      controlledStopsRef,
      directTargetRef,
      entryViewRef,
      flightTokenRef,
      frame,
      holdRanges,
      lenisRef,
      stepStateRef,
      verticalStopRef,
      waypointsRef,
    ],
  );

  const enterEntry = useCallback(
    (entry: EntryRef, options?: { onArrive?: () => void }) => {
      flyToStop(entryId(entry.section, entry.index), options);
    },
    [flyToStop],
  );

  // Attach controlled vertical step-scroll & cross-axis entry gesture listeners in live 3D mode.
  useEffect(() => {
    if (mode !== "live") return;

    const TOUCH_SWIPE_THRESHOLD_PX = 40;
    let touchStart: {
      x: number;
      y: number;
      target: EventTarget | null;
      handled: boolean;
    } | null = null;

    const hasOpenDialog = () => document.querySelector('[role="dialog"]') !== null;
    const isInOpenMenu = (target: EventTarget | null) =>
      target instanceof Element && target.closest('[role="menu"]') !== null;
    const hasScrollableAncestor = (target: EventTarget | null, direction: ScrollDirection) => {
      let node = target instanceof Element ? target : null;
      while (node && node !== document.body && node !== document.documentElement) {
        const overflowY = window.getComputedStyle(node).overflowY;
        if (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") {
          if (
            canScrollInDirection(
              {
                scrollTop: node.scrollTop,
                scrollHeight: node.scrollHeight,
                clientHeight: node.clientHeight,
              },
              direction,
            )
          ) {
            return true;
          }
        }
        node = node.parentElement;
      }
      return false;
    };

    /**
     * During the Arrival, the first wheel turn, touch, key press or click
     * jumps to its end. The input that skips it does not scroll the page:
     * the rest of that wheel gesture and that touch are swallowed.
     */
    let wheelQuietUntil = 0;
    let wheelSwallowEnd = 0;
    let swallowTouch = false;
    const skipArrivalNow = (nowMs: number) => {
      const before = arrivalRef.current;
      if (before.status !== "playing") return false;
      arrivalRef.current = skipArrival(before, nowMs);
      if (arrivalRef.current === before) return false;
      syncArrivalChrome();
      return true;
    };
    const swallowsWheel = (event: WheelEvent) => {
      const nowMs = performance.now();
      if (skipArrivalNow(nowMs)) {
        wheelSwallowEnd = nowMs + 1500;
      } else if (nowMs >= wheelQuietUntil || nowMs >= wheelSwallowEnd) {
        return false;
      }
      // A wheel gesture (with trackpad inertia) ends after a short pause.
      wheelQuietUntil = nowMs + 400;
      event.preventDefault();
      event.stopPropagation();
      return true;
    };
    const onPointerDown = () => {
      skipArrivalNow(performance.now());
    };

    const isEntryViewActive = (nowMs: number) => {
      const settled = settleEntryView(entryViewRef, nowMs);
      return { inEntry: isInEntry(settled), exiting: isExitingEntry(settled) };
    };

    /**
     * One scroll step in an Entry (wheel, vertical swipe or Up/Down keys): the
     * next or previous Entry, or back to the Intro Hold from the first one.
     * Returns "leave" from the last Entry on scroll down, so the caller flies
     * on to the next section; "handled" otherwise, also when the step is
     * ignored because the last one is still under way.
     */
    const scrollInEntry = (direction: ScrollDirection, nowMs: number): "handled" | "leave" => {
      const settled = settleEntryView(entryViewRef, nowMs);
      const entry = currentEntry(settled);
      if (!entry) return "handled";
      const target = entryScrollTarget(entry.index, entryCounts[entry.section], direction);
      const flightEnd = settled.flight ? settled.flight.startedAtMs + settled.flight.durationMs : 0;
      const stepMs =
        target.kind === "entry"
          ? ENTRY_FLIGHT_MS.switch
          : target.kind === "intro"
            ? ENTRY_FLIGHT_MS.exit
            : ENTRY_FLIGHT_MS.depart;
      const gate = gateEntryScroll(Math.max(entryScrollBusyUntilRef.current, flightEnd), nowMs, stepMs);
      entryScrollBusyUntilRef.current = gate.busyUntilMs;
      if (!gate.step) return "handled";
      if (target.kind === "next-section") return "leave";
      if (target.kind === "intro") exitEntry();
      else launchEntryFlight({ section: entry.section, index: target.index });
      return "handled";
    };

    const onWheel = (event: WheelEvent) => {
      if (swallowsWheel(event)) return;
      if (Math.abs(event.deltaY) < 1 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const direction: ScrollDirection = event.deltaY > 0 ? 1 : -1;
      if (
        shouldBypassStepScroll({
          sceneMode: mode,
          hasOpenDialog: hasOpenDialog(),
          kind: "wheel",
          inOpenMenu: isInOpenMenu(event.target),
          hasScrollableAncestor: hasScrollableAncestor(event.target, direction),
        })
      ) {
        return;
      }

      const nowMs = performance.now();
      const { inEntry, exiting } = isEntryViewActive(nowMs);

      if (exiting && direction === -1) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (inEntry && scrollInEntry(direction, nowMs) === "handled") {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      const transition = handleStepGesture(stepStateRef.current, controlledStopsRef.current, {
        direction,
        scrollY: window.scrollY,
        nowMs,
      });
      if (transition.action === "ignore") {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (inEntry || exiting) {
        departFromEntry(
          nowMs,
          transition.action === "pass-through" ? 1100 : departBlendMs(transition.durationSec),
        );
      }
      stepStateRef.current = transition.state;
      if (transition.action === "pass-through") return;

      event.preventDefault();
      event.stopPropagation();
      if (transition.action === "fly") {
        executeFlight(transition.targetPx, transition.durationSec, true);
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      if (skipArrivalNow(performance.now())) swallowTouch = true;
      if (swallowTouch) {
        touchStart = null;
        return;
      }
      if (event.touches.length !== 1) {
        touchStart = null;
        return;
      }
      const touch = event.touches[0];
      touchStart = {
        x: touch.clientX,
        y: touch.clientY,
        target: event.target,
        handled: false,
      };
    };

    const onTouchMove = (event: TouchEvent) => {
      if (swallowTouch) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (!touchStart || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touchStart.x - touch.clientX;
      const dy = touchStart.y - touch.clientY;
      const nowMs = performance.now();

      // Horizontal swipe cycles entries in a Project or Astrophoto Entry.
      if (Math.abs(dx) >= 10 && Math.abs(dx) > Math.abs(dy)) {
        if (
          isInEntry(settleEntryView(entryViewRef, nowMs)) &&
          !hasOpenDialog() &&
          !isInOpenMenu(touchStart.target)
        ) {
          event.preventDefault();
          if (!touchStart.handled && Math.abs(dx) >= TOUCH_SWIPE_THRESHOLD_PX) {
            touchStart.handled = true;
            stepEntry(dx > 0 ? 1 : -1);
          }
        }
        return;
      }

      if (Math.abs(dy) < 6 || Math.abs(dx) > Math.abs(dy)) return;

      const direction: ScrollDirection = dy > 0 ? 1 : -1;
      if (
        shouldBypassStepScroll({
          sceneMode: mode,
          hasOpenDialog: hasOpenDialog(),
          kind: "touch",
          inOpenMenu: isInOpenMenu(touchStart.target),
          hasScrollableAncestor: hasScrollableAncestor(touchStart.target, direction),
        })
      ) {
        return;
      }

      const { inEntry, exiting } = isEntryViewActive(nowMs);
      if (inEntry || (exiting && direction === -1)) {
        event.preventDefault();
        // Keep Lenis from seeing the gesture: its native touch branch stops the Flight.
        event.stopPropagation();
        if (!touchStart.handled && Math.abs(dy) >= TOUCH_SWIPE_THRESHOLD_PX) {
          touchStart.handled = true;
          if (!inEntry || scrollInEntry(direction, nowMs) === "handled") return;
          if (direction === 1) {
            const transition = handleStepGesture(stepStateRef.current, controlledStopsRef.current, {
              direction,
              scrollY: window.scrollY,
              nowMs,
            });
            if (transition.action === "ignore") return;
            if (transition.action === "fly") {
              departFromEntry(nowMs, departBlendMs(transition.durationSec));
              stepStateRef.current = transition.state;
              executeFlight(transition.targetPx, transition.durationSec, true);
            } else if (transition.action === "pass-through") {
              flyToStop("contact");
            }
          }
        }
        return;
      }

      const stops = controlledStopsRef.current;
      const boundaryStop = stops[stops.length - 1];
      const scrollY = window.scrollY;
      if (!stepStateRef.current.flight && boundaryStop) {
        if (scrollY > boundaryStop.targetPx + HANDOFF_TOLERANCE_PX) return;
        if (scrollY >= boundaryStop.targetPx - HANDOFF_TOLERANCE_PX && direction === 1) {
          const inCooldown =
            stepStateRef.current.lastArrivalAtMs !== null &&
            stepStateRef.current.lastDirection === 1 &&
            nowMs - stepStateRef.current.lastArrivalAtMs < SETTLE_COOLDOWN_MS;
          if (!inCooldown) return;
        }
        if (scrollY <= 2 && direction === -1) return;
      }

      event.preventDefault();
      // Keep Lenis from seeing the gesture: its native touch branch stops the Flight.
      event.stopPropagation();
      if (!touchStart.handled && Math.abs(dy) >= TOUCH_SWIPE_THRESHOLD_PX) {
        touchStart.handled = true;
        const transition = handleStepGesture(stepStateRef.current, stops, {
          direction,
          scrollY,
          nowMs,
        });
        stepStateRef.current = transition.state;
        if (transition.action === "fly") {
          executeFlight(transition.targetPx, transition.durationSec, true);
        }
      }
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (swallowTouch) {
        if (event.touches.length === 0) swallowTouch = false;
        event.stopPropagation();
        return;
      }
      // A swipe that started a Flight must not reach Lenis, or its touch inertia stops the Flight.
      if (touchStart?.handled) event.stopPropagation();
      touchStart = null;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (skipArrivalNow(performance.now())) {
        // Tab still moves the focus. Any other key only ends the Arrival.
        if (event.key !== "Tab") event.preventDefault();
        return;
      }
      const active =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : event.target instanceof HTMLElement
            ? event.target
            : null;

      const bypass = () =>
        shouldBypassStepScroll({
          sceneMode: mode,
          hasOpenDialog: hasOpenDialog(),
          kind: "keyboard",
          key: event.key,
          hasModifierKey: event.metaKey || event.ctrlKey || event.altKey,
          targetTagName: active?.tagName,
          targetRole: active?.getAttribute("role"),
          targetIsContentEditable: active?.isContentEditable,
          inOpenMenu: isInOpenMenu(active),
        });

      const nowMs = performance.now();

      // Escape closes the Entry and goes back to the section Intro (when no modal dialog is open).
      if (event.key === "Escape") {
        if (hasOpenDialog() || isInOpenMenu(active)) return;
        if (isInEntry(settleEntryView(entryViewRef, nowMs))) {
          event.preventDefault();
          exitEntry();
        }
        return;
      }

      // Left / Right arrows cycle entries (or enter entry 0 from an Intro Hold on ArrowRight).
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (bypass()) return;
        if (isInEntry(settleEntryView(entryViewRef, nowMs))) {
          event.preventDefault();
          stepEntry(event.key === "ArrowRight" ? 1 : -1);
          return;
        }
        if (
          event.key === "ArrowRight" &&
          !frame.current.isFlightActive &&
          (verticalStopRef.current === "projects" || verticalStopRef.current === "astrophotos")
        ) {
          event.preventDefault();
          launchEntryFlight({ section: verticalStopRef.current, index: 0 });
        }
        return;
      }

      let direction: ScrollDirection | null = null;
      if (event.key === "ArrowDown" || event.key === "PageDown") direction = 1;
      else if (event.key === "ArrowUp" || event.key === "PageUp") direction = -1;
      else if (event.key === " " || event.key === "Spacebar") {
        direction = event.shiftKey ? -1 : 1;
      }
      if (direction === null) return;
      if (bypass()) return;

      const { inEntry, exiting } = isEntryViewActive(nowMs);

      if (exiting && direction === -1) {
        event.preventDefault();
        return;
      }
      if (inEntry && scrollInEntry(direction, nowMs) === "handled") {
        event.preventDefault();
        return;
      }

      const transition = handleStepGesture(stepStateRef.current, controlledStopsRef.current, {
        direction,
        scrollY: window.scrollY,
        nowMs,
      });
      if (transition.action === "ignore") {
        event.preventDefault();
        return;
      }
      if (transition.action === "pass-through") {
        if ((inEntry || exiting) && direction === 1) {
          event.preventDefault();
          flyToStop("contact");
        }
        return;
      }

      if (inEntry || exiting) {
        departFromEntry(nowMs, departBlendMs(transition.durationSec));
      }
      stepStateRef.current = transition.state;
      event.preventDefault();
      if (transition.action === "fly") {
        executeFlight(transition.targetPx, transition.durationSec, true);
      }
    };

    window.addEventListener("wheel", onWheel, { capture: true, passive: false });
    window.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
    window.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
    window.addEventListener("touchend", onTouchEnd, { capture: true, passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { capture: true, passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, { capture: true });
      window.removeEventListener("wheel", onWheel, { capture: true });
      window.removeEventListener("touchstart", onTouchStart, { capture: true });
      window.removeEventListener("touchmove", onTouchMove, { capture: true });
      window.removeEventListener("touchend", onTouchEnd, { capture: true });
      window.removeEventListener("touchcancel", onTouchEnd, { capture: true });
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    mode,
    executeFlight,
    exitEntry,
    departFromEntry,
    stepEntry,
    launchEntryFlight,
    flyToStop,
    syncArrivalChrome,
    entryCounts,
    arrivalRef,
    controlledStopsRef,
    entryScrollBusyUntilRef,
    entryViewRef,
    frame,
    stepStateRef,
    verticalStopRef,
  ]);

  const flyTo = useCallback(
    (index: number) => {
      const wp = waypointsRef.current[index];
      if (wp) {
        flyToStop(wp.sectionId);
        return;
      }
      const holdRange = holdRanges.current[index];
      if (holdRange) clickScrollTo(lenisRef.current, holdRange.start);
    },
    [flyToStop, holdRanges, lenisRef, waypointsRef],
  );

  const flyToSection = useCallback(
    (sectionId: WaypointId) => {
      flyToStop(sectionId);
    },
    [flyToStop],
  );

  return { flyToStop, enterEntry, flyTo, flyToSection };
}

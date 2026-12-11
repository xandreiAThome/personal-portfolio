"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { focusFlight, tabRedirect } from "./focus-hold";
import type { ControlledStop, JourneyStopId } from "./step-scroll";

/** The attribute that names the Journey stop of a Plate or a phone caption. */
export const JOURNEY_STOP_ATTRIBUTE = "data-journey-stop";

/** How long a Flight started by keyboard focus counts as the camera's stop: the longest Flight plus entering an entry. */
const FOCUS_FLIGHT_MS = 4000;

/** How soon after a Tab key press a focus change counts as made by Tab. */
const TAB_WINDOW_MS = 250;

const CONTROLS = `[${JOURNEY_STOP_ATTRIBUTE}] :is(a[href], button, input, select, textarea, [tabindex])`;

function stopOf(target: EventTarget | null): JourneyStopId | null {
  if (!(target instanceof Element)) return null;
  const owner = target.closest(`[${JOURNEY_STOP_ATTRIBUTE}]`);
  return (owner?.getAttribute(JOURNEY_STOP_ATTRIBUTE) as JourneyStopId | null) ?? null;
}

function isTabbable(el: HTMLElement): boolean {
  if (el.tabIndex < 0 || el.closest("[inert]")) return false;
  if ((el as HTMLButtonElement).disabled) return false;
  return el.checkVisibility?.() ?? true;
}

export interface PlateFocusOptions {
  /** True in the live 3D Journey once the scene is ready. */
  enabled: boolean;
  /** Where the camera holds: the active stop. */
  activeStop: JourneyStopId;
  /** The vertical stops of the Journey and their scroll positions. */
  stops: RefObject<readonly ControlledStop[]>;
  flyToStop: (stopId: JourneyStopId) => void;
}

/**
 * Keyboard focus and the camera. When focus lands on a Plate (or a phone
 * caption) of another Hold, the camera flies to that Hold, so the focused
 * control is on screen. Tab from outside the current Hold (the navigation, the
 * page itself, or a Hold the visitor scrolled away from) goes to the current
 * Hold first, so Tab at Contact reaches the form and not the Hero buttons.
 */
export function usePlateFocusFlights({ enabled, activeStop, stops, flyToStop }: PlateFocusOptions) {
  const latest = useRef({ activeStop, flyToStop });
  useLayoutEffect(() => {
    latest.current = { activeStop, flyToStop };
  });

  useEffect(() => {
    if (!enabled) return;
    let focusTarget: { stop: JourneyStopId; untilMs: number } | null = null;
    let tab = { atMs: -Infinity, backward: false };
    let redirecting = false;

    const cameraStop = () =>
      focusTarget && performance.now() < focusTarget.untilMs ? focusTarget.stop : latest.current.activeStop;

    const flyToFocus = (stop: JourneyStopId) => {
      const flight = focusFlight({ plateStop: stop, cameraStop: cameraStop(), stops: stops.current });
      if (!flight) return;
      focusTarget = { stop: flight.stopId, untilMs: performance.now() + FOCUS_FLIGHT_MS };
      latest.current.flyToStop(flight.stopId);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab") tab = { atMs: performance.now(), backward: event.shiftKey };
    };

    const onFocusIn = (event: FocusEvent) => {
      const stop = stopOf(event.target);
      if (!stop) return;
      if (!redirecting && performance.now() - tab.atMs < TAB_WINDOW_MS) {
        const controls = Array.from(document.querySelectorAll<HTMLElement>(CONTROLS)).filter(isTabbable);
        const index = tabRedirect({
          controls: controls.map((el) => stopOf(el)!),
          targetStop: stop,
          fromStop: stopOf(event.relatedTarget),
          cameraStop: cameraStop(),
          backward: tab.backward,
        });
        const next = index === null ? null : controls[index];
        if (next && next !== event.target) {
          // The page never sees focus on the skipped control, so it does not fly there.
          event.stopImmediatePropagation();
          redirecting = true;
          next.focus({ preventScroll: true });
          redirecting = false;
          return;
        }
      }
      flyToFocus(stop);
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("focusin", onFocusIn, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("focusin", onFocusIn, true);
    };
  }, [enabled, stops]);
}

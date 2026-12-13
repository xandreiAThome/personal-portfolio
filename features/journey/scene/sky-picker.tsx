"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { Camera } from "three";
import { Vector3 } from "three";
import type { Vec3 } from "@/features/sky/lib/vector";
import { canvasPixels } from "@/features/journey/lib/plate";

/** Hit-test radius around a projected 3D sky target, in CSS pixels. */
const PICK_RADIUS_PX = 28;
/** Maximum pointer movement between down and up to count as a click/tap, in CSS pixels. */
const CLICK_DRAG_LIMIT_PX = 8;

interface SkyTargetPickerProps {
  /** 3D world positions of the clickable targets (e.g. Project stars or deep-sky objects). */
  positions: readonly Vec3[];
  /** Coarse React-level gate (active at the corresponding Intro Hold). */
  enabled: boolean;
  /** Frame-exact gate (true only when settled at the Intro Hold, outside Flights, including the Flight back from an entry). */
  canPick: () => boolean;
  /** Called when the pointer enters or leaves a target in the 3D sky. */
  onHover: (index: number | null) => void;
  /** Called when the visitor clicks or taps a target directly in the 3D sky. */
  onSelect: (index: number) => void;
}

function isOverIntroPlate(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-intro-plate]") !== null;
}

function isOverInteractiveHtml(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return (
    target.closest(
      'a, button, input, textarea, select, [role="dialog"], [role="menu"], [data-intro-plate]',
    ) !== null
  );
}

/**
 * Window-level screen-projected pointer picker for 3D sky targets (Project
 * stars at Projects Intro, deep-sky objects at Astrophotos Intro). Supports
 * both desktop hover/click and direct touch taps without stealing scroll or
 * HTML pointer events from the canvas.
 */
export function SkyTargetPicker({
  positions,
  enabled,
  canPick,
  onHover,
  onSelect,
}: SkyTargetPickerProps) {
  const { camera, size } = useThree();
  const cameraRef = useRef<Camera>(camera);
  const sizeRef = useRef(size);
  const positionsRef = useRef(positions);
  const canPickRef = useRef(canPick);
  const onHoverRef = useRef(onHover);
  const onSelectRef = useRef(onSelect);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const hovered = useRef<number | null>(null);
  const downAt = useRef<{ x: number; y: number; index: number } | null>(null);
  const projected = useRef(new Vector3());

  useLayoutEffect(() => {
    cameraRef.current = camera;
    sizeRef.current = size;
    positionsRef.current = positions;
    canPickRef.current = canPick;
    onHoverRef.current = onHover;
    onSelectRef.current = onSelect;
  });

  const hitTest = useCallback((clientX: number, clientY: number): number | null => {
    if (!canPickRef.current()) return null;
    const cam = cameraRef.current;
    const s = sizeRef.current;
    const pts = positionsRef.current;
    let best = PICK_RADIUS_PX;
    let nearest: number | null = null;
    for (let i = 0; i < pts.length; i++) {
      const point = projected.current.set(...pts[i]).project(cam);
      if (point.z > 1) continue;
      const { x, y } = canvasPixels(point, s);
      const dist = Math.hypot(x + s.left - clientX, y + s.top - clientY);
      if (dist < best) {
        best = dist;
        nearest = i;
      }
    }
    return nearest;
  }, []);

  useEffect(() => {
    if (!enabled) {
      if (hovered.current !== null) {
        hovered.current = null;
        onHoverRef.current(null);
      }
      document.body.style.cursor = "";
      pointer.current = null;
      downAt.current = null;
      return;
    }

    const onMove = (event: PointerEvent) => {
      if (isOverInteractiveHtml(event.target)) {
        pointer.current = null;
        if (hovered.current !== null) {
          const enteredIntroPlate = isOverIntroPlate(event.target);
          hovered.current = null;
          document.body.style.cursor = "";
          // Don't overwrite Intro Plate hover state if the pointer moved straight onto the Plate.
          if (!enteredIntroPlate) onHoverRef.current(null);
        }
        return;
      }
      pointer.current = { x: event.clientX, y: event.clientY };
    };

    const onLeave = () => {
      pointer.current = null;
      downAt.current = null;
      if (hovered.current !== null) {
        hovered.current = null;
        document.body.style.cursor = "";
        onHoverRef.current(null);
      }
    };

    const onDown = (event: PointerEvent) => {
      if ((event.pointerType === "mouse" && event.button !== 0) || isOverInteractiveHtml(event.target)) {
        downAt.current = null;
        return;
      }
      // Hit-test directly on pointerdown so touch taps (without prior hover) work immediately.
      const hit = hitTest(event.clientX, event.clientY);
      downAt.current = hit !== null ? { x: event.clientX, y: event.clientY, index: hit } : null;
    };

    const onUp = (event: PointerEvent) => {
      const start = downAt.current;
      downAt.current = null;
      if (!start || (event.pointerType === "mouse" && event.button !== 0) || isOverInteractiveHtml(event.target)) {
        return;
      }
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (moved <= CLICK_DRAG_LIMIT_PX && hitTest(event.clientX, event.clientY) === start.index) {
        onSelectRef.current(start.index);
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.body.style.cursor = "";
      pointer.current = null;
      downAt.current = null;
    };
  }, [enabled, hitTest]);

  useFrame(({ camera: frameCamera, size: frameSize }) => {
    cameraRef.current = frameCamera;
    sizeRef.current = frameSize;
    const nearest =
      enabled && pointer.current ? hitTest(pointer.current.x, pointer.current.y) : null;
    if (nearest !== hovered.current) {
      hovered.current = nearest;
      document.body.style.cursor = nearest !== null ? "pointer" : "";
      onHoverRef.current(nearest);
    }
  });

  return null;
}

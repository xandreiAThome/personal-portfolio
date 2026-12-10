"use client";

import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { SkyLabel } from "@/components/atoms/sky-label";
import type { Vec3 } from "@/lib/sky/vector";

/** A name next to a point of the scene. */
export interface SceneLabel {
  id: string;
  position: Vec3;
  text: string;
  /** Moves the label down (positive) or up (negative) from its point, in CSS pixels. */
  offset?: number;
  strong?: boolean;
}

type LabelElements = Map<string, HTMLElement>;

/**
 * Turns a point projected by `Vector3.project` (normalized device
 * coordinates, -1 to 1) into CSS pixels from the top left of the canvas.
 */
export function canvasPixels(projected: Vector3, size: { width: number; height: number }) {
  return {
    x: ((projected.x + 1) / 2) * size.width,
    y: ((1 - projected.y) / 2) * size.height,
  };
}

/** The DOM elements of the labels, shared by `LabelLayer` and `LabelProjector`. */
export function useLabelElements() {
  return useRef<LabelElements>(new Map());
}

/**
 * The labels, as plain HTML over the canvas. `LabelProjector` moves them to
 * their points every frame. Put it next to the `<Canvas>`, not inside it.
 */
export function LabelLayer({
  labels,
  elements,
}: {
  labels: readonly SceneLabel[];
  elements: RefObject<LabelElements>;
}) {
  return (
    <div className="absolute inset-0 overflow-hidden">
      {labels.map(({ id, text, offset, strong }) => (
        <div
          key={id}
          ref={(element) => {
            if (element) elements.current.set(id, element);
            else elements.current.delete(id);
          }}
          className="absolute left-0 top-0 invisible"
        >
          <div className="-translate-x-1/2 -translate-y-1/2">
            <SkyLabel offset={offset} strong={strong}>
              {text}
            </SkyLabel>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Puts each label of `LabelLayer` on its point. Put it inside the `<Canvas>`. */
export function LabelProjector({
  labels,
  elements,
}: {
  labels: readonly SceneLabel[];
  elements: RefObject<LabelElements>;
}) {
  const point = useRef(new Vector3());

  useFrame(({ camera, size }) => {
    for (const { id, position } of labels) {
      const element = elements.current.get(id);
      if (!element) continue;
      const projected = point.current.set(...position).project(camera);
      const visible = projected.z < 1 && Math.abs(projected.x) < 1.2 && Math.abs(projected.y) < 1.2;
      element.style.visibility = visible ? "visible" : "hidden";
      if (!visible) continue;
      const { x, y } = canvasPixels(projected, size);
      element.style.transform = `translate(${x}px, ${y}px)`;
    }
  });

  return null;
}

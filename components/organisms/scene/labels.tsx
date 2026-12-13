"use client";

import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { Vector3 } from "three";
import { SkyLabel } from "@/components/atoms/sky-label";
import {
  LABEL_PRIORITY,
  resolveLabelOverlaps,
  type ProjectedLabelBox,
} from "@/lib/journey/label-overlap";
import { NARROW_SCREEN } from "@/shared/lib/browser-support";
import type { Vec3 } from "@/features/sky/lib/vector";
import { canvasPixels } from "@/lib/journey/plate";
import { usePlateStage } from "@/components/organisms/scene/plate-stage";

/** How far, in CSS pixels, labels keep clear of a Plate, a phone caption or a 3D heading. */
const OBSTACLE_MARGIN_PX = 6;
/** The gap, in CSS pixels, between a point and a label on its right. */
const SIDE_GAP_PX = 10;

/** A name next to a point of the scene. */
export interface SceneLabel {
  id: string;
  position: Vec3;
  text: string;
  /** Moves the label down (positive) or up (negative) from its point, in CSS pixels. */
  offset?: number;
  /**
   * "center" (default): the label is centered on its point. "right": it starts
   * just right of its point, like a marker label on an atlas plate, so it stays
   * clear of a Plate on the point's left.
   */
  side?: "center" | "right";
  strong?: boolean;
  /**
   * "landmark": a regional caption set apart from star names (display serif
   * italic with a short rule beneath). Undefined: an ordinary name label.
   */
  variant?: "landmark";
  /** Higher priority wins when two labels overlap (planets > skills > cardinals). */
  priority?: number;
}

type LabelElements = Map<string, HTMLElement>;

/** The DOM elements of the labels, shared by `LabelLayer` and `LabelProjector`. */
export function useLabelElements() {
  return useRef<LabelElements>(new Map());
}

/**
 * The labels, as plain HTML over the canvas. `LabelProjector` moves them to
 * their points every frame and fades out lower-priority overlapping labels.
 * Put it next to the `<Canvas>`, not inside it.
 */
export function LabelLayer({
  labels,
  elements,
  layerRef,
}: {
  labels: readonly SceneLabel[];
  elements: RefObject<LabelElements>;
  layerRef?: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div ref={layerRef} className="pointer-events-none absolute inset-0 overflow-hidden">
      {labels.map(({ id, text, offset, side, strong, variant }) => (
        <div
          key={id}
          ref={(element) => {
            if (element) elements.current.set(id, element);
            else elements.current.delete(id);
          }}
          className="invisible absolute left-0 top-0 transition-opacity duration-300"
        >
          <div
            // A transform, not a margin: the overlap check measures the label without the gap.
            style={{ translate: `${side === "right" ? `${SIDE_GAP_PX}px` : "-50%"} -50%` }}
          >
            <SkyLabel offset={offset} strong={strong} variant={variant}>
              {text}
            </SkyLabel>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Puts each label of `LabelLayer` on its point and resolves overlaps by
 * priority so lower-priority labels fade out cleanly. Labels also fade out
 * where they would cover the readout, an active Plate, a phone caption or a
 * 3D heading (see `PlateStageApi.labelObstacles`), so the content of a Hold
 * stays easy to read. Put inside `<Canvas>`.
 */
export function LabelProjector({
  labels,
  elements,
  layerRef,
  getLayerOpacity,
}: {
  labels: readonly SceneLabel[];
  elements: RefObject<LabelElements>;
  layerRef?: RefObject<HTMLDivElement | null>;
  /** Optional `0..1` multiplier for the entire label layer (e.g. fading out during Flights). */
  getLayerOpacity?: () => number;
}) {
  const point = useRef(new Vector3());
  const cachedSizes = useRef<Map<string, { width: number; height: number }>>(new Map());
  const stage = usePlateStage();

  useFrame(({ camera, size }) => {
    if (layerRef?.current && getLayerOpacity) {
      const layerOpacity = Math.min(Math.max(getLayerOpacity(), 0), 1);
      layerRef.current.style.opacity = layerOpacity.toFixed(3);
      if (layerOpacity <= 0.005) return;
    }

    const candidates: ProjectedLabelBox[] = [];
    const positions = new Map<string, { x: number; y: number }>();

    for (const label of labels) {
      const element = elements.current.get(label.id);
      if (!element) continue;
      const projected = point.current.set(...label.position).project(camera);
      const onScreen =
        projected.z < 1 && Math.abs(projected.x) < 1.08 && Math.abs(projected.y) < 1.08;
      if (!onScreen) {
        element.style.visibility = "hidden";
        element.style.opacity = "0";
        continue;
      }

      const { x, y } = canvasPixels(projected, size);
      positions.set(label.id, { x, y });

      let dims = cachedSizes.current.get(label.id);
      if (!dims || dims.width === 0) {
        // Estimate width conservatively if element hasn't laid out yet, otherwise measure once.
        const w = element.offsetWidth || Math.max(label.text.length * 8.5 + 12, 32);
        const h = element.offsetHeight || 16;
        dims = { width: w, height: h };
        cachedSizes.current.set(label.id, dims);
      }

      candidates.push({
        id: label.id,
        // The overlap check uses the center of the label's box.
        x: label.side === "right" ? x + SIDE_GAP_PX + dims.width / 2 : x,
        y: y + (label.offset ?? 0),
        width: dims.width,
        height: dims.height,
        priority: label.priority ?? LABEL_PRIORITY.skill,
      });
    }

    const isNarrow = size.width < NARROW_SCREEN;
    const safeBounds = isNarrow
      ? { left: 12, top: 136, right: size.width - 42, bottom: size.height - 20 }
      : { left: 16, top: 76, right: size.width - 72, bottom: size.height - 16 };
    const readoutRect = isNarrow
      ? { left: size.width - 270, top: 56, right: size.width, bottom: 142 }
      : { left: size.width - 295, top: size.height - 115, right: size.width, bottom: size.height };
    const avoidRects = [
      readoutRect,
      ...(stage?.labelObstacles() ?? []).map((rect) => ({
        left: rect.left - OBSTACLE_MARGIN_PX,
        top: rect.top - OBSTACLE_MARGIN_PX,
        right: rect.right + OBSTACLE_MARGIN_PX,
        bottom: rect.bottom + OBSTACLE_MARGIN_PX,
      })),
    ];

    const visibleIds = resolveLabelOverlaps(candidates, 6, { safeBounds, avoidRects });

    for (const [id, { x, y }] of positions) {
      const element = elements.current.get(id);
      if (!element) continue;
      element.style.visibility = "visible";
      element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      element.style.opacity = visibleIds.has(id) ? "1" : "0";
    }
  });

  return null;
}

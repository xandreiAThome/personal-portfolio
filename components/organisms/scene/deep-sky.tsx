"use client";

import { useMemo } from "react";
import { deepSkyDistance, type SceneLayout } from "@/lib/sky/layout";
import type { SkyPosition } from "@/lib/sky/coordinates";
import { scale } from "@/lib/sky/vector";
import { FadeGroup } from "./fade";
import type { SceneLabel } from "./labels";
import { StarPoints, starPointData } from "./star-points";

/**
 * The object of one Astrophoto, as the scene needs it. The page sends only
 * these, because the whole catalog is too large for the browser.
 */
export interface DeepSkyTarget extends SkyPosition {
  slug: string;
  /** The name to show, such as "M42". */
  label: string;
  /** The distance from Earth in light-years, or undefined if it is not known. */
  distance?: number;
}

/** An object in its true direction from Earth, at a compressed distance. */
function targetPosition(layout: SceneLayout, target: DeepSkyTarget) {
  return scale(layout.direction(target), deepSkyDistance(target.distance));
}

/** The names of the Astrophoto objects. The one in view is strong. */
export function deepSkyLabels(
  layout: SceneLayout,
  targets: readonly DeepSkyTarget[],
  active: number,
): SceneLabel[] {
  return targets.map((target, index) => ({
    id: `astrophoto-${target.slug}`,
    position: targetPosition(layout, target),
    text: target.label,
    offset: 20,
    strong: index === active,
  }));
}

/** The objects of the Astrophotos, each in its true direction from Earth. */
export function DeepSky({ layout, targets }: { layout: SceneLayout; targets: readonly DeepSkyTarget[] }) {
  const points = useMemo(
    () =>
      starPointData(
        targets.map((target) => ({
          position: targetPosition(layout, target),
          // Above 1, so the bloom makes it glow.
          color: [1.6, 1.25, 2.2],
          size: 26,
        })),
      ),
    [layout, targets],
  );

  return (
    <FadeGroup part="deepSky">
      <StarPoints points={points} />
    </FadeGroup>
  );
}

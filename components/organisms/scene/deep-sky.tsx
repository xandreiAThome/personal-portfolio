"use client";

import { useMemo } from "react";
import { deepSkyPosition, type SceneLayout } from "@/lib/sky/layout";
import type { SkyPosition } from "@/lib/sky/coordinates";
import { FadeGroup } from "./fade";
import type { SceneLabel } from "./labels";
import { StarPoints, starPointData } from "./star-points";

/**
 * The object of one Astrophoto, as the scene needs it. The page sends only
 * these, because the whole catalog is too large for the browser.
 */
export interface DeepSkyTarget extends SkyPosition {
  slug: string;
  /** The catalog name for its label, such as "M42". */
  label: string;
  /** The object name for its 3D heading: the common name, such as "Great Orion Nebula", or else `label`. */
  name: string;
  /** The distance from Earth in light-years, or undefined if it is not known. */
  distance?: number;
}

/**
 * The names of the Astrophoto objects. The object in view has its Plate and
 * its 3D name, so its label steps aside. At the Astrophotos Intro, hovering an
 * object highlights its label.
 */
export function deepSkyLabels(
  layout: SceneLayout,
  targets: readonly DeepSkyTarget[],
  active: number | null,
  hovered: number | null = null,
): SceneLabel[] {
  return targets.flatMap((target, index) =>
    index === active
      ? []
      : [
          {
            id: `astrophoto-${target.slug}`,
            position: deepSkyPosition(layout, target),
            text: hovered === index ? target.name : target.label,
            offset: 20,
            strong: hovered === index,
          },
        ],
  );
}

/** The objects of the Astrophotos, each in its true direction from Earth. */
export function DeepSky({ layout, targets }: { layout: SceneLayout; targets: readonly DeepSkyTarget[] }) {
  const points = useMemo(
    () =>
      starPointData(
        targets.map((target) => ({
          position: deepSkyPosition(layout, target),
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

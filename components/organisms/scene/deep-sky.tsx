"use client";

import { useMemo } from "react";
import { LABEL_PRIORITY } from "@/features/journey/lib/label-overlap";
import { deepSkyPosition, type SceneLayout } from "@/features/sky/lib/layout";
import type { SkyPosition } from "@/features/sky/lib/coordinates";
import { FadeGroup } from "@/features/journey/scene/fade";
import type { SceneLabel } from "@/features/journey/scene/labels";
import { PillarsOfCreation, pillarsLabelPosition } from "./pillars-of-creation";
import { StarPoints, starPointData } from "@/features/sky/scene/star-points";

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
 * The names of the Astrophoto objects, plus the quiet landmark label for the
 * Pillars of Creation (M16). The object in view has its Plate and its 3D name,
 * so its label steps aside. At the Astrophotos Intro, hovering an object
 * highlights its label and wins over the M16 landmark label on overlap.
 */
export function deepSkyLabels(
  layout: SceneLayout,
  targets: readonly DeepSkyTarget[],
  active: number | null,
  hovered: number | null = null,
): SceneLabel[] {
  return [
    ...targets.flatMap((target, index) =>
      index === active
        ? []
        : [
            {
              id: `astrophoto-${target.slug}`,
              position: deepSkyPosition(layout, target),
              text: hovered === index ? target.name : target.label,
              offset: 20,
              strong: hovered === index,
              priority: hovered === index ? LABEL_PRIORITY.activeProjectStar : LABEL_PRIORITY.projectStar,
            },
          ],
    ),
    {
      id: "landmark-m16-pillars",
      position: pillarsLabelPosition(layout),
      text: "Pillars of Creation · M16",
      offset: 18,
      priority: LABEL_PRIORITY.nearbyStar,
    },
  ];
}

/**
 * The deep-sky layer: the Pillars of Creation at M16's true direction from
 * Earth, plus the glowing markers of each Astrophoto's object.
 */
export function DeepSky({
  layout,
  targets,
  particleShare,
}: {
  layout: SceneLayout;
  targets: readonly DeepSkyTarget[];
  particleShare: number;
}) {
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
      <PillarsOfCreation layout={layout} particleShare={particleShare} />
      <StarPoints points={points} renderOrder={3} />
    </FadeGroup>
  );
}

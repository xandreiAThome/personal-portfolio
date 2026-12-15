"use client";

import { useMemo } from "react";
import { LABEL_PRIORITY } from "@/features/journey/lib/label-overlap";
import { projectsIntroFrame } from "@/features/journey/lib/star-flight";
import { nearbyStarPosition, type SceneLayout } from "@/features/sky/lib/layout";
import { NEARBY_STARS, type NearbyStar } from "@/features/sky/lib/stars";
import { starColor } from "@/features/sky/lib/star-color";
import { scale } from "@/features/sky/lib/vector";
import { FadeGroup } from "@/features/journey/scene/fade";
import type { SceneLabel } from "@/features/journey/scene/labels";
import { StarPoints, starPointData } from "@/features/sky/scene/star-points";
import { RockyEridian } from "./rocky-eridian";

/** A Project and the nearby star where it sits. */
export interface ProjectStar {
  slug: string;
  title: string;
  star: NearbyStar;
}

/**
 * Anchor point for the quiet `"Local Stellar Neighborhood"` sky label: just
 * beneath the nearby-stars cluster at the Projects Intro overview, matching
 * the vertical atlas-caption rhythm of `"Pillars of Creation · M16"`.
 */
function neighborhoodLabelPosition(layout: SceneLayout) {
  const { up } = projectsIntroFrame(layout, false);
  // 480 units below the Sun: past the orbit rings on wide screens, and still
  // clear of the phone Intro Plate, which the label would hide behind at 750.
  return scale(up, -480);
}

/**
 * The names of the nearby stars, the Sun, and (at the Projects Intro overview)
 * the quiet landmark label for the Local Stellar Neighborhood. The Project
 * stars win over other labels on overlap, and the active or hovered Project
 * star is drawn strong.
 */
export function nearbyStarLabels(
  layout: SceneLayout,
  projectStars: readonly ProjectStar[],
  activeProject: number | null = null,
  hoveredProject: number | null = null,
): SceneLabel[] {
  const projectNames = new Set(projectStars.map(({ star }) => star.name));
  const highlighted = activeProject ?? hoveredProject;
  return [
    ...projectStars.map(({ slug, star }, index) => ({
      id: `project-${slug}`,
      position: nearbyStarPosition(layout, star),
      text: star.name,
      offset: 18,
      strong: index === highlighted,
      priority: index === highlighted ? LABEL_PRIORITY.activeProjectStar : LABEL_PRIORITY.projectStar,
    })),
    ...NEARBY_STARS.filter((star) => !projectNames.has(star.name)).map((star) => ({
      id: `nearby-${star.name}`,
      position: nearbyStarPosition(layout, star),
      text: star.name,
      offset: 12,
      priority: LABEL_PRIORITY.nearbyStar,
    })),
    { id: "nearby-Sun", position: [0, 0, 0], text: "Sun", offset: 16, priority: LABEL_PRIORITY.planet },
    ...(activeProject === null
      ? [
          {
            id: "landmark-local-stellar-neighborhood",
            position: neighborhoodLabelPosition(layout),
            text: "Local Stellar Neighborhood",
            offset: 18,
            variant: "landmark" as const,
            priority: LABEL_PRIORITY.landmark,
          },
        ]
      : []),
  ];
}

/**
 * The real stars near the Sun, in their true directions at compressed
 * distances. The stars of the Projects are large and named. The Sun is at
 * the center.
 */
export function NearbyStars({ layout, projectStars }: { layout: SceneLayout; projectStars: readonly ProjectStar[] }) {

  const points = useMemo(() => {
    const projectNames = new Set(projectStars.map(({ star }) => star.name));
    // Sizes are in scene units: the points shrink with distance. They are
    // sized for the Project Holds, where the camera is 60 units from a star.
    return starPointData([
      ...NEARBY_STARS.map((star) => {
        const project = projectNames.has(star.name);
        return {
          position: nearbyStarPosition(layout, star),
          color: scale(starColor(star.ci), project ? 2.4 : 0.9),
          size: project ? 4.5 : 2.4,
        };
      }),
      { position: [0, 0, 0], color: [2.4, 2, 1.2], size: 14 }, // The Sun.
    ]);
  }, [layout, projectStars]);

  return (
    <FadeGroup part="nearbyStars">
      <StarPoints points={points} worldSized />
      <RockyEridian layout={layout} />
    </FadeGroup>
  );
}

"use client";

import { useMemo } from "react";
import { LABEL_PRIORITY } from "@/lib/journey/label-overlap";
import { nearbyStarPosition, type SceneLayout } from "@/lib/sky/layout";
import { NEARBY_STARS, type NearbyStar } from "@/lib/sky/stars";
import { starColor } from "@/lib/sky/star-color";
import { scale } from "@/lib/sky/vector";
import { FadeGroup } from "./fade";
import type { SceneLabel } from "./labels";
import { StarPoints, starPointData } from "./star-points";

/** A Project and the nearby star where it sits. */
export interface ProjectStar {
  slug: string;
  title: string;
  star: NearbyStar;
}

/**
 * The names of the nearby stars and the Sun. The Project stars win over the
 * other stars when two labels overlap, and the star of the active or hovered
 * Project is drawn strong.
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
    </FadeGroup>
  );
}

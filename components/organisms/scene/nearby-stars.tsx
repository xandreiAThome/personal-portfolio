"use client";

import { useMemo } from "react";
import { nearbyStarDistance, type SceneLayout } from "@/lib/sky/layout";
import { NEARBY_STARS, type NearbyStar } from "@/lib/sky/stars";
import { starColor } from "@/lib/sky/star-color";
import { scale } from "@/lib/sky/vector";
import { FadeGroup } from "./fade";
import type { SceneLabel } from "./labels";
import { StarPoints, starPointData } from "./star-points";

/** A Project and the nearby star where it sits. */
export interface ProjectStar {
  slug: string;
  star: NearbyStar;
}

/** A nearby star in its true direction from Earth, at a compressed distance. */
function starPosition(layout: SceneLayout, star: NearbyStar) {
  return scale(layout.direction(star), nearbyStarDistance(star.distance));
}

/** The names of the Project stars, and the Sun. */
export function nearbyStarLabels(layout: SceneLayout, projectStars: readonly ProjectStar[]): SceneLabel[] {
  return [
    ...projectStars.map(({ slug, star }) => ({
      id: `project-${slug}`,
      position: starPosition(layout, star),
      text: star.name,
      offset: 18,
    })),
    { id: "nearby-Sun", position: [0, 0, 0], text: "Sun", offset: 16 },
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
    // Sizes are in scene units: the points shrink with distance.
    return starPointData([
      ...NEARBY_STARS.map((star) => {
        const project = projectNames.has(star.name);
        return {
          position: starPosition(layout, star),
          color: scale(starColor(star.ci), project ? 2.2 : 0.7),
          size: project ? 70 : 30,
        };
      }),
      { position: [0, 0, 0], color: [2.4, 2, 1.2], size: 40 }, // The Sun.
    ]);
  }, [layout, projectStars]);

  return (
    <FadeGroup part="nearbyStars">
      <StarPoints points={points} worldSized />
    </FadeGroup>
  );
}

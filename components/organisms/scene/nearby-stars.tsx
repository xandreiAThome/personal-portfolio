"use client";

import { useMemo } from "react";
import { nearbyStarDistance, type SceneLayout } from "@/lib/sky/layout";
import { NEARBY_STARS, type NearbyStar } from "@/lib/sky/stars";
import { starColor } from "@/lib/sky/star-color";
import { scale } from "@/lib/sky/vector";
import { FadeGroup, type Visibility } from "./fade";
import type { SceneLabel } from "./labels";
import { StarPoints } from "./star-points";

const VISIBILITY: Visibility = { projects: 1, about: 0.15, astrophotos: 0.4 };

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
    const stars = [
      ...NEARBY_STARS.map((star) => ({ star, project: projectNames.has(star.name) })),
      { star: null, project: false },
    ];
    return {
      positions: new Float32Array(
        stars.flatMap(({ star }) => (star ? starPosition(layout, star) : [0, 0, 0])),
      ),
      colors: new Float32Array(
        stars.flatMap(({ star, project }) => {
          // The Sun is the last point.
          if (!star) return [2.4, 2, 1.2];
          const glow = project ? 2.2 : 0.7;
          return starColor(star.ci).map((c) => c * glow);
        }),
      ),
      // Scene units: the points shrink with distance.
      sizes: new Float32Array(stars.map(({ star, project }) => (!star ? 40 : project ? 70 : 30))),
    };
  }, [layout, projectStars]);

  return (
    <FadeGroup visibility={VISIBILITY}>
      <StarPoints {...points} worldSized />
    </FadeGroup>
  );
}

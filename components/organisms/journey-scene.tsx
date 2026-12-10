"use client";

import { useMemo, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { cameraPose } from "@/lib/journey/progress";
import type { WaypointId } from "@/lib/journey/waypoints";
import { sceneLayout, type SceneLayout } from "@/lib/sky/layout";
import { useJourney } from "@/components/organisms/journey-provider";
import { useCurrentWaypointId } from "@/components/organisms/scene/fade";
import {
  LabelLayer,
  LabelProjector,
  useLabelElements,
  type SceneLabel,
} from "@/components/organisms/scene/labels";
import { HomeSky, homeSkyLabels } from "@/components/organisms/scene/home-sky";
import { SolarSystem, solarSystemLabels } from "@/components/organisms/scene/solar-system";
import {
  SkillConstellation,
  placeSkillConstellation,
  skillLabel,
  type PlacedSkillConstellation,
} from "@/components/organisms/scene/skill-constellation";
import {
  NearbyStars,
  nearbyStarLabels,
  type ProjectStar,
} from "@/components/organisms/scene/nearby-stars";
import { MILKY_WAY_LABELS, MilkyWay } from "@/components/organisms/scene/milky-way";

/** What the labels of a Waypoint are made from. */
interface LabelSources {
  layout: SceneLayout;
  constellation: PlacedSkillConstellation;
  hoveredSkill: number | null;
  projectStars: readonly ProjectStar[];
}

/**
 * The labels at each Waypoint. How visible each part of the scene is at each
 * Waypoint is in `components/organisms/scene/fade.tsx`.
 */
const LABELS: Record<WaypointId, (sources: LabelSources) => SceneLabel[]> = {
  home: ({ layout }) => homeSkyLabels(layout),
  about: ({ layout, constellation, hoveredSkill }) => [
    ...solarSystemLabels(layout),
    ...skillLabel(constellation, hoveredSkill),
  ],
  projects: ({ layout, projectStars }) => nearbyStarLabels(layout, projectStars),
  astrophotos: () => [],
  contact: () => MILKY_WAY_LABELS,
};

export interface JourneySceneProps {
  /** The star of each Project, for the Projects Waypoint. */
  projectStars: readonly ProjectStar[];
  /** The skills of the About Section, for the Skill Constellation. */
  skills: readonly string[];
}

/**
 * The 3D scene behind the page: the real sky for the moment of the visit. The
 * camera flies between the Waypoints as the visitor scrolls. This module
 * touches WebGL, so load it only in the browser.
 */
export default function JourneyScene({ projectStars, skills }: JourneySceneProps) {
  const { visitTime } = useJourney();
  const current = useCurrentWaypointId();
  const layout = useMemo(() => sceneLayout(visitTime), [visitTime]);
  const constellation = useMemo(() => placeSkillConstellation(layout, skills), [layout, skills]);
  const [hoveredSkill, setHoveredSkill] = useState<number | null>(null);

  // Only the labels of the Waypoint the visitor is at.
  const labels = useMemo(
    (): SceneLabel[] =>
      current ? LABELS[current]({ layout, constellation, hoveredSkill, projectStars }) : [],
    [current, layout, constellation, hoveredSkill, projectStars],
  );
  const labelElements = useLabelElements();

  return (
    <div className="absolute inset-0">
      <Canvas
        camera={{ fov: 60, near: 0.5, far: 60_000, position: [0, 0, 0] }}
        dpr={[1, 2]}
        gl={{ antialias: false, powerPreference: "high-performance" }}
      >
        <color attach="background" args={["#05060c"]} />
        <CameraRig layout={layout} />
        <HomeSky layout={layout} />
        <SolarSystem layout={layout} />
        <SkillConstellation
          constellation={constellation}
          hoverable={current === "about"}
          onHover={setHoveredSkill}
        />
        <NearbyStars layout={layout} projectStars={projectStars} />
        <MilkyWay layout={layout} />
        <LabelProjector labels={labels} elements={labelElements} />
        <EffectComposer>
          <Bloom mipmapBlur luminanceThreshold={1} intensity={1.2} />
        </EffectComposer>
      </Canvas>
      <LabelLayer labels={labels} elements={labelElements} />
    </div>
  );
}

/** Moves the camera to the pose for the current Journey progress, every frame. */
function CameraRig({ layout }: { layout: SceneLayout }) {
  const { waypoints, progress } = useJourney();
  const poses = useMemo(
    () => waypoints.map((waypoint) => layout.poses[waypoint.sectionId]),
    [waypoints, layout],
  );
  useFrame(({ camera }) => {
    if (poses.length === 0) return;
    const { position, target, up } = cameraPose(poses, progress.current);
    camera.position.set(...position);
    camera.up.set(...up);
    camera.lookAt(...target);
  });
  return null;
}

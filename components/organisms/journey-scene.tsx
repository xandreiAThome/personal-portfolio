"use client";

import { useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { nextQuality, qualitySettings, startingQuality, type Quality } from "@/lib/scene-quality";
import { blendByWaypoint, cameraPose } from "@/lib/journey/progress";
import type { WaypointId } from "@/lib/journey/waypoints";
import { lookFromEarth, sceneLayout, type SceneLayout } from "@/lib/sky/layout";
import { turnToward, type Vec3 } from "@/lib/sky/vector";
import { BACKGROUND_HEX } from "@/lib/theme";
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
import {
  DeepSky,
  deepSkyLabels,
  type DeepSkyTarget,
} from "@/components/organisms/scene/deep-sky";

/** What the labels of a Waypoint are made from. */
interface LabelSources {
  layout: SceneLayout;
  constellation: PlacedSkillConstellation;
  hoveredSkill: number | null;
  projectStars: readonly ProjectStar[];
  deepSkyTargets: readonly DeepSkyTarget[];
  activeAstrophoto: number;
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
  astrophotos: ({ layout, deepSkyTargets, activeAstrophoto }) =>
    deepSkyLabels(layout, deepSkyTargets, activeAstrophoto),
  contact: () => MILKY_WAY_LABELS,
};

export interface JourneySceneProps {
  /** The star of each Project, for the Projects Waypoint. */
  projectStars: readonly ProjectStar[];
  /** The skills of the About Section, for the Skill Constellation. */
  skills: readonly string[];
  /** The object of each Astrophoto, in `order`, for the Astrophotos Waypoint. */
  deepSkyTargets: readonly DeepSkyTarget[];
}

interface JourneySceneEvents {
  /** The scene has made its WebGL context and can draw. */
  onReady: () => void;
  /** The browser took the WebGL context away, so the scene can no longer draw. */
  onFail: () => void;
}

/**
 * The 3D scene behind the page: the real sky for the moment of the visit. The
 * camera flies between the Waypoints as the visitor scrolls. This module
 * touches WebGL, so load it only in the browser.
 */
export default function JourneyScene({
  projectStars,
  skills,
  deepSkyTargets,
  onReady,
  onFail,
}: JourneySceneProps & JourneySceneEvents) {
  const { skyTime, activeAstrophoto } = useJourney();
  const current = useCurrentWaypointId();
  const layout = useMemo(() => sceneLayout(skyTime), [skyTime]);
  const constellation = useMemo(() => placeSkillConstellation(layout, skills), [layout, skills]);
  const [hoveredSkill, setHoveredSkill] = useState<number | null>(null);

  // Only the labels of the Waypoint the visitor is at.
  const labels = useMemo(
    (): SceneLabel[] =>
      current
        ? LABELS[current]({
            layout,
            constellation,
            hoveredSkill,
            projectStars,
            deepSkyTargets,
            activeAstrophoto,
          })
        : [],
    [current, layout, constellation, hoveredSkill, projectStars, deepSkyTargets, activeAstrophoto],
  );
  const labelElements = useLabelElements();

  // The performance monitor lowers the quality on a low frame rate.
  const [quality, setQuality] = useState<Quality>(() =>
    startingQuality({
      cores: navigator.hardwareConcurrency ?? 4,
      touchScreen: window.matchMedia("(pointer: coarse)").matches,
    }),
  );
  const { particleShare, bloom, maxPixelRatio } = qualitySettings(quality);

  return (
    <div className="absolute inset-0">
      <Canvas
        camera={{ fov: 60, near: 0.5, far: 60_000, position: [0, 0, 0] }}
        dpr={[1, maxPixelRatio]}
        gl={{ antialias: false, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", onFail);
          onReady();
        }}
      >
        <PerformanceMonitor
          flipflops={3}
          onDecline={() => setQuality((q) => nextQuality(q, "decline"))}
          onIncline={() => setQuality((q) => nextQuality(q, "incline"))}
          onFallback={() => setQuality((q) => nextQuality(q, "settle"))}
        />
        <color attach="background" args={[BACKGROUND_HEX]} />
        <CameraRig layout={layout} deepSkyTargets={deepSkyTargets} />
        <HomeSky layout={layout} particleShare={particleShare} />
        <SolarSystem layout={layout} />
        <SkillConstellation
          constellation={constellation}
          hoverable={current === "about"}
          onHover={setHoveredSkill}
        />
        <NearbyStars layout={layout} projectStars={projectStars} />
        <DeepSky layout={layout} targets={deepSkyTargets} />
        <MilkyWay layout={layout} particleShare={particleShare} />
        <LabelProjector labels={labels} elements={labelElements} />
        {bloom && (
          <EffectComposer>
            <Bloom mipmapBlur luminanceThreshold={1} intensity={1.2} />
          </EffectComposer>
        )}
      </Canvas>
      <LabelLayer labels={labels} elements={labelElements} />
    </div>
  );
}

/** How fast the camera turns from one Astrophoto object to the next, per second. */
const TURN_RATE = 2.5;
/** How far the camera turns left at the Astrophotos on a wide screen, in radians (about 20°). */
const ASTROPHOTO_SIDE_TURN = 0.35;
/**
 * Tailwind's `lg` breakpoint, in CSS pixels. From this width the Astrophoto
 * cards are on the left (`lg:w-1/2` in astrophotos-section.tsx). Keep the two
 * the same.
 */
const TAILWIND_LG = 1024;

/**
 * Moves the camera to the pose for the current Journey progress, every
 * frame. At the Astrophotos Waypoint the camera is at Earth, and it turns
 * toward the object of the Astrophoto in the middle of the screen.
 */
function CameraRig({
  layout,
  deepSkyTargets,
}: {
  layout: SceneLayout;
  deepSkyTargets: readonly DeepSkyTarget[];
}) {
  const { waypoints, progress, activeAstrophoto } = useJourney();
  const lookDirection = useRef<Vec3 | null>(null);
  const wanted = useMemo(() => {
    const target = deepSkyTargets[activeAstrophoto] ?? deepSkyTargets[0];
    return target ? layout.direction(target) : null;
  }, [layout, deepSkyTargets, activeAstrophoto]);

  useFrame(({ camera, size }, delta) => {
    if (waypoints.length === 0) return;
    if (wanted) {
      // Ease toward the object, so the camera turns instead of jumping.
      lookDirection.current = lookDirection.current
        ? turnToward(lookDirection.current, wanted, 1 - Math.exp(-TURN_RATE * delta))
        : wanted;
    }
    const poses = waypoints.map(({ sectionId }) =>
      sectionId === "astrophotos" && lookDirection.current
        ? lookFromEarth(lookDirection.current, layout.celestialNorth)
        : layout.poses[sectionId],
    );
    const { position, target, up } = cameraPose(poses, progress.current);
    camera.position.set(...position);
    camera.up.set(...up);
    camera.lookAt(...target);
    // On a wide screen (Tailwind `lg`) the Astrophoto cards are on the left.
    // Turn the camera left, so the object shows on the right, next to its card.
    if (size.width >= TAILWIND_LG) {
      const atAstrophotos = waypoints.map(({ sectionId }) => (sectionId === "astrophotos" ? 1 : 0));
      camera.rotateY(ASTROPHOTO_SIDE_TURN * blendByWaypoint(atAstrophotos, progress.current));
    }
  });
  return null;
}

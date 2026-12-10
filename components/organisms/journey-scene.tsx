"use client";

import { useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { PerspectiveCamera } from "three";
import { nextQuality, qualitySettings, startingQuality, type Quality } from "@/lib/scene-quality";
import { anchoredContentLayout } from "@/lib/journey/anchors";
import {
  aboutFramingWeight,
  applyAboutViewportFraming,
  EARTH_RADIUS,
  earthToSunPath,
} from "@/lib/journey/earth-to-sun";
import { blendByWaypoint, cameraPose } from "@/lib/journey/progress";
import {
  isAboutHold,
  isAboutToSkillsFlight,
  isHoldAt,
  isHomeToAboutFlight,
  isSkillsHold,
  ramp,
  sampleTimeline,
} from "@/lib/journey/timeline";
import type { WaypointId } from "@/lib/journey/waypoints";
import { lookFromEarth, sceneLayout, type SceneLayout } from "@/lib/sky/layout";
import { turnToward, type Vec3 } from "@/lib/sky/vector";
import { BACKGROUND_HEX } from "@/lib/theme";
import type { HeadingPart } from "@/lib/content";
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
  skillLabels,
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
import { EarthFlightObjects } from "@/components/organisms/scene/earth-flight";
import { Heading3D, type HeadingLine } from "@/components/organisms/scene/heading-3d";
import { PlateProjector } from "@/components/organisms/scene/plate-stage";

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
    ...skillLabels(constellation, hoveredSkill),
  ],
  projects: ({ layout, projectStars }) => nearbyStarLabels(layout, projectStars),
  astrophotos: ({ layout, deepSkyTargets, activeAstrophoto }) =>
    deepSkyLabels(layout, deepSkyTargets, activeAstrophoto),
  contact: () => MILKY_WAY_LABELS,
};

export interface JourneySceneProps {
  /** Hero heading parts (for the 3D Hero title, with regular and italic runs). */
  heroHeadingParts: readonly HeadingPart[];
  /** About Section heading (for the 3D About title beside the Sun). */
  aboutHeading: string;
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

/** Splits the Hero heading into two balanced lines so it reads like a star-chart title plate. */
function buildHeroLines(parts: readonly HeadingPart[]): HeadingLine[] {
  const regular = parts.filter((p) => !p.highlight);
  const italic = parts.filter((p) => p.highlight);
  if (regular.length > 0 && italic.length > 0) {
    return [
      { runs: regular.map((p) => ({ text: p.text, italic: false })) },
      { runs: italic.map((p) => ({ text: p.text, italic: true })) },
    ];
  }
  return [{ runs: parts.map((p) => ({ text: p.text, italic: p.highlight })) }];
}

/**
 * The 3D scene behind the page: the real sky for the moment of the visit. The
 * camera flies between the Waypoints as the visitor scrolls. This module
 * touches WebGL, so load it only in the browser.
 */
export default function JourneyScene({
  heroHeadingParts,
  aboutHeading,
  projectStars,
  skills,
  deepSkyTargets,
  onReady,
  onFail,
}: JourneySceneProps & JourneySceneEvents) {
  const { skyTime, layout: sharedLayout, activeAstrophoto, activeStop, timeline, frame } = useJourney();
  const current = useCurrentWaypointId();
  const layout = useMemo(() => sharedLayout ?? sceneLayout(skyTime), [sharedLayout, skyTime]);
  const anchors = useMemo(() => anchoredContentLayout(layout), [layout]);
  const constellation = useMemo(() => placeSkillConstellation(layout, skills), [layout, skills]);
  const heroLines = useMemo(() => buildHeroLines(heroHeadingParts), [heroHeadingParts]);
  const aboutLines = useMemo<HeadingLine[]>(
    () => [{ runs: [{ text: aboutHeading, italic: false }] }],
    [aboutHeading],
  );
  const skillsLines = useMemo<HeadingLine[]>(
    () => [{ runs: [{ text: "Skill Constellation", italic: false }] }],
    [],
  );
  const [hoveredSkill, setHoveredSkill] = useState<number | null>(null);
  const labelLayerRef = useRef<HTMLDivElement>(null);

  const labels = useMemo((): SceneLabel[] => {
    if (!current) return [];
    // Keep Earth orbit (`hold-about`) uncluttered; show Solar System + Skill labels at `hold-skills`.
    if (current === "about" && activeStop !== "skills") return [];
    return LABELS[current]({
      layout,
      constellation,
      hoveredSkill,
      projectStars,
      deepSkyTargets,
      activeAstrophoto,
    });
  }, [
    current,
    activeStop,
    layout,
    constellation,
    hoveredSkill,
    projectStars,
    deepSkyTargets,
    activeAstrophoto,
  ]);
  const labelElements = useLabelElements();

  const [quality, setQuality] = useState<Quality>(() =>
    startingQuality({
      cores: navigator.hardwareConcurrency ?? 4,
      touchScreen: window.matchMedia("(pointer: coarse)").matches,
    }),
  );
  const { particleShare, bloom, maxPixelRatio } = qualitySettings(quality);

  const getLabelLayerOpacity = () => {
    const { inAnchoredStretch, scrollScreens } = frame.current;
    if (!inAnchoredStretch) return 1;
    const sample = sampleTimeline(timeline, scrollScreens);
    if (isHoldAt(sample, "home")) return 1;
    if (isHomeToAboutFlight(sample)) return 1 - ramp(sample.t, 0.02, 0.16);
    if (isAboutHold(sample)) return 0;
    if (isAboutToSkillsFlight(sample)) return ramp(sample.t, 0.88, 0.99);
    if (isSkillsHold(sample)) return 1;
    return 1;
  };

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
        <PlateProjector />
        <HomeSky layout={layout} particleShare={particleShare} />
        <EarthFlightObjects layout={layout} particleShare={particleShare} />
        <AnchoredHeadings
          anchors={anchors}
          heroLines={heroLines}
          aboutLines={aboutLines}
          skillsLines={skillsLines}
        />
        <SolarSystem layout={layout} />
        <SkillConstellation
          constellation={constellation}
          hoverable={activeStop === "skills"}
          onHover={setHoveredSkill}
        />
        <NearbyStars layout={layout} projectStars={projectStars} />
        <DeepSky layout={layout} targets={deepSkyTargets} />
        <MilkyWay layout={layout} particleShare={particleShare} />
        <LabelProjector
          labels={labels}
          elements={labelElements}
          layerRef={labelLayerRef}
          getLayerOpacity={getLabelLayerOpacity}
        />
        {bloom && (
          <EffectComposer>
            <Bloom mipmapBlur luminanceThreshold={1} intensity={1.15} />
          </EffectComposer>
        )}
      </Canvas>
      <LabelLayer labels={labels} elements={labelElements} layerRef={labelLayerRef} />
    </div>
  );
}

/** 3D extruded headings anchored in the Home Sky (Hero), Earth orbit (About), and Solar System (Skill Constellation). */
function AnchoredHeadings({
  anchors,
  heroLines,
  aboutLines,
  skillsLines,
}: {
  anchors: ReturnType<typeof anchoredContentLayout>;
  heroLines: readonly HeadingLine[];
  aboutLines: readonly HeadingLine[];
  skillsLines: readonly HeadingLine[];
}) {
  const { timeline, frame } = useJourney();
  const { size } = useThree();
  const isNarrow = size.width < 768;
  const skillsHoldEnd = timeline.holdById("hold-skills")?.end ?? 7.0;

  const getHeroOpacity = () => {
    const { inAnchoredStretch, scrollScreens } = frame.current;
    if (!inAnchoredStretch) return 0;
    const sample = sampleTimeline(timeline, scrollScreens);
    if (isHoldAt(sample, "home")) return 1;
    if (isHomeToAboutFlight(sample)) {
      return 1 - ramp(sample.t, 0.02, 0.18);
    }
    return 0;
  };

  const getAboutOpacity = () => {
    const { scrollScreens, inAnchoredStretch } = frame.current;
    if (!inAnchoredStretch) return 0;
    const sample = sampleTimeline(timeline, scrollScreens);
    if (isHomeToAboutFlight(sample)) {
      return ramp(sample.t, 0.78, 0.96);
    }
    if (isAboutHold(sample)) {
      return 1;
    }
    if (isAboutToSkillsFlight(sample)) {
      return 1 - ramp(sample.t, 0.02, 0.14);
    }
    return 0;
  };

  const getSkillsOpacity = () => {
    const { scrollScreens, inAnchoredStretch } = frame.current;
    if (!inAnchoredStretch) {
      return 1 - ramp(scrollScreens, skillsHoldEnd, skillsHoldEnd + 0.35);
    }
    const sample = sampleTimeline(timeline, scrollScreens);
    if (isAboutToSkillsFlight(sample)) {
      return ramp(sample.t, 0.84, 0.98);
    }
    if (isSkillsHold(sample)) {
      return 1;
    }
    return 0;
  };

  return (
    <>
      <Heading3D
        lines={heroLines}
        position={anchors.hero.headingPosition}
        quaternion={anchors.hero.headingQuaternion}
        size={0.72}
        maxViewportWidthFraction={isNarrow ? 0.78 : 0.76}
        getOpacity={getHeroOpacity}
      />
      <Heading3D
        lines={aboutLines}
        position={
          isNarrow
            ? anchors.about.headingMobilePosition
            : anchors.about.headingDesktopPosition
        }
        faceCamera
        size={isNarrow ? 0.18 : 0.26}
        maxViewportWidthFraction={isNarrow ? 0.62 : 0.38}
        getOpacity={getAboutOpacity}
      />
      <Heading3D
        lines={skillsLines}
        position={anchors.skills.headingPosition}
        faceCamera
        size={isNarrow ? 11.5 : 13.5}
        maxViewportWidthFraction={isNarrow ? 0.84 : 0.44}
        getOpacity={getSkillsOpacity}
      />
    </>
  );
}

/** How fast the camera turns from one Astrophoto object to the next, per second. */
const TURN_RATE = 2.5;
/** How far the camera turns left at the Astrophotos on a wide screen, in radians (about 20°). */
const ASTROPHOTO_SIDE_TURN = 0.35;
/** Tailwind's `lg` breakpoint, in CSS pixels. */
const TAILWIND_LG = 1024;

/**
 * Moves the camera every frame. Inside the Hero -> About stretch it follows
 * the pure Journey timeline (`earthToSunPath`), adjusting the near plane near
 * Earth's surface. Past the About Hold it hands off seamlessly to the Waypoint
 * camera path for Projects, Astrophotos, and Contact. While parked on a Hold
 * (Hero, About, or Skill Constellation), applies a subtle ambient breathing
 * drift that fades cleanly to 0 during Flights or scroll motion.
 */
function CameraRig({
  layout,
  deepSkyTargets,
}: {
  layout: SceneLayout;
  deepSkyTargets: readonly DeepSkyTarget[];
}) {
  const { waypoints, progress, timeline, frame, activeAstrophoto } = useJourney();
  const path = useMemo(() => earthToSunPath(layout), [layout]);
  const lookDirection = useRef<Vec3 | null>(null);
  const driftWeight = useRef(0);
  const aboutHold = timeline.holdOf("about");
  const skillsHold = timeline.holdById("hold-skills");
  const aboutHoldStart = aboutHold?.start ?? 2.5;
  const skillsHoldStart = skillsHold?.start ?? 6.0;
  const skillsHoldEnd = skillsHold?.end ?? 7.0;
  const wanted = useMemo(() => {
    const target = deepSkyTargets[activeAstrophoto] ?? deepSkyTargets[0];
    return target ? layout.direction(target) : null;
  }, [layout, deepSkyTargets, activeAstrophoto]);

  useFrame(({ camera, size, clock }, delta) => {
    const cam = camera as PerspectiveCamera;
    const { inAnchoredStretch, scrollScreens, speedScreensPerSec, isFlightActive } = frame.current;
    const dt = Math.min(delta, 0.05);

    const onAnchoredHold = inAnchoredStretch
      ? sampleTimeline(timeline, scrollScreens).span.kind === "hold"
      : scrollScreens <= skillsHoldEnd + 0.02;
    const isMoving = isFlightActive || Math.abs(speedScreensPerSec) > 0.015;
    const targetDrift = onAnchoredHold && !isMoving ? 1 : 0;
    const driftRate = targetDrift > driftWeight.current ? 1.5 : 8;
    driftWeight.current += (targetDrift - driftWeight.current) * Math.min(dt * driftRate, 1);
    if (driftWeight.current < 1e-4 && targetDrift === 0) driftWeight.current = 0;

    const applyAmbientDrift = () => {
      const w = driftWeight.current;
      if (w <= 0) return;
      const t = clock.getElapsedTime();
      camera.rotateY(Math.sin(t * 0.41) * 0.0042 * w);
      camera.rotateX(Math.sin(t * 0.31 + 1.2) * 0.0026 * w);
      if (scrollScreens >= skillsHoldStart - 0.05) {
        // Solar System / Skill Constellation scale (~115 units)
        camera.translateX(Math.sin(t * 0.27 + 0.5) * 0.45 * w);
        camera.translateY(Math.cos(t * 0.23) * 0.3 * w);
      } else if (scrollScreens >= aboutHoldStart - 0.05) {
        // Earth orbit scale (~3.6 units)
        camera.translateX(Math.sin(t * 0.27 + 0.5) * 0.012 * w);
        camera.translateY(Math.cos(t * 0.23) * 0.008 * w);
      }
    };

    if (inAnchoredStretch) {
      const sample = sampleTimeline(timeline, scrollScreens);
      const rawPose = path.poseAt(timeline, scrollScreens);
      const { position, target, up } = applyAboutViewportFraming(
        rawPose,
        aboutFramingWeight(sample),
        size.width < 768,
      );
      camera.position.set(...position);
      camera.up.set(...up);
      camera.lookAt(...target);
      applyAmbientDrift();
      // Near the Earth surface the camera sits ~0.009 units above the globe: pull near plane in.
      const altitude = Math.hypot(...position) - EARTH_RADIUS;
      const near = Math.min(Math.max(altitude * 0.4, 0.001), 0.5);
      if (Math.abs(cam.near - near) > 1e-5) {
        cam.near = near;
        cam.updateProjectionMatrix();
      }
      return;
    }

    if (cam.near !== 0.5) {
      cam.near = 0.5;
      cam.updateProjectionMatrix();
    }
    if (waypoints.length === 0) return;

    if (wanted) {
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
    applyAmbientDrift();
    if (size.width >= TAILWIND_LG) {
      const atAstrophotos = waypoints.map(({ sectionId }) => (sectionId === "astrophotos" ? 1 : 0));
      camera.rotateY(ASTROPHOTO_SIDE_TURN * blendByWaypoint(atAstrophotos, progress.current));
    }
  });
  return null;
}

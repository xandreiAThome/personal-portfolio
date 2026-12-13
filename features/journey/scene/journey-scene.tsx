"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { PerspectiveCamera } from "three";
import {
  nextQuality,
  pinnedQuality,
  qualitySettings,
  startingQuality,
  trustsFrameRateVerdict,
  type FrameRateEvent,
  type Quality,
} from "@/features/journey/lib/scene-quality";
import {
  anchoredContentLayout,
  astrophotoContentLayout,
  astrophotosIntroAnchors,
  contactAnchors,
  projectContentLayout,
  projectsIntroAnchors,
  type ContactAnchors,
  type ItemAnchors,
} from "@/features/journey/lib/anchors";
import {
  aboutFramingWeight,
  applyAboutViewportFraming,
  EARTH_RADIUS,
  earthToSunPath,
} from "@/features/journey/lib/earth-to-sun";
import {
  blendCameraPoses,
  entryPlateState,
  introPlateState,
  sampleEntryView,
  type EntryViewSample,
} from "@/features/journey/lib/entry-view";
import { activeArrival, arrivalPose, arrivalVisibility } from "@/features/journey/lib/arrival";
import { CAMERA_FOV_DEG } from "@/features/journey/lib/hold-frame";
import { contactPlateState } from "@/features/journey/lib/plate";
import { cameraPose, type CameraPose } from "@/features/journey/lib/progress";
import { ASTROPHOTOS_INTRO_DEPTH, DEEP_SKY_HOLD_DEPTH, deepSkyFlightPath } from "@/features/journey/lib/deep-sky-flight";
import { itemIndexIn } from "@/features/journey/lib/step-scroll";
import { PROJECTS_INTRO_DEPTH, STAR_HOLD_DEPTH, starFlightPath } from "@/features/journey/lib/star-flight";
import {
  flightAt,
  isAboutHold,
  isAboutToSkillsFlight,
  isHoldAt,
  isHomeToAboutFlight,
  isSkillsHold,
  ramp,
  sampleTimeline,
  type ItemWaypointId,
} from "@/features/journey/lib/timeline";
import { NARROW_SCREEN, useIsMobile } from "@/shared/lib/browser-support";
import type { WaypointId } from "@/features/journey/lib/waypoints";
import { deepSkyPosition, nearbyStarPosition, sceneLayout, type SceneLayout } from "@/features/sky/lib/layout";
import { BACKGROUND_HEX } from "@/lib/theme";
import type { HeadingPart } from "@/lib/content";
import { useJourney, type JourneyFrameState } from "@/features/journey/organisms/journey-provider";
import { useCurrentWaypointId } from "./fade";
import {
  LabelLayer,
  LabelProjector,
  useLabelElements,
  type SceneLabel,
} from "./labels";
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
import { loadEarthTextures } from "@/components/organisms/scene/earth-surface";
import { Heading3D, type HeadingLine } from "@/features/sky/scene/heading-3d";
import { createSkyTextMask, StarHeading, type SkyTextMask } from "@/features/sky/scene/star-heading";
import { PlateProjector } from "./plate-projector";
import { SkyTargetPicker } from "./sky-picker";

/** What the labels of a Waypoint are made from. */
interface LabelSources {
  layout: SceneLayout;
  constellation: PlacedSkillConstellation;
  hoveredSkill: number | null;
  projectStars: readonly ProjectStar[];
  /** The index of the Project open in its Entry, or `null`. */
  activeProject: number | null;
  /** The index of the Project hovered on the Intro Plate or 3D sky, or `null`. */
  hoveredProject: number | null;
  deepSkyTargets: readonly DeepSkyTarget[];
  /** The index of the Astrophoto open in its Entry, or `null`. */
  activeAstrophoto: number | null;
  /** The index of the Astrophoto hovered on the Intro Plate or 3D sky, or `null`. */
  hoveredAstrophoto: number | null;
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
  projects: ({ layout, projectStars, activeProject, hoveredProject }) =>
    nearbyStarLabels(layout, projectStars, activeProject, hoveredProject),
  astrophotos: ({ layout, deepSkyTargets, activeAstrophoto, hoveredAstrophoto }) =>
    deepSkyLabels(layout, deepSkyTargets, activeAstrophoto, hoveredAstrophoto),
  contact: () => MILKY_WAY_LABELS,
};

export interface JourneySceneProps {
  /** Hero heading parts (for the 3D Hero title, with regular and italic runs). */
  heroHeadingParts: readonly HeadingPart[];
  /** About Section heading (for the 3D About title beside the Sun). */
  aboutHeading: string;
  /** Projects Section heading (for the 3D Projects Intro title). */
  projectsHeading: string;
  /** Astrophotos Section heading (for the 3D Astrophotos Intro title). */
  astrophotosHeading: string;
  /** Contact Section heading (for the 3D Contact title at the Milky Way). */
  contactHeading: string;
  /** Each Project, its title and its star, in `order`, for the Projects Waypoint. */
  projectStars: readonly ProjectStar[];
  /** The skills of the About Section, for the Skill Constellation. */
  skills: readonly string[];
  /** The object of each Astrophoto, in `order`, for the Astrophotos Waypoint. */
  deepSkyTargets: readonly DeepSkyTarget[];
}

interface JourneySceneEvents {
  /** The code of the scene downloaded and the scene rendered for the first time. */
  onLoad: () => void;
  /** The Earth maps are on the GPU, or failed to load. */
  onMapsLoaded: () => void;
  /**
   * The scene drew its first frame, so it shows on the screen. If the Arrival
   * is armed, this waits for the Earth maps, because the descent shows them at once.
   */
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
 * camera flies between the Waypoints as the visitor scrolls, and flies into
 * individual Project stars and deep-sky objects on demand. This module touches
 * WebGL, so load it only in the browser.
 */
export default function JourneyScene({
  heroHeadingParts,
  aboutHeading,
  projectsHeading,
  astrophotosHeading,
  contactHeading,
  projectStars,
  skills,
  deepSkyTargets,
  onLoad,
  onMapsLoaded,
  onReady,
  onFail,
}: JourneySceneProps & JourneySceneEvents) {
  useEffect(() => onLoad(), [onLoad]);
  const {
    skyTime,
    layout: sharedLayout,
    activeAstrophoto,
    activeStop,
    shownEntry,
    hoveredEntry,
    setHoveredEntry,
    enterEntry,
    timeline,
    frame,
    entryViewRef,
    arrivalRef,
  } = useJourney();
  const mapsLoadedRef = useRef(false);
  const handleMapsLoaded = useCallback(() => {
    mapsLoadedRef.current = true;
    onMapsLoaded();
  }, [onMapsLoaded]);
  const current = useCurrentWaypointId();
  const isNarrow = useIsMobile();
  const layout = useMemo(() => sharedLayout ?? sceneLayout(skyTime), [sharedLayout, skyTime]);
  const anchors = useMemo(() => anchoredContentLayout(layout), [layout]);
  const constellation = useMemo(
    () => placeSkillConstellation(layout, skills, isNarrow),
    [layout, skills, isNarrow],
  );
  const heroLines = useMemo(() => buildHeroLines(heroHeadingParts), [heroHeadingParts]);
  // Where the Hero title is on the sky, shared by the title and the constellation lines behind it.
  const skyTextMaskRef = useRef<SkyTextMask>(createSkyTextMask());
  const aboutLines = useMemo<HeadingLine[]>(
    () => [{ runs: [{ text: aboutHeading, italic: false }] }],
    [aboutHeading],
  );
  const skillsLines = useMemo<HeadingLine[]>(
    () => [{ runs: [{ text: "Skill Constellation", italic: false }] }],
    [],
  );
  const projectsIntroAnchor = useMemo(() => projectsIntroAnchors(layout), [layout]);
  const projectsIntroLines = useMemo<HeadingLine[]>(
    () => [{ runs: [{ text: projectsHeading, italic: false }] }],
    [projectsHeading],
  );
  const astrophotosIntroAnchor = useMemo(
    () => (deepSkyTargets.length > 0 ? astrophotosIntroAnchors(layout) : null),
    [layout, deepSkyTargets.length],
  );
  const astrophotosIntroLines = useMemo<HeadingLine[]>(
    () => [{ runs: [{ text: astrophotosHeading, italic: false }] }],
    [astrophotosHeading],
  );
  const contactAnchor = useMemo(() => contactAnchors(layout), [layout]);
  const contactLines = useMemo<HeadingLine[]>(
    () => [{ runs: [{ text: contactHeading, italic: false }] }],
    [contactHeading],
  );
  const projectAnchors = useMemo(
    () => projectContentLayout(layout, projectStars.map(({ star }) => star)),
    [layout, projectStars],
  );
  const projectLines = useMemo(
    () => projectStars.map(({ title }): HeadingLine[] => [{ runs: [{ text: title, italic: false }] }]),
    [projectStars],
  );
  const projectStarPositions = useMemo(
    () => projectStars.map(({ star }) => nearbyStarPosition(layout, star)),
    [layout, projectStars],
  );
  const astrophotoAnchors = useMemo(
    () => astrophotoContentLayout(layout, deepSkyTargets),
    [layout, deepSkyTargets],
  );
  const astrophotoLines = useMemo(
    () => deepSkyTargets.map(({ name }): HeadingLine[] => [{ runs: [{ text: name, italic: false }] }]),
    [deepSkyTargets],
  );
  const deepSkyTargetPositions = useMemo(
    () => deepSkyTargets.map((target) => deepSkyPosition(layout, target)),
    [layout, deepSkyTargets],
  );
  const activeProject = itemIndexIn(activeStop, "projects");
  const hoveredProject = hoveredEntry?.section === "projects" ? hoveredEntry.index : null;
  const hoveredAstrophoto = hoveredEntry?.section === "astrophotos" ? hoveredEntry.index : null;
  const [hoveredSkill, setHoveredSkill] = useState<number | null>(null);
  const labelLayerRef = useRef<HTMLDivElement>(null);

  const canPickSection = (section: ItemWaypointId) => {
    if (frame.current.isFlightActive || !frame.current.inAnchoredStretch) return false;
    const sample = sampleTimeline(timeline, frame.current.scrollScreens);
    if (!isHoldAt(sample, section)) return false;
    const entryView = sampleEntryView(entryViewRef.current, performance.now());
    return entryView.section === null && entryView.flight === null;
  };
  const handleProjectSkyHover = useCallback(
    (index: number | null) => {
      setHoveredEntry(index === null ? null : { section: "projects", index });
    },
    [setHoveredEntry],
  );

  const handleProjectSkySelect = useCallback(
    (index: number) => {
      enterEntry({ section: "projects", index });
    },
    [enterEntry],
  );

  const handleAstrophotoSkyHover = useCallback(
    (index: number | null) => {
      setHoveredEntry(index === null ? null : { section: "astrophotos", index });
    },
    [setHoveredEntry],
  );

  const handleAstrophotoSkySelect = useCallback(
    (index: number) => {
      enterEntry({ section: "astrophotos", index });
    },
    [enterEntry],
  );

  const labels = useMemo((): SceneLabel[] => {
    if (!current) return [];
    // Keep Earth orbit (`hold-about`) uncluttered; show Solar System + Skill labels at `hold-skills`.
    if (current === "about" && activeStop !== "skills") return [];
    return LABELS[current]({
      layout,
      constellation,
      hoveredSkill,
      projectStars,
      activeProject,
      hoveredProject,
      deepSkyTargets,
      activeAstrophoto,
      hoveredAstrophoto,
    });
  }, [
    current,
    activeStop,
    activeProject,
    hoveredProject,
    layout,
    constellation,
    hoveredSkill,
    projectStars,
    deepSkyTargets,
    activeAstrophoto,
    hoveredAstrophoto,
  ]);
  const labelElements = useLabelElements();

  const [startQuality] = useState<Quality>(
    () =>
      pinnedQuality(new URLSearchParams(window.location.search).get("quality")) ??
      startingQuality({
        cores: navigator.hardwareConcurrency ?? 4,
        touchScreen: window.matchMedia("(pointer: coarse)").matches,
      }),
  );
  // The full quality state changes with every verdict (its run of good verdicts),
  // so it lives in a ref. Only a new level re-renders the scene.
  const qualityRef = useRef(startQuality);
  const [qualityLevel, setQualityLevel] = useState(startQuality.level);
  const { particleShare, bloom, maxPixelRatio, flatPlates } = qualitySettings({ level: qualityLevel });
  // The last time a Flight moved the camera. A frame rate verdict that measured a Flight does not count.
  const lastFlightMsRef = useRef<number | null>(null);
  const onFrameRate = useCallback((event: FrameRateEvent) => {
    if (!trustsFrameRateVerdict(lastFlightMsRef.current, performance.now())) return;
    qualityRef.current = nextQuality(qualityRef.current, event);
    setQualityLevel(qualityRef.current.level);
  }, []);

  const getLabelLayerOpacity = () => {
    const { inAnchoredStretch, scrollScreens } = frame.current;
    if (!inAnchoredStretch) return 1;
    // The Home Sky labels come in with the Home Sky at the end of the Arrival.
    const arrival = activeArrival(arrivalRef.current, timeline, frame.current);
    if (arrival) return arrivalVisibility("homeSky", arrival.s);
    const entryView = sampleEntryView(entryViewRef.current, performance.now());
    if (entryView.flight && entryView.flight.kind !== "depart") {
      return 1 - 0.55 * Math.sin(Math.PI * entryView.flight.rawT);
    }
    const sample = sampleTimeline(timeline, scrollScreens);
    if (isHoldAt(sample, "home") || isHoldAt(sample, "contact")) return 1;
    if (isHomeToAboutFlight(sample)) return 1 - ramp(sample.t, 0.02, 0.16);
    if (isAboutHold(sample)) return 0;
    if (isAboutToSkillsFlight(sample)) return ramp(sample.t, 0.88, 0.99);
    if (isSkillsHold(sample)) return 1;
    const flight = flightAt(sample);
    const t = flight?.t ?? 0;
    switch (flight?.kind) {
      case "about-to-projects":
      case "projects-to-astrophotos":
        return t < 0.5 ? 1 - ramp(t, 0.02, 0.2) : ramp(t, 0.72, 0.92);
      case "projects-to-contact":
      case "astrophotos-to-contact":
        return t < 0.5 ? 1 - ramp(t, 0.02, 0.2) : ramp(t, 0.82, 0.98);
      default:
        return 1;
    }
  };

  return (
    // `data-quality`: the quality step the scene draws at, for testing.
    <div className="absolute inset-0" data-quality={qualityLevel}>
      <Canvas
        camera={{ fov: CAMERA_FOV_DEG, near: 0.5, far: 60_000, position: [0, 0, 0] }}
        dpr={[1, maxPixelRatio]}
        gl={{ antialias: false, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", onFail);
          // Without the maps, the placeholder globe stays.
          loadEarthTextures(gl).then(handleMapsLoaded, handleMapsLoaded);
        }}
      >
        <FirstFrameSignal onDrawn={onReady} mapsLoadedRef={mapsLoadedRef} />
        <FlightClock lastFlightMsRef={lastFlightMsRef} />
        <PerformanceMonitor
          onDecline={() => onFrameRate("decline")}
          onIncline={() => onFrameRate("incline")}
        />
        <color attach="background" args={[BACKGROUND_HEX]} />
        <CameraRig layout={layout} deepSkyTargets={deepSkyTargets} projectStars={projectStars} />
        <PlateProjector flat={flatPlates} />
        <HomeSky layout={layout} particleShare={particleShare} textMaskRef={skyTextMaskRef} />
        <EarthFlightObjects layout={layout} particleShare={particleShare} />
        <AnchoredHeadings
          anchors={anchors}
          heroLines={heroLines}
          skyTextMaskRef={skyTextMaskRef}
          aboutLines={aboutLines}
          skillsLines={skillsLines}
        />
        <SectionIntroHeading
          waypoint="projects"
          anchor={projectsIntroAnchor}
          lines={projectsIntroLines}
        />
        {astrophotosIntroAnchor && (
          <SectionIntroHeading
            waypoint="astrophotos"
            anchor={astrophotosIntroAnchor}
            lines={astrophotosIntroLines}
          />
        )}
        <ContactHeading anchor={contactAnchor} lines={contactLines} />
        <ItemHeadings waypoint="projects" anchors={projectAnchors} lines={projectLines} maxWideFraction={0.34} />
        <ItemHeadings waypoint="astrophotos" anchors={astrophotoAnchors} lines={astrophotoLines} maxWideFraction={0.5} />
        <SolarSystem layout={layout} />
        <SkillConstellation
          constellation={constellation}
          hovered={hoveredSkill}
          hoverable={activeStop === "skills"}
          onHover={setHoveredSkill}
        />
        <NearbyStars layout={layout} projectStars={projectStars} />
        <SkyTargetPicker
          positions={projectStarPositions}
          enabled={activeStop === "projects" && shownEntry === null}
          canPick={() => canPickSection("projects")}
          onHover={handleProjectSkyHover}
          onSelect={handleProjectSkySelect}
        />
        <DeepSky layout={layout} targets={deepSkyTargets} particleShare={particleShare} />
        <SkyTargetPicker
          positions={deepSkyTargetPositions}
          enabled={activeStop === "astrophotos" && shownEntry === null}
          canPick={() => canPickSection("astrophotos")}
          onHover={handleAstrophotoSkyHover}
          onSelect={handleAstrophotoSkySelect}
        />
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

/**
 * True while the camera travels: in a Flight, in a Flight to or from an Entry,
 * or while the visitor scrolls.
 */
function isCameraTravelling(frame: JourneyFrameState, entryView: EntryViewSample): boolean {
  return frame.isFlightActive || entryView.flight !== null || Math.abs(frame.speedScreensPerSec) > 0.015;
}

/** Sets `lastFlightMsRef` to the time of each frame in which the camera travels, the Arrival included. */
function FlightClock({ lastFlightMsRef }: { lastFlightMsRef: RefObject<number | null> }) {
  const { frame, entryViewRef, timeline, arrivalRef } = useJourney();
  useFrame(() => {
    const nowMs = performance.now();
    const arriving = activeArrival(arrivalRef.current, timeline, frame.current) !== null;
    if (arriving || isCameraTravelling(frame.current, sampleEntryView(entryViewRef.current, nowMs))) {
      lastFlightMsRef.current = nowMs;
    }
  });
  return null;
}

/**
 * Calls `onDrawn` once, at the start of the second frame. Then the first
 * frame, which also compiles the shaders, is on the screen. While the Arrival
 * is armed, it first waits for the Earth maps, because the descent shows them at once.
 */
function FirstFrameSignal({
  onDrawn,
  mapsLoadedRef,
}: {
  onDrawn: () => void;
  mapsLoadedRef: RefObject<boolean>;
}) {
  const { arrivalRef } = useJourney();
  const frames = useRef(0);
  useFrame(() => {
    if (arrivalRef.current.status === "armed" && !mapsLoadedRef.current) return;
    frames.current += 1;
    if (frames.current === 2) onDrawn();
  });
  return null;
}

/**
 * The anchored headings: the Hero title written in stars on the Home Sky, and
 * the 3D extruded headings in Earth orbit (About) and in the Solar System
 * (Skill Constellation).
 */
function AnchoredHeadings({
  anchors,
  heroLines,
  skyTextMaskRef,
  aboutLines,
  skillsLines,
}: {
  anchors: ReturnType<typeof anchoredContentLayout>;
  heroLines: readonly HeadingLine[];
  skyTextMaskRef: RefObject<SkyTextMask>;
  aboutLines: readonly HeadingLine[];
  skillsLines: readonly HeadingLine[];
}) {
  const { timeline, frame } = useJourney();
  const { size } = useThree();
  const isNarrow = size.width < NARROW_SCREEN;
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
    if (flightAt(sample)?.kind === "about-to-projects") {
      return 1 - ramp(sample.t, 0.02, 0.14);
    }
    return 0;
  };

  return (
    <>
      <StarHeading
        lines={heroLines}
        direction={isNarrow ? anchors.hero.headingMobileDirection : anchors.hero.headingDesktopDirection}
        quaternion={isNarrow ? anchors.hero.headingMobileQuaternion : anchors.hero.headingDesktopQuaternion}
        size={isNarrow ? 0.85 : 1.1}
        maxViewportWidthFraction={isNarrow ? 0.85 : 0.76}
        getOpacity={getHeroOpacity}
        maskRef={skyTextMaskRef}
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
        position={
          isNarrow
            ? anchors.skills.headingMobilePosition
            : anchors.skills.headingDesktopPosition
        }
        faceCamera
        size={isNarrow ? 11.5 : 13.5}
        maxViewportWidthFraction={isNarrow ? 0.84 : 0.44}
        getOpacity={getSkillsOpacity}
      />
    </>
  );
}

/** 3D heading for a Section Intro Hold (Projects or Astrophotos), synced with its Intro Plate. */
function SectionIntroHeading({
  waypoint,
  anchor,
  lines,
}: {
  waypoint: ItemWaypointId;
  anchor: ItemAnchors;
  lines: readonly HeadingLine[];
}) {
  const { timeline, frame, entryViewRef, sceneMode } = useJourney();
  const { size } = useThree();
  const isNarrow = size.width < NARROW_SCREEN;
  return (
    <Heading3D
      lines={lines}
      position={isNarrow ? anchor.headingMobilePosition : anchor.headingDesktopPosition}
      faceCamera
      size={isNarrow ? anchor.headingMobileSize : anchor.headingDesktopSize}
      maxViewportWidthFraction={isNarrow ? 0.84 : 0.38}
      getOpacity={() => {
        if (sceneMode !== "live") return 0;
        const sample = sampleTimeline(timeline, frame.current.scrollScreens);
        const entryView = sampleEntryView(entryViewRef.current, performance.now());
        return introPlateState(sample, entryView, waypoint).opacity;
      }}
    />
  );
}

/**
 * The 3D Contact heading at the Milky Way, above the form Plate, synced with
 * the Contact Plates. Wide screens only: on a phone the heading is the first
 * line of the bottom caption.
 */
function ContactHeading({ anchor, lines }: { anchor: ContactAnchors; lines: readonly HeadingLine[] }) {
  const { timeline, frame, sceneMode } = useJourney();
  const { size } = useThree();
  if (size.width < NARROW_SCREEN) return null;
  return (
    <Heading3D
      lines={lines}
      position={anchor.headingDesktopPosition}
      faceCamera
      size={anchor.headingDesktopSize}
      maxViewportWidthFraction={0.3}
      getOpacity={() =>
        sceneMode === "live"
          ? contactPlateState(sampleTimeline(timeline, frame.current.scrollScreens)).opacity
          : 0
      }
    />
  );
}

/**
 * The 3D heading of each opt-in item, facing the camera: each Project's title
 * beside its star, or each Astrophoto's object name above its Plate.
 */
function ItemHeadings({
  waypoint,
  anchors,
  lines,
  maxWideFraction,
}: {
  waypoint: ItemWaypointId;
  anchors: readonly ItemAnchors[];
  lines: readonly (readonly HeadingLine[])[];
  /** How much of a wide screen's width a heading may take. */
  maxWideFraction: number;
}) {
  const { entryViewRef, sceneMode } = useJourney();
  const { size } = useThree();
  const isNarrow = size.width < NARROW_SCREEN;
  return (
    <>
      {anchors.map((anchor, index) => (
        <Heading3D
          key={index}
          lines={lines[index]}
          position={isNarrow ? anchor.headingMobilePosition : anchor.headingDesktopPosition}
          faceCamera
          size={isNarrow ? anchor.headingMobileSize : anchor.headingDesktopSize}
          maxViewportWidthFraction={isNarrow ? 0.84 : maxWideFraction}
          getOpacity={() =>
            sceneMode === "live"
              ? entryPlateState(sampleEntryView(entryViewRef.current, performance.now()), waypoint, index).opacity
              : 0
          }
        />
      ))}
    </>
  );
}

/** How far the camera holds from a Project star or an Astrophoto object, which scales its ambient drift. */
const ENTRY_HOLD_DEPTH: Record<ItemWaypointId, number> = {
  projects: STAR_HOLD_DEPTH,
  astrophotos: DEEP_SKY_HOLD_DEPTH,
};

/**
 * Moves the camera every frame across both the vertical Journey timeline and
 * opt-in Entry views, recording the live pose for seamless
 * handoffs and applying subtle ambient drift while resting.
 */
function CameraRig({
  layout,
  deepSkyTargets,
  projectStars,
}: {
  layout: SceneLayout;
  deepSkyTargets: readonly DeepSkyTarget[];
  projectStars: readonly ProjectStar[];
}) {
  const { waypoints, progress, timeline, frame, entryViewRef, cameraPoseRef, arrivalRef } = useJourney();
  const path = useMemo(() => earthToSunPath(layout), [layout]);
  const stars = useMemo(() => projectStars.map(({ star }) => star), [projectStars]);
  const widePath = useMemo(() => starFlightPath(layout, stars, { narrow: false }), [layout, stars]);
  const narrowPath = useMemo(() => starFlightPath(layout, stars, { narrow: true }), [layout, stars]);
  const wideDeepSky = useMemo(
    () => deepSkyFlightPath(layout, widePath.exitPose, deepSkyTargets, { narrow: false }),
    [layout, widePath, deepSkyTargets],
  );
  const narrowDeepSky = useMemo(
    () => deepSkyFlightPath(layout, narrowPath.exitPose, deepSkyTargets, { narrow: true }),
    [layout, narrowPath, deepSkyTargets],
  );
  const driftWeight = useRef(0);
  const aboutHold = timeline.holdOf("about");
  const skillsHold = timeline.holdById("hold-skills");
  const aboutHoldStart = aboutHold?.start ?? 2.5;
  const skillsHoldStart = skillsHold?.start ?? 6.0;
  const skillsHoldEnd = skillsHold?.end ?? 7.0;

  useFrame(({ camera, size, clock }, delta) => {
    const cam = camera as PerspectiveCamera;
    const { inAnchoredStretch, scrollScreens } = frame.current;
    const dt = Math.min(delta, 0.05);
    const nowMs = performance.now();
    const entryView = sampleEntryView(entryViewRef.current, nowMs);
    const arrival = activeArrival(arrivalRef.current, timeline, frame.current);

    const onAnchoredHold = inAnchoredStretch
      ? sampleTimeline(timeline, scrollScreens).span.kind === "hold"
      : scrollScreens <= skillsHoldEnd + 0.02;
    const isSettledEntry = entryView.section !== null && entryView.settledIndex !== null;
    const isMoving = isCameraTravelling(frame.current, entryView);
    const targetDrift = (onAnchoredHold || isSettledEntry) && !isMoving && !arrival ? 1 : 0;
    const driftRate = targetDrift > driftWeight.current ? 1.5 : 8;
    driftWeight.current += (targetDrift - driftWeight.current) * Math.min(dt * driftRate, 1);
    if (driftWeight.current < 1e-4 && targetDrift === 0) driftWeight.current = 0;

    const starPath = size.width < NARROW_SCREEN ? narrowPath : widePath;
    const deepSkyPath = size.width < NARROW_SCREEN ? narrowDeepSky : wideDeepSky;

    const applyAmbientDrift = (scaleDepth?: number, orbitTarget?: readonly [number, number, number]) => {
      const w = driftWeight.current;
      if (w <= 0) return;
      const t = clock.getElapsedTime();
      if (orbitTarget) {
        // Calm orbital parallax sway (~±3.2°) around the 3D Pillars of Creation
        // so depth reads clearly without pulling the reaching-hand silhouette apart.
        const depth = size.width < NARROW_SCREEN ? ASTROPHOTOS_INTRO_DEPTH.narrow : ASTROPHOTOS_INTRO_DEPTH.wide;
        const swayX = Math.sin(t * 0.28) * 0.056 * depth * w;
        const swayY = Math.sin(t * 0.2 + 0.9) * 0.022 * depth * w;
        camera.translateX(swayX);
        camera.translateY(swayY);
        camera.lookAt(orbitTarget[0], orbitTarget[1], orbitTarget[2]);
        return;
      }
      camera.rotateY(Math.sin(t * 0.41) * 0.0042 * w);
      camera.rotateX(Math.sin(t * 0.31 + 1.2) * 0.0026 * w);
      if (scaleDepth !== undefined) {
        camera.translateX(Math.sin(t * 0.27 + 0.5) * 0.004 * scaleDepth * w);
        camera.translateY(Math.cos(t * 0.23) * 0.0027 * scaleDepth * w);
      } else if (scrollScreens >= skillsHoldEnd) {
        camera.translateX(Math.sin(t * 0.27 + 0.5) * 0.004 * PROJECTS_INTRO_DEPTH * w);
        camera.translateY(Math.cos(t * 0.23) * 0.0027 * PROJECTS_INTRO_DEPTH * w);
      } else if (scrollScreens >= skillsHoldStart - 0.05) {
        camera.translateX(Math.sin(t * 0.27 + 0.5) * 0.45 * w);
        camera.translateY(Math.cos(t * 0.23) * 0.3 * w);
      } else if (scrollScreens >= aboutHoldStart - 0.05) {
        camera.translateX(Math.sin(t * 0.27 + 0.5) * 0.012 * w);
        camera.translateY(Math.cos(t * 0.23) * 0.008 * w);
      }
    };

    // 1. Cross-axis Entry view (settled or entering/switching/exiting).
    const activeEntryViewPose = starPath.entryViewPose(entryView) ?? deepSkyPath.entryViewPose(entryView);
    if (activeEntryViewPose) {
      cameraPoseRef.current = activeEntryViewPose;
      camera.position.set(...activeEntryViewPose.position);
      camera.up.set(...activeEntryViewPose.up);
      camera.lookAt(...activeEntryViewPose.target);
      const section = entryView.section ?? entryView.flight?.section;
      applyAmbientDrift(section ? ENTRY_HOLD_DEPTH[section] : undefined);
      if (cam.near !== 0.5) {
        cam.near = 0.5;
        cam.updateProjectionMatrix();
      }
      return;
    }

    // 2. Vertical timeline / Waypoint camera pose (optionally blended from a departing entry pose).
    let basePose: CameraPose | null = null;
    let useEarthNear = false;

    if (inAnchoredStretch) {
      const sample = sampleTimeline(timeline, scrollScreens);
      const regionalPose = starPath.poseAt(sample) ?? deepSkyPath.poseAt(sample);
      if (regionalPose) {
        basePose = regionalPose;
      } else {
        const rawPose = path.poseAt(timeline, scrollScreens);
        const framedPose = applyAboutViewportFraming(
          rawPose,
          aboutFramingWeight(sample),
          size.width < NARROW_SCREEN,
        );
        // The Arrival descends onto the Hero Hold pose for this scroll position.
        basePose = arrival ? arrivalPose(framedPose, arrival.s) : framedPose;
        useEarthNear = true;
      }
    } else if (waypoints.length > 0) {
      const introExitPoses: Record<ItemWaypointId, CameraPose> = {
        projects: starPath.exitPose,
        astrophotos: deepSkyPath.exitPose,
      };
      const poses = waypoints.map(({ sectionId }) =>
        sectionId === "projects" || sectionId === "astrophotos"
          ? introExitPoses[sectionId]
          : layout.poses[sectionId],
      );
      basePose = cameraPose(poses, progress.current);
    }

    if (!basePose) return;

    const finalPose =
      entryView.flight?.kind === "depart" && entryView.flight.fromPose
        ? blendCameraPoses(entryView.flight.fromPose, basePose, entryView.flight.t)
        : basePose;

    cameraPoseRef.current = finalPose;
    camera.position.set(...finalPose.position);
    camera.up.set(...finalPose.up);
    camera.lookAt(...finalPose.target);
    const onAstrophotosIntro =
      inAnchoredStretch &&
      entryView.flight?.kind !== "depart" &&
      isHoldAt(sampleTimeline(timeline, scrollScreens), "astrophotos");
    applyAmbientDrift(undefined, onAstrophotosIntro ? finalPose.target : undefined);

    if (useEarthNear && entryView.flight?.kind !== "depart") {
      const altitude = Math.hypot(...finalPose.position) - EARTH_RADIUS;
      const near = Math.min(Math.max(altitude * 0.4, 0.001), 0.5);
      if (Math.abs(cam.near - near) > 1e-5) {
        cam.near = near;
        cam.updateProjectionMatrix();
      }
    } else if (cam.near !== 0.5) {
      cam.near = 0.5;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

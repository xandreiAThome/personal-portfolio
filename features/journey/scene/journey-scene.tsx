"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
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
} from "@/features/journey/lib/anchors";
import { activeArrival, arrivalVisibility } from "@/features/journey/lib/arrival";
import { sampleEntryView } from "@/features/journey/lib/entry-view";
import { CAMERA_FOV_DEG } from "@/features/journey/lib/hold-frame";
import { itemIndexIn } from "@/features/journey/lib/step-scroll";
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
import { useIsMobile } from "@/shared/lib/browser-support";
import { deepSkyPosition, nearbyStarPosition, sceneLayout } from "@/features/sky/lib/layout";
import { BACKGROUND_HEX } from "@/shared/lib/theme";
import type { HeadingPart } from "@/features/content/lib";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { useCurrentWaypointId } from "./fade";
import {
  LabelLayer,
  LabelProjector,
  useLabelElements,
  type SceneLabel,
} from "./labels";
// Section scene pieces arrive through the composition root (`app/scene-composition.tsx`,
// ADR 0004); only the data types threaded through this module's props are imported here.
import { sceneComposition } from "@/app/scene-composition";
import type { ProjectStar } from "@/features/projects/scene/nearby-stars";
import type { DeepSkyTarget } from "@/features/astrophotos/scene/deep-sky";
import type { HeadingLine } from "@/features/sky/scene/heading-3d";
import { createSkyTextMask, type SkyTextMask } from "@/features/sky/scene/star-heading";
import { PlateProjector } from "./plate-projector";
import { SkyTargetPicker } from "./sky-picker";
import { AnchoredHeadings, buildHeroLines } from "./anchored-headings";
import { CameraRig } from "./camera-rig";
import { ContactHeading } from "./contact-heading";
import { FirstFrameSignal } from "./first-frame-signal";
import { FlightClock } from "./flight-clock";
import { ItemHeadings } from "./item-headings";
import { SectionIntroHeading } from "./section-intro-heading";

/**
 * The labels at each Waypoint come from the composition root
 * (`app/scene-composition.tsx`). How visible each part of the scene is at each
 * Waypoint is in `./fade`.
 */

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
    () => sceneComposition.placeSkillConstellation(layout, skills, isNarrow),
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
    return sceneComposition.labels[current]({
      layout,
      narrow: isNarrow,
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
    isNarrow,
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
          sceneComposition.loadEarthTextures(gl).then(handleMapsLoaded, handleMapsLoaded);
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
        {sceneComposition.home({ layout, particleShare, skyTextMaskRef })}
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
        {sceneComposition.about({
          layout,
          constellation,
          hoveredSkill,
          skillsActive: activeStop === "skills",
          onHoverSkill: setHoveredSkill,
        })}
        {sceneComposition.projects({ layout, projectStars })}
        <SkyTargetPicker
          positions={projectStarPositions}
          enabled={activeStop === "projects" && shownEntry === null}
          canPick={() => canPickSection("projects")}
          onHover={handleProjectSkyHover}
          onSelect={handleProjectSkySelect}
        />
        {sceneComposition.astrophotos({ layout, targets: deepSkyTargets, particleShare })}
        <SkyTargetPicker
          positions={deepSkyTargetPositions}
          enabled={activeStop === "astrophotos" && shownEntry === null}
          canPick={() => canPickSection("astrophotos")}
          onHover={handleAstrophotoSkyHover}
          onSelect={handleAstrophotoSkySelect}
        />
        {sceneComposition.contact({ layout, particleShare })}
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

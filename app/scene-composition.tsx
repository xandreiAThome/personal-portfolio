"use client";

/**
 * The composition root for the 3D scene (ADR 0004): assembles each Section's
 * scene pieces and hands them to the Journey scene as slots, so
 * `features/journey` renders Section content without importing it.
 *
 * `journey-scene.tsx` imports this module directly — not the other way round
 * through `app/page.tsx` — because the scene loads as a lazy browser-only
 * chunk (`scene-backdrop.tsx`); importing the composition from the server
 * page would either pull every scene component into the initial bundle or
 * try to pass functions across the server/client boundary.
 */
import type { ReactNode, RefObject } from "react";
import type { WebGLRenderer } from "three";
import type { SceneLayout } from "@/features/sky/lib/layout";
import { buildHomeSkyLabels as homeSkyLabels } from "@/features/sky/lib/home-sky-labels";
import type { SkyTextMask } from "@/features/sky/scene/star-heading";
import type { WaypointId } from "@/features/journey/lib/waypoints";
import type { SceneLabel } from "@/features/journey/scene/labels";
import { HomeSky } from "@/features/home/scene/home-sky";
import { EarthFlightObjects } from "@/features/home/scene/earth-flight";
import { loadEarthTextures } from "@/features/home/scene/earth-surface";
import { SolarSystem, solarSystemLabels } from "@/features/home/scene/solar-system";
import {
  SkillConstellation,
  placeSkillConstellation,
  skillLabels,
  type PlacedSkillConstellation,
} from "@/features/home/scene/skill-constellation";
import { NearbyStars, nearbyStarLabels, type ProjectStar } from "@/features/projects/scene/nearby-stars";
import { DeepSky, deepSkyLabels, type DeepSkyTarget } from "@/features/astrophotos/scene/deep-sky";
import { milkyWayLabels, MilkyWay } from "@/features/contact/scene/milky-way";

/** What the labels of a Waypoint are made from. */
export interface SceneLabelSources {
  layout: SceneLayout;
  /** True on narrow (phone) screens, where framings differ. */
  narrow: boolean;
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

/** The Section-owned pieces of the scene, assembled by the composition root. */
export interface SceneComposition {
  /** The labels at each Waypoint. */
  labels: Record<WaypointId, (sources: SceneLabelSources) => SceneLabel[]>;
  placeSkillConstellation: (
    layout: SceneLayout,
    skills: readonly string[],
    isNarrow: boolean,
  ) => PlacedSkillConstellation;
  loadEarthTextures: (gl: WebGLRenderer) => Promise<unknown>;
  home: (ctx: { layout: SceneLayout; particleShare: number; skyTextMaskRef: RefObject<SkyTextMask> }) => ReactNode;
  about: (ctx: {
    layout: SceneLayout;
    constellation: PlacedSkillConstellation;
    hoveredSkill: number | null;
    skillsActive: boolean;
    onHoverSkill: (index: number | null) => void;
  }) => ReactNode;
  projects: (ctx: { layout: SceneLayout; projectStars: readonly ProjectStar[] }) => ReactNode;
  astrophotos: (ctx: {
    layout: SceneLayout;
    targets: readonly DeepSkyTarget[];
    particleShare: number;
  }) => ReactNode;
  contact: (ctx: { layout: SceneLayout; particleShare: number }) => ReactNode;
}

export const sceneComposition: SceneComposition = {
  labels: {
    home: ({ layout }) => homeSkyLabels(layout),
    about: ({ layout, constellation, hoveredSkill }) => [
      ...solarSystemLabels(layout),
      ...skillLabels(constellation, hoveredSkill),
    ],
    projects: ({ layout, projectStars, activeProject, hoveredProject }) =>
      nearbyStarLabels(layout, projectStars, activeProject, hoveredProject),
    astrophotos: ({ layout, deepSkyTargets, activeAstrophoto, hoveredAstrophoto }) =>
      deepSkyLabels(layout, deepSkyTargets, activeAstrophoto, hoveredAstrophoto),
    contact: ({ layout, narrow }) => milkyWayLabels(layout, narrow),
  },
  placeSkillConstellation,
  loadEarthTextures,
  home: ({ layout, particleShare, skyTextMaskRef }) => (
    <>
      <HomeSky layout={layout} particleShare={particleShare} textMaskRef={skyTextMaskRef} />
      <EarthFlightObjects layout={layout} particleShare={particleShare} />
    </>
  ),
  about: ({ layout, constellation, hoveredSkill, skillsActive, onHoverSkill }) => (
    <>
      <SolarSystem layout={layout} />
      <SkillConstellation
        constellation={constellation}
        hovered={hoveredSkill}
        hoverable={skillsActive}
        onHover={onHoverSkill}
      />
    </>
  ),
  projects: ({ layout, projectStars }) => <NearbyStars layout={layout} projectStars={projectStars} />,
  astrophotos: ({ layout, targets, particleShare }) => (
    <DeepSky layout={layout} targets={targets} particleShare={particleShare} />
  ),
  contact: ({ layout, particleShare }) => <MilkyWay layout={layout} particleShare={particleShare} />,
};

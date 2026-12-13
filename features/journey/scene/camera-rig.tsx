"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { PerspectiveCamera } from "three";
import {
  aboutFramingWeight,
  applyAboutViewportFraming,
  EARTH_RADIUS,
  earthToSunPath,
} from "@/features/journey/lib/earth-to-sun";
import { blendCameraPoses, sampleEntryView, type EntryViewSample } from "@/features/journey/lib/entry-view";
import { activeArrival, arrivalPose } from "@/features/journey/lib/arrival";
import { cameraPose, type CameraPose } from "@/features/journey/lib/progress";
import { ASTROPHOTOS_INTRO_DEPTH, DEEP_SKY_HOLD_DEPTH, deepSkyFlightPath } from "@/features/journey/lib/deep-sky-flight";
import { PROJECTS_INTRO_DEPTH, STAR_HOLD_DEPTH, starFlightPath } from "@/features/journey/lib/star-flight";
import { isHoldAt, sampleTimeline, type ItemWaypointId } from "@/features/journey/lib/timeline";
import { NARROW_SCREEN } from "@/shared/lib/browser-support";
import type { SceneLayout } from "@/features/sky/lib/layout";
import { useJourney, type JourneyFrameState } from "@/features/journey/organisms/journey-provider";
import type { ProjectStar } from "@/features/projects/scene/nearby-stars";
import type { DeepSkyTarget } from "@/features/astrophotos/scene/deep-sky";

/**
 * True while the camera travels: in a Flight, in a Flight to or from an Entry,
 * or while the visitor scrolls.
 */
export function isCameraTravelling(frame: JourneyFrameState, entryView: EntryViewSample): boolean {
  return frame.isFlightActive || entryView.flight !== null || Math.abs(frame.speedScreensPerSec) > 0.015;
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
export function CameraRig({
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

"use client";

import { useThree } from "@react-three/fiber";
import type { ItemAnchors } from "@/features/journey/lib/anchors";
import { introPlateState, sampleEntryView } from "@/features/journey/lib/entry-view";
import { sampleTimeline, type ItemWaypointId } from "@/features/journey/lib/timeline";
import { NARROW_SCREEN } from "@/shared/lib/browser-support";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { Heading3D, type HeadingLine } from "@/features/sky/scene/heading-3d";

/** 3D heading for a Section Intro Hold (Projects or Astrophotos), synced with its Intro Plate. */
export function SectionIntroHeading({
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

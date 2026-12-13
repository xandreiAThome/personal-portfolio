"use client";

import { useThree } from "@react-three/fiber";
import type { ItemAnchors } from "@/features/journey/lib/anchors";
import { entryPlateState, sampleEntryView } from "@/features/journey/lib/entry-view";
import type { ItemWaypointId } from "@/features/journey/lib/timeline";
import { NARROW_SCREEN } from "@/shared/lib/browser-support";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { Heading3D, type HeadingLine } from "@/features/sky/scene/heading-3d";

/**
 * The 3D heading of each opt-in item, facing the camera: each Project's title
 * beside its star, or each Astrophoto's object name above its Plate.
 */
export function ItemHeadings({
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

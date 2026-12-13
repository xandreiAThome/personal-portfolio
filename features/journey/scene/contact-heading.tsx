"use client";

import { useThree } from "@react-three/fiber";
import type { ContactAnchors } from "@/features/journey/lib/anchors";
import { contactPlateState } from "@/features/journey/lib/plate";
import { sampleTimeline } from "@/features/journey/lib/timeline";
import { NARROW_SCREEN } from "@/shared/lib/browser-support";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { Heading3D, type HeadingLine } from "@/features/sky/scene/heading-3d";

/**
 * The 3D Contact heading at the Milky Way, above the form Plate, synced with
 * the Contact Plates. Wide screens only: on a phone the heading is the first
 * line of the bottom caption.
 */
export function ContactHeading({ anchor, lines }: { anchor: ContactAnchors; lines: readonly HeadingLine[] }) {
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

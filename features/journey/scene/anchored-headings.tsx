"use client";

import type { RefObject } from "react";
import { useThree } from "@react-three/fiber";
import { anchoredContentLayout } from "@/features/journey/lib/anchors";
import {
  flightAt,
  isAboutHold,
  isAboutToSkillsFlight,
  isHoldAt,
  isHomeToAboutFlight,
  isSkillsHold,
  ramp,
  sampleTimeline,
} from "@/features/journey/lib/timeline";
import { NARROW_SCREEN } from "@/shared/lib/browser-support";
import type { HeadingPart } from "@/features/content/lib";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { Heading3D, type HeadingLine } from "@/features/sky/scene/heading-3d";
import { StarHeading, type SkyTextMask } from "@/features/sky/scene/star-heading";

/** Splits the Hero heading into two balanced lines so it reads like a star-chart title plate. */
export function buildHeroLines(parts: readonly HeadingPart[]): HeadingLine[] {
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
 * The anchored headings: the Hero title written in stars on the Home Sky, and
 * the 3D extruded headings in Earth orbit (About) and in the Solar System
 * (Skill Constellation).
 */
export function AnchoredHeadings({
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

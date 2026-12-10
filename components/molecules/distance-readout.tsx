"use client";

import { useEffect, useRef } from "react";
import { FrameCorners } from "@/components/atoms/frame";
import { useJourney } from "@/components/organisms/journey-provider";
import {
  astrophotoHoldReadout,
  astrophotoIndexAt,
  EARTH_ORBIT_DISTANCE_KM,
  flightDistanceKm,
  formatFlightDistance,
  isAboutHold,
  isHoldAt,
  isSkillsHold,
  projectHoldReadout,
  sampleTimeline,
} from "@/lib/journey/timeline";
import { WAYPOINTS, type WaypointId } from "@/lib/journey/waypoints";
import { planetDistanceKm } from "@/lib/sky/layout";
import { formatManilaTime } from "@/lib/sky/readout";

const WAYPOINT_READOUT = Object.fromEntries(
  WAYPOINTS.map((w) => [w.sectionId, w.readout]),
) as Record<WaypointId, string>;

interface DistanceReadoutProps {
  /** Readout text that depends on the content, such as the range of the Project stars. */
  readouts?: Partial<Record<WaypointId, string>>;
  /** One readout for each Astrophoto, in `order`, such as "M42 · 1,350 light-years". */
  astrophotoReadouts?: readonly string[];
}

/**
 * Shows the real distance from Earth for the current Waypoint and counts live
 * during Flights. At the Home Sky it shows Manila local time; in Earth orbit
 * it shows "Earth orbit" beneath "36,000 km"; at a Project Hold it shows the
 * light-years to the Project's star, with the star's name beneath; at an
 * Astrophoto Hold the light-years to the object, with its name beneath, or
 * only its name when the distance is unknown.
 */
export function DistanceReadout({ readouts, astrophotoReadouts }: DistanceReadoutProps) {
  const {
    waypoints,
    current,
    skyTime,
    layout,
    activeAstrophoto,
    timeline,
    frame,
    sceneMode,
    projectStars,
    astrophotoTargets,
  } = useJourney();
  const valueRef = useRef<HTMLDivElement>(null);
  const subtextRef = useRef<HTMLDivElement>(null);

  const waypoint = waypoints[current];
  const astrophotoReadout =
    waypoint?.sectionId === "astrophotos" && activeAstrophoto !== null
      ? astrophotoReadouts?.[activeAstrophoto]
      : undefined;
  const staticText =
    astrophotoReadout ?? (waypoint ? readouts?.[waypoint.sectionId] ?? waypoint.readout : "");
  const manilaLabel = `Sky above Manila at ${formatManilaTime(skyTime)}`;

  useEffect(() => {
    if (sceneMode !== "live") return;
    const distances = {
      projectStars,
      astrophotoTargets,
      ...(layout && {
        moonDistanceKm: layout.moonDistanceKm,
        sunDistanceKm: layout.sunDistanceKm,
        neptuneDistanceKm: planetDistanceKm(layout, "Neptune"),
      }),
    };
    const orbitText = formatFlightDistance(EARTH_ORBIT_DISTANCE_KM);
    const setSubtext = (text: string | null) => {
      const el = subtextRef.current;
      if (!el) return;
      if (text) {
        if (el.textContent !== text) el.textContent = text;
        el.style.display = "";
      } else {
        el.style.display = "none";
      }
    };

    let raf = 0;
    const tick = () => {
      const valueEl = valueRef.current;
      if (valueEl) {
        if (frame.current.inAnchoredStretch) {
          const sample = sampleTimeline(timeline, frame.current.scrollScreens);
          const flightKm = flightDistanceKm(sample, distances);
          const projectReadout = projectHoldReadout(sample, projectStars);
          const astrophotoReadout = astrophotoHoldReadout(sample, astrophotoTargets);
          // Toward an object whose distance is unknown, the readout names the object only.
          const objectInView = astrophotoTargets[astrophotoIndexAt(sample) ?? -1];
          if (flightKm !== null) {
            const text = formatFlightDistance(flightKm);
            if (valueEl.textContent !== text) valueEl.textContent = text;
            setSubtext(null);
          } else if (isHoldAt(sample, "home")) {
            const homeText = readouts?.home ?? WAYPOINT_READOUT.home;
            if (valueEl.textContent !== homeText) valueEl.textContent = homeText;
            setSubtext(manilaLabel);
          } else if (isAboutHold(sample)) {
            if (valueEl.textContent !== orbitText) valueEl.textContent = orbitText;
            setSubtext("Earth orbit");
          } else if (isSkillsHold(sample)) {
            const skillsText = readouts?.about ?? WAYPOINT_READOUT.about;
            if (valueEl.textContent !== skillsText) valueEl.textContent = skillsText;
            setSubtext(null);
          } else if (projectReadout) {
            if (valueEl.textContent !== projectReadout.distance) {
              valueEl.textContent = projectReadout.distance;
            }
            setSubtext(projectReadout.star);
          } else if (astrophotoReadout) {
            const text = astrophotoReadout.distance ?? astrophotoReadout.object;
            if (valueEl.textContent !== text) valueEl.textContent = text;
            setSubtext(astrophotoReadout.distance ? astrophotoReadout.object : null);
          } else if (objectInView) {
            if (valueEl.textContent !== objectInView.name) valueEl.textContent = objectInView.name;
            setSubtext(null);
          }
        } else {
          if (valueEl.textContent !== staticText) valueEl.textContent = staticText;
          setSubtext(waypoint?.sectionId === "home" ? manilaLabel : null);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [
    sceneMode,
    timeline,
    frame,
    layout,
    projectStars,
    astrophotoTargets,
    readouts,
    staticText,
    manilaLabel,
    waypoint?.sectionId,
  ]);

  if (!waypoint) return null;

  return (
    <div className="fixed top-16 right-4 md:top-auto md:bottom-6 md:right-6 z-40 pointer-events-none border border-hairline bg-background/75 px-3.5 py-2.5 md:px-4 md:py-3 backdrop-blur-[2px]">
      <FrameCorners />
      <div className="data-label text-[10px] text-muted-foreground">Distance from Earth</div>
      <div ref={valueRef} className="mt-1 font-mono text-xs md:text-sm tabular-nums text-accent">
        {staticText}
      </div>
      <div
        ref={subtextRef}
        className="mt-1 font-mono text-[10px] md:text-[11px] tabular-nums text-muted-foreground"
        style={{ display: waypoint.sectionId === "home" ? undefined : "none" }}
      >
        {manilaLabel}
      </div>
    </div>
  );
}

"use client";

import type { RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { activeArrival } from "@/features/journey/lib/arrival";
import { sampleEntryView } from "@/features/journey/lib/entry-view";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { isCameraTravelling } from "./camera-rig";

/** Sets `lastFlightMsRef` to the time of each frame in which the camera travels, the Arrival included. */
export function FlightClock({ lastFlightMsRef }: { lastFlightMsRef: RefObject<number | null> }) {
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

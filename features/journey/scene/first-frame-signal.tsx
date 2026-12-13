"use client";

import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useJourney } from "@/features/journey/organisms/journey-provider";

/**
 * Calls `onDrawn` once, at the start of the second frame. Then the first
 * frame, which also compiles the shaders, is on the screen. While the Arrival
 * is armed, it first waits for the Earth maps, because the descent shows them at once.
 */
export function FirstFrameSignal({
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

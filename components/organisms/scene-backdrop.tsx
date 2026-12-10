"use client";

import dynamic from "next/dynamic";
import type { JourneySceneProps } from "@/components/organisms/journey-scene";

// The scene needs WebGL, so it renders only in the browser.
const JourneyScene = dynamic(() => import("@/components/organisms/journey-scene"), {
  ssr: false,
});

/** The 3D scene, fixed behind the whole page. */
export function SceneBackdrop(props: JourneySceneProps) {
  return (
    <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
      <JourneyScene {...props} />
      {/* Dims the scene a little, so the HTML on top stays readable. */}
      <div className="absolute inset-0 bg-background/40" />
    </div>
  );
}

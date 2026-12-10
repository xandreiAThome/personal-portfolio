"use client";

import dynamic from "next/dynamic";

// The scene needs WebGL, so it renders only in the browser.
const JourneyScene = dynamic(() => import("@/components/organisms/journey-scene"), {
  ssr: false,
});

/** The 3D scene, fixed behind the whole page. */
export function SceneBackdrop() {
  return (
    <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
      <JourneyScene />
      {/* Dims the scene a little, so the HTML on top stays readable. */}
      <div className="absolute inset-0 bg-background/40" />
    </div>
  );
}

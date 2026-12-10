"use client";

import type React from "react";
import { ReactLenis } from "lenis/react";
import { MotionConfig } from "motion/react";
import { useAccessibleMode } from "@/lib/browser-support";

/**
 * Smooth scrolling with Lenis, and the motion settings of the page. The 3D
 * Journey is preferred by default; when the visitor switches to accessible
 * mode, the mouse wheel scrolls without smoothing and entrance animations
 * stay still.
 */
export function LenisProvider({ children }: { children: React.ReactNode }) {
  const [accessibleMode] = useAccessibleMode();
  return (
    <ReactLenis
      root
      options={{
        lerp: 0.08,
        duration: 1.2,
        smoothWheel: !accessibleMode,
        respectReducedMotion: accessibleMode,
      }}
    >
      <MotionConfig reducedMotion={accessibleMode ? "always" : "never"}>{children}</MotionConfig>
    </ReactLenis>
  );
}

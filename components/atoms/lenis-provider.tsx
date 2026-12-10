"use client";

import type React from "react";
import { ReactLenis } from "lenis/react";
import { MotionConfig } from "motion/react";
import { useReducedMotion } from "@/lib/browser-support";

/**
 * Smooth scrolling with Lenis, and the motion settings of the page. With
 * reduced motion, the mouse wheel scrolls without smoothing, and the
 * entrance animations only fade.
 */
export function LenisProvider({ children }: { children: React.ReactNode }) {
  const reducedMotion = useReducedMotion();
  return (
    <ReactLenis root options={{ lerp: 0.08, duration: 1.2, smoothWheel: reducedMotion !== true }}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </ReactLenis>
  );
}

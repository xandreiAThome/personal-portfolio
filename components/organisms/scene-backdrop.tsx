"use client";

import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import type { JourneySceneProps } from "@/components/organisms/journey-scene";
import { useJourney } from "@/components/organisms/journey-provider";
import { cn } from "@/lib/utils";

// The scene needs WebGL, so it renders only in the browser. Its code and the
// sky data download only when `SceneBackdrop` first renders it.
const JourneyScene = dynamic(() => import("@/components/organisms/journey-scene"), {
  ssr: false,
});

/** A picture of the live scene at `FALLBACK_SKY_TIME`. See there how to make it again. */
const FALLBACK_IMAGE = "/scene-fallback.webp";

/**
 * The 3D scene, fixed behind the whole page. The HTML Hero shows at once. The
 * scene loads after the first paint and fades in when it is ready. The 40%
 * dark dim layer is removed for the anchored stretch (Hero to the last
 * Project) and fades back in below it for Astrophotos and Contact.
 */
export function SceneBackdrop(props: JourneySceneProps) {
  const { sceneMode: mode, sceneReady, markSceneReady, reportSceneFailure, frame } = useJourney();
  const [painted, setPainted] = useState(false);
  const dimRef = useRef<HTMLDivElement>(null);

  // Wait until the browser has painted the page and is idle, so the scene
  // does not hold back the first paint.
  useEffect(() => {
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => setPainted(true), { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(() => setPainted(true), 200);
    return () => window.clearTimeout(id);
  }, []);

  // Sync the 40% dark dim layer opacity with scroll without React re-renders:
  // 0% from Hero through the last Project Hold in live mode, then ramping to 100%.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (dimRef.current) {
        const opacity = mode === "live" ? frame.current.dimWeight : 1;
        dimRef.current.style.opacity = opacity.toFixed(3);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode, frame]);

  return (
    <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
      {mode === "static" && <StaticScene />}
      {mode === "live" && painted && (
        <div
          className={cn(
            "absolute inset-0 transition-opacity duration-1000 ease-out",
            sceneReady ? "opacity-100" : "opacity-0",
          )}
        >
          <SceneErrorBoundary onError={reportSceneFailure}>
            <JourneyScene {...props} onReady={markSceneReady} onFail={reportSceneFailure} />
          </SceneErrorBoundary>
        </div>
      )}
      {/* 40% dim layer: 0% from Hero to the last Project in live mode; returns below it and in static fallback. */}
      <div
        ref={dimRef}
        className="absolute inset-0 bg-background/40"
        style={{ opacity: mode === "live" ? 0 : 1 }}
      />
    </div>
  );
}

function StaticScene() {
  const [loaded, setLoaded] = useState(false);
  return (
    <Image
      src={FALLBACK_IMAGE}
      alt=""
      fill
      sizes="100vw"
      quality={70}
      onLoad={() => setLoaded(true)}
      className={cn(
        "object-cover transition-opacity duration-700",
        loaded ? "opacity-100" : "opacity-0",
      )}
    />
  );
}

/** Shows nothing and reports the error when the scene throws, for example when a shader fails. */
class SceneErrorBoundary extends Component<{ onError: () => void; children: ReactNode }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.broken ? null : this.props.children;
  }
}

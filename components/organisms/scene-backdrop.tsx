"use client";

import { Component, useCallback, useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import type { JourneySceneProps } from "@/components/organisms/journey-scene";
import { useJourney } from "@/components/organisms/journey-provider";
import {
  SceneLoadingScreen,
  type SceneLoadStage,
} from "@/components/organisms/scene-loading-screen";
import { cn } from "@/shared/lib/utils";

// The scene needs WebGL, so it renders only in the browser. Its code and the
// sky data download only when `SceneBackdrop` first renders it.
const JourneyScene = dynamic(() => import("@/components/organisms/journey-scene"), {
  ssr: false,
});

/** A picture of the live scene at `FALLBACK_SKY_TIME`. See there how to make it again. */
const FALLBACK_IMAGE = "/scene-fallback.webp";

/**
 * The 3D scene, fixed behind the whole page, with no dimming layer over it
 * (ADR 0003): every piece of content is anchored in the scene. A loading
 * screen covers the page until the scene drew its first frame. The scene
 * loads after the first paint and fades in when it is ready, as the loading
 * screen fades out.
 */
export function SceneBackdrop(props: JourneySceneProps) {
  const { sceneMode: mode, sceneReady, markSceneReady, reportSceneFailure, cancelArrival } = useJourney();
  const [painted, setPainted] = useState(false);
  const [sceneLoaded, setSceneLoaded] = useState(false);
  const markSceneLoaded = useCallback(() => setSceneLoaded(true), []);
  const [mapsLoaded, setMapsLoaded] = useState(false);
  const markMapsLoaded = useCallback(() => setMapsLoaded(true), []);
  const [skipped, setSkipped] = useState(false);
  // A visitor who skips the loading screen is already reading: the scene then shows the Hero view at once.
  const skip = useCallback(() => {
    setSkipped(true);
    cancelArrival();
  }, [cancelArrival]);
  // The loading screen shows only for the first load. When the visitor
  // switches from accessible mode back to the live scene, it does not show again.
  const [loadingDone, setLoadingDone] = useState(false);
  const loading = mode === "pending" || (mode === "live" && !sceneReady);
  if (!loadingDone && (!loading || skipped)) setLoadingDone(true);

  const loadStage: SceneLoadStage = sceneReady
    ? "ready"
    : sceneLoaded
      ? mapsLoaded
        ? "drawing"
        : "maps"
      : mode === "live" && painted
        ? "downloading"
        : "preparing";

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

  return (
    <>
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
              <JourneyScene
                {...props}
                onLoad={markSceneLoaded}
                onMapsLoaded={markMapsLoaded}
                onReady={markSceneReady}
                onFail={reportSceneFailure}
              />
            </SceneErrorBoundary>
          </div>
        )}
      </div>
      <SceneLoadingScreen stage={loadStage} done={loadingDone} onSkip={skip} />
    </>
  );
}

/**
 * The static image of the scene, for the stacked fallback. It shows at 60%
 * over the dark page background, so the stacked text over it stays readable.
 */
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
        loaded ? "opacity-60" : "opacity-0",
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

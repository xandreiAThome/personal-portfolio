"use client";

import { useEffect, useRef, useState } from "react";
import { FrameCorners, FrameLabel } from "@/components/atoms/frame";
import { cn } from "@/lib/utils";

/** How far the 3D scene got: the steps that the loading screen shows. */
export type SceneLoadStage = "preparing" | "downloading" | "maps" | "drawing" | "ready";

const STEPS: Record<SceneLoadStage, { number: number; text: string; progress: number }> = {
  preparing: { number: 1, text: "Preparing the scene", progress: 0.1 },
  downloading: { number: 2, text: "Downloading the star catalog", progress: 0.4 },
  maps: { number: 3, text: "Downloading the Earth maps", progress: 0.7 },
  drawing: { number: 4, text: "Drawing the first frame", progress: 0.9 },
  ready: { number: 4, text: "Ready", progress: 1 },
};
const STEP_COUNT = 4;

/** After this time, the visitor can go to the page before the scene is ready. */
const SKIP_DELAY_MS = 8000;
/** The length of the fade-out, in `duration-700` below. */
const FADE_MS = 700;

/** Keys that scroll the page. The loading screen blocks them, so the Journey stays at the Hero. */
const SCROLL_KEYS = new Set([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"]);

interface SceneLoadingScreenProps {
  stage: SceneLoadStage;
  /** True when the screen must go: the scene is ready, the static image shows instead, or the visitor skipped. */
  done: boolean;
  /** The visitor chose to go to the page before the scene is ready. */
  onSkip: () => void;
}

/**
 * A full-screen cover over the page while the 3D scene loads. The server HTML
 * contains it, so it is the first thing that paints. It fades out when the
 * scene drew its first frame. The page under it renders as before, so the
 * content is in the HTML for search engines and stays readable if the visitor
 * skips. Without JavaScript, it does not show.
 */
export function SceneLoadingScreen({ stage, done, onSkip }: SceneLoadingScreenProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [removed, setRemoved] = useState(false);
  const [canSkip, setCanSkip] = useState(false);
  const step = STEPS[done ? "ready" : stage];

  useEffect(() => {
    if (done) return;
    const id = window.setTimeout(() => setCanSkip(true), SKIP_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [done]);

  useEffect(() => {
    if (!done) return;
    // Give focus back to the page, so that the first Tab starts at the top.
    if (ref.current?.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
    const id = window.setTimeout(() => setRemoved(true), FADE_MS);
    return () => window.clearTimeout(id);
  }, [done]);

  // Keep focus, the wheel and touch scrolling on the screen while it shows.
  // Its `role="dialog"` makes the Journey's step scrolling stand aside.
  useEffect(() => {
    const node = ref.current;
    if (!node || done) return;
    if (!node.contains(document.activeElement)) node.focus({ preventScroll: true });
    const block = (event: Event) => event.preventDefault();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab") {
        event.preventDefault();
        node.querySelector<HTMLElement>("button")?.focus();
        return;
      }
      const onButton = event.target instanceof HTMLButtonElement;
      if (SCROLL_KEYS.has(event.key) && !(onButton && event.key === " ")) event.preventDefault();
    };
    node.addEventListener("wheel", block, { passive: false });
    node.addEventListener("touchmove", block, { passive: false });
    node.addEventListener("keydown", onKeyDown);
    return () => {
      node.removeEventListener("wheel", block);
      node.removeEventListener("touchmove", block);
      node.removeEventListener("keydown", onKeyDown);
    };
  }, [done]);

  if (removed) return null;

  return (
    <div
      ref={ref}
      data-scene-loading=""
      data-lenis-prevent
      role={done ? undefined : "dialog"}
      aria-modal={done ? undefined : true}
      aria-labelledby="scene-loading-title"
      aria-hidden={done || undefined}
      tabIndex={-1}
      className={cn(
        "fixed inset-0 z-[60] flex items-center justify-center bg-background px-6 outline-none",
        "transition-opacity duration-700 ease-out",
        done ? "pointer-events-none opacity-0" : "opacity-100",
      )}
    >
      {/* Without JavaScript, the scene never loads: show the page. */}
      <noscript>
        <style>{"[data-scene-loading]{display:none}"}</style>
      </noscript>
      <div className="relative w-full max-w-sm border border-hairline px-6 pb-6 pt-8 motion-safe:animate-rise">
        <FrameCorners />
        <FrameLabel>Fig. 00 · Home Sky</FrameLabel>
        <OrbitGlyph />
        <p
          id="scene-loading-title"
          className="mt-6 text-center font-display text-3xl leading-tight text-foreground"
        >
          Charting the <span className="italic">sky</span>
        </p>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          The sky above Manila, at the moment of your visit.
        </p>
        <div
          className="mt-6 h-px w-full bg-hairline"
          role="progressbar"
          aria-label="Loading the 3D scene"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(step.progress * 100)}
        >
          <div
            className="h-px origin-left bg-accent transition-transform duration-700 ease-out"
            style={{ transform: `scaleX(${step.progress})` }}
          />
        </div>
        <p
          className="data-label mt-3 flex justify-between text-[10px] text-muted-foreground"
          aria-live="polite"
        >
          <span>{step.text}</span>
          <span className="text-foreground">
            {String(step.number).padStart(2, "0")} / {String(STEP_COUNT).padStart(2, "0")}
          </span>
        </p>
        <div className="mt-5 flex h-6 justify-center">
          {canSkip && !done && (
            <button
              type="button"
              onClick={onSkip}
              className="data-label text-[10px] text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground motion-safe:animate-rise"
            >
              Continue without waiting
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** A planet on a dashed orbit, drawn in the hairline style of the star chart. */
function OrbitGlyph() {
  return (
    <div className="relative mx-auto size-20" aria-hidden="true">
      <div className="absolute inset-0 rounded-full border border-dashed border-hairline" />
      <div className="absolute inset-[38%] rounded-full bg-accent/80 shadow-[0_0_16px_var(--accent)]" />
      <div className="absolute inset-0 motion-safe:animate-[spin_4s_linear_infinite]">
        <div className="absolute -top-[3px] left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-foreground shadow-[0_0_8px_var(--foreground)]" />
      </div>
    </div>
  );
}

"use client";

import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2, Scan, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import {
  fitScale,
  fitView,
  panBy,
  zoomAt,
  type Point,
  type Size,
  type ZoomFrame,
  type ZoomView,
} from "@/features/astrophotos/lib/zoom-view";

/** How much one click of a zoom button or one key press zooms. */
const ZOOM_STEP = 1.5;
/** How many pixels an arrow key moves the image. */
const PAN_STEP = 60;

interface ZoomableImageProps {
  src: string;
  alt: string;
  /** True while the image fills the screen. */
  fullscreen?: boolean;
  /** Shows the full-screen button, which calls this with the next state. */
  onFullscreenChange?: (fullscreen: boolean) => void;
  className?: string;
}

/**
 * An image at full size that the visitor can zoom and pan: with the mouse
 * wheel, by dragging, with two fingers, by double click, with the + - 0 and
 * arrow keys, and with the buttons. It loads the original file, not a
 * resized copy. The owner of the image makes it fill the screen: see
 * `onFullscreenChange`.
 */
export function ZoomableImage({ src, alt, fullscreen = false, onFullscreenChange, className }: ZoomableImageProps) {
  const box = useRef<HTMLDivElement>(null);
  const [boxSize, setBoxSize] = useState<Size | null>(null);
  const [imageSize, setImageSize] = useState<Size | null>(null);
  // Null means "the whole image", so the view follows when the box changes size.
  const [zoomed, setZoomed] = useState<ZoomView | null>(null);
  const pointers = useRef(new Map<number, Point>());

  const frame = useMemo<ZoomFrame | null>(
    () => (boxSize && imageSize ? { box: boxSize, image: imageSize } : null),
    [boxSize, imageSize],
  );
  const view = frame ? (zoomed ?? fitView(frame)) : null;

  // Changes the view with the latest state, also from the wheel listener.
  const updateView = useCallback(
    (next: (view: ZoomView, frame: ZoomFrame) => ZoomView) => {
      if (!frame) return;
      setZoomed((current) => next(current ?? fitView(frame), frame));
    },
    [frame],
  );

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setBoxSize({ width, height });
      setZoomed(null);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // React adds wheel listeners as passive, so the page would scroll too.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const point = fromCenter(element, event);
      const factor = Math.exp(-event.deltaY * 0.0015);
      updateView((current, frame) => zoomAt(current, point, current.scale * factor, frame));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [updateView]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const next = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, next);
    const others = [...pointers.current].filter(([id]) => id !== event.pointerId);

    if (others.length === 0) {
      // One pointer drags the image.
      const delta = { x: next.x - previous.x, y: next.y - previous.y };
      updateView((current, frame) => panBy(current, delta, frame));
    } else if (others.length === 1) {
      // Two fingers pinch: zoom by the change of the distance between them, around their middle.
      const other = others[0][1];
      const ratio = distance(next, other) / (distance(previous, other) || 1);
      const middle = fromCenter(box.current!, midpoint(next, other));
      const moved = {
        x: (next.x - previous.x) / 2,
        y: (next.y - previous.y) / 2,
      };
      updateView((current, frame) =>
        panBy(zoomAt(current, middle, current.scale * ratio, frame), moved, frame),
      );
    }
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
  };

  const onDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const point = fromCenter(event.currentTarget, event);
    updateView((current, frame) =>
      current.scale > fitScale(frame) * 1.05
        ? fitView(frame)
        : zoomAt(current, point, Math.max(1, fitScale(frame) * 2), frame),
    );
  };

  const zoomBy = (factor: number) =>
    updateView((current, frame) => zoomAt(current, { x: 0, y: 0 }, current.scale * factor, frame));

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const pans: Record<string, Point> = {
      ArrowLeft: { x: PAN_STEP, y: 0 },
      ArrowRight: { x: -PAN_STEP, y: 0 },
      ArrowUp: { x: 0, y: PAN_STEP },
      ArrowDown: { x: 0, y: -PAN_STEP },
    };
    if (event.key === "+" || event.key === "=") zoomBy(ZOOM_STEP);
    else if (event.key === "-") zoomBy(1 / ZOOM_STEP);
    else if (event.key === "0") setZoomed(null);
    else if (pans[event.key]) updateView((current, frame) => panBy(current, pans[event.key], frame));
    else return;
    event.preventDefault();
  };

  const readImageSize = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth > 0) {
      setImageSize({ width: image.naturalWidth, height: image.naturalHeight });
    }
  }, []);

  return (
    <div className={cn("relative h-full w-full overflow-hidden", className)}>
      <div
        ref={box}
        role="img"
        aria-label={`${alt}. Use + and - to zoom, the arrow keys to move, and 0 to show the whole photo.`}
        tabIndex={0}
        className="absolute inset-0 cursor-grab touch-none select-none outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-foreground active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
      >
        {/* The original file, so zooming in shows every pixel. next/image would serve a smaller copy. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={readImageSize}
          src={src}
          alt=""
          draggable={false}
          onLoad={(event) => readImageSize(event.currentTarget)}
          className={cn(
            "absolute top-1/2 left-1/2 max-w-none transition-opacity duration-300",
            view ? "opacity-100" : "opacity-0",
          )}
          style={
            view && imageSize
              ? {
                  width: imageSize.width,
                  height: imageSize.height,
                  transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
                }
              : undefined
          }
        />
      </div>
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1 border border-hairline bg-background/90 p-1">
        <ZoomButton label="Zoom in" onClick={() => zoomBy(ZOOM_STEP)}>
          <ZoomIn className="size-4" />
        </ZoomButton>
        <ZoomButton label="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)}>
          <ZoomOut className="size-4" />
        </ZoomButton>
        <ZoomButton label="Show the whole photo" onClick={() => setZoomed(null)} disabled={zoomed === null}>
          <Scan className="size-4" />
        </ZoomButton>
        {onFullscreenChange && (
          <ZoomButton
            label={fullscreen ? "Exit full screen" : "Full screen"}
            onClick={() => onFullscreenChange(!fullscreen)}
          >
            {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </ZoomButton>
        )}
      </div>
    </div>
  );
}

function ZoomButton({
  label,
  onClick,
  disabled = false,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      // aria-disabled, not disabled: a button that disables itself on click would drop the keyboard focus.
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className="p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted-foreground"
    >
      {children}
    </button>
  );
}

/** A point on the screen, from the center of `element`. */
function fromCenter(element: HTMLElement, { clientX, clientY }: { clientX: number; clientY: number }): Point {
  const rect = element.getBoundingClientRect();
  return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** The middle of two points, as client coordinates for `fromCenter`. */
function midpoint(a: Point, b: Point) {
  return { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 };
}

"use client";

import type React from "react";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
// Math classes from three's source modules, not from "three": this module
// loads with the page, before the scene, and "three" would bring the whole
// renderer into the first-load bundle.
import type { PerspectiveCamera } from "three";
import { Matrix4 } from "three/src/math/Matrix4.js";
import { Quaternion } from "three/src/math/Quaternion.js";
import { Vector3 } from "three/src/math/Vector3.js";
import {
  canvasPixels,
  cameraCssMatrix,
  isInFrontOfCamera,
  objectCssMatrix,
  PLATE_ALIGN_TRANSLATE,
  PLATE_TRANSFORM_ORIGIN,
  plateBasis,
  type PlateAlign,
  plateFitScale,
  plateWorldScale,
} from "@/features/journey/lib/plate";
import { cn } from "@/shared/lib/utils";
import { FrameCorners } from "@/shared/ui/frame";
import { dot, sub, type Vec3 } from "@/features/sky/lib/vector";
import { JOURNEY_STOP_ATTRIBUTE } from "@/features/journey/lib/plate-focus";
import { visibleGlobePoint, type Globe } from "@/features/journey/lib/globe-point";
import { anchoredRect, leaderOrigin, projectedPlaneRect } from "@/features/journey/lib/label-obstacles";
import type { ScreenRect } from "@/features/journey/lib/label-overlap";
import type { JourneyStopId } from "@/features/journey/lib/step-scroll";

/** Geometric anchor and resting pose for projecting one Plate into the 3D scene. */
export interface PlateProjection {
  /** Anchor point in 3D scene coordinates. */
  anchor: Vec3;
  /** Resting orientation of the Plate in the scene (during a Flight). */
  restQuaternion: Quaternion;
  /** Reference distance at the Plate's Hold where 1 CSS px = 1 screen px. */
  holdDistance: number;
  /** Which point of the Plate sits on the anchor. Default `center`. */
  align?: PlateAlign;
  /** On a screen shorter than this many CSS pixels, the Plate shrinks with the screen (see `plateFitScale`). */
  fitHeight?: number;
}

/** Descriptor for one 3D HTML Plate projected into the scene. */
export interface PlateDescriptor extends PlateProjection {
  id: string;
  /** Returns live opacity (`0..1`) and face-camera weight (`0..1`) every frame. */
  getState: () => { opacity: number; faceWeight: number };
}

/** Descriptor for one mobile leader line from the bottom caption area to a 3D object. */
export interface LeaderDescriptor {
  id: string;
  /** 3D point of the object (e.g. horizon mark or Sun). */
  anchor: Vec3;
  /**
   * The globe that `anchor` sits on, such as Manila on the Earth. When the
   * anchor turns to the far side, the line points to the globe's visible
   * edge in its direction. See `visibleGlobePoint`.
   */
  globe?: Globe;
  /** Returns live opacity (`0..1`) every frame. */
  getOpacity: () => number;
  /**
   * Returns the screen point where the line starts, such as the top edge of a
   * phone caption, given the screen point it ends at. `null` hides the line.
   */
  getOrigin: (
    size: { width: number; height: number },
    target: { x: number; y: number },
  ) => { x: number; y: number } | null;
}

interface PlateElements {
  stage: HTMLDivElement;
  cameraLayer: HTMLDivElement;
  box: HTMLDivElement;
}

interface PlateEntry {
  elements: PlateElements;
  descriptor: PlateDescriptor;
  /** The box size in CSS pixels, before its 3D transform. */
  size: { width: number; height: number };
  /** Where the Plate shows on screen this frame, or `null` while it is hidden. */
  screenRect: ScreenRect | null;
  /** True while the Plate is active this frame: the scene labels keep clear of it. */
  isObstacle: boolean;
}

/**
 * Above this opacity a Plate, a phone caption or a 3D heading is "active":
 * the scene labels keep clear of it.
 */
export const LABEL_OBSTACLE_MIN_OPACITY = 0.25;

interface LeaderEntry {
  line: SVGLineElement;
  dot: SVGCircleElement;
  descriptor: LeaderDescriptor;
  /** Last applied far-side styling state so SVG attributes only update on transitions. */
  onFarSide?: boolean;
}

export interface PlateStageApi {
  registerPlate: (
    id: string,
    elements: PlateElements,
    descriptor: PlateDescriptor,
  ) => () => void;
  registerLeader: (
    id: string,
    line: SVGLineElement,
    dot: SVGCircleElement,
    descriptor: LeaderDescriptor,
  ) => () => void;
  /**
   * Registers something on screen that the scene labels must keep clear of,
   * such as a phone caption or a 3D heading. `getRect` gives its screen box,
   * or `null` while it is hidden.
   */
  registerLabelObstacle: (id: string, getRect: () => ScreenRect | null) => () => void;
  /** The screen boxes of the active Plates and of every registered obstacle, this frame. */
  labelObstacles: () => ScreenRect[];
  /** Where the Plate `id` shows on screen this frame, or `null` while it is hidden. */
  plateScreenRect: (id: string) => ScreenRect | null;
  /**
   * Syncs in-place CSS3D Plates and mobile leader lines from the live Three.js
   * camera. With `flat`, the Plates face the screen with no 3D tilt: a plain 2D
   * move and scale at their projected anchor, the cheapest quality step.
   */
  projectFrame: (
    camera: PerspectiveCamera,
    size: { width: number; height: number },
    flat?: boolean,
  ) => void;
}

const PlateStageContext = createContext<PlateStageApi | null>(null);

export function usePlateStage() {
  return useContext(PlateStageContext);
}

/**
 * Coordinates CSS3D Plate transforms and SVG mobile leader-line projection
 * (driven each frame by `PlateProjector` inside the scene) without portaling any DOM outside its semantic `<section>` container, so
 * every Plate remains in exact HTML reading order from SSR onward.
 */
export function PlateStageProvider({ children }: { children: React.ReactNode }) {
  const platesRef = useRef<Map<string, PlateEntry>>(new Map());
  const leadersRef = useRef<Map<string, LeaderEntry>>(new Map());
  const obstaclesRef = useRef<Map<string, () => ScreenRect | null>>(new Map());

  const api = useMemo<PlateStageApi>(() => {
    const camForward = new Vector3();
    const worldMatrix = new Matrix4();
    const posVec = new Vector3();
    const quat = new Quaternion();
    const oneScale = new Vector3(1, 1, 1);
    const projected = new Vector3();

    return {
      registerPlate: (id, elements, descriptor) => {
        const entry: PlateEntry = {
          elements,
          descriptor,
          size: { width: elements.box.offsetWidth, height: elements.box.offsetHeight },
          screenRect: null,
          isObstacle: false,
        };
        // The untransformed box size, kept current without a layout read every frame.
        const observer = new ResizeObserver(([observed]) => {
          const [box] = observed.borderBoxSize;
          if (box) entry.size = { width: box.inlineSize, height: box.blockSize };
        });
        observer.observe(elements.box);
        platesRef.current.set(id, entry);
        return () => {
          observer.disconnect();
          platesRef.current.delete(id);
        };
      },
      registerLeader: (id, line, dot, descriptor) => {
        leadersRef.current.set(id, { line, dot, descriptor });
        return () => {
          leadersRef.current.delete(id);
        };
      },
      registerLabelObstacle: (id, getRect) => {
        obstaclesRef.current.set(id, getRect);
        return () => {
          obstaclesRef.current.delete(id);
        };
      },
      plateScreenRect: (id) => platesRef.current.get(id)?.screenRect ?? null,
      labelObstacles: () => {
        const rects: ScreenRect[] = [];
        for (const { screenRect, isObstacle } of platesRef.current.values()) {
          if (isObstacle && screenRect) rects.push(screenRect);
        }
        for (const getRect of obstaclesRef.current.values()) {
          const rect = getRect();
          if (rect) rects.push(rect);
        }
        return rects;
      },
      projectFrame: (camera, size, flat = false) => {
        camera.updateMatrixWorld();
        camera.getWorldDirection(camForward);
        const camPos: Vec3 = [camera.position.x, camera.position.y, camera.position.z];
        const camFwd: Vec3 = [camForward.x, camForward.y, camForward.z];

        const halfW = size.width / 2;
        const halfH = size.height / 2;
        const fovPx = camera.projectionMatrix.elements[5] * halfH;
        const perspective = `${fovPx.toFixed(2)}px`;
        const widthPx = `${size.width}px`;
        const heightPx = `${size.height}px`;
        const camTransform = `translateZ(${perspective}) ${cameraCssMatrix(
          camera.matrixWorldInverse,
        )} translate(${halfW.toFixed(2)}px, ${halfH.toFixed(2)}px)`;

        for (const entry of platesRef.current.values()) {
          const { elements, descriptor } = entry;
          const { stage, cameraLayer, box } = elements;
          entry.screenRect = null;
          entry.isObstacle = false;
          const { opacity, faceWeight } = descriptor.getState();
          const align = descriptor.align ?? "center";
          const fit = plateFitScale(size.height, descriptor.fitHeight);
          const inFront = isInFrontOfCamera(
            descriptor.anchor,
            camPos,
            camFwd,
            Math.max(descriptor.holdDistance * 0.08, 0.05),
          );

          if (!inFront || opacity <= 0.005) {
            box.style.opacity = "0";
            box.style.pointerEvents = "none";
            continue;
          }

          box.style.opacity = opacity.toFixed(3);
          box.style.pointerEvents = opacity > 0.25 ? "auto" : "none";
          entry.isObstacle = opacity > LABEL_OBSTACLE_MIN_OPACITY;

          if (flat) {
            const depth = dot(sub(descriptor.anchor, camPos), camFwd);
            const target = canvasPixels(projected.set(...descriptor.anchor).project(camera), size);
            stage.style.perspective = "none";
            cameraLayer.style.transform = "none";
            const scale = (descriptor.holdDistance / depth) * fit;
            box.style.transform = `translate(${target.x.toFixed(2)}px, ${target.y.toFixed(2)}px) ${PLATE_ALIGN_TRANSLATE[align]} scale(${scale.toFixed(4)})`;
            entry.screenRect = anchoredRect(target, entry.size.width, entry.size.height, scale, align);
            continue;
          }

          stage.style.perspective = perspective;
          cameraLayer.style.width = widthPx;
          cameraLayer.style.height = heightPx;
          cameraLayer.style.transform = camTransform;

          plateBasis(descriptor.restQuaternion, camera.quaternion, faceWeight, quat);
          posVec.set(...descriptor.anchor);
          worldMatrix.compose(posVec, quat, oneScale);
          const worldPerPx = plateWorldScale(descriptor.holdDistance, camera.fov, size.height) * fit;

          box.style.transform = objectCssMatrix(worldMatrix, worldPerPx, align);
          // The box is drawn on its anchor as `align` says, each CSS pixel `worldPerPx` scene units.
          const halfWidth = (entry.size.width * worldPerPx) / 2;
          const height = entry.size.height * worldPerPx;
          const top = align === "top" ? 0 : height / 2;
          entry.screenRect = projectedPlaneRect(
            worldMatrix,
            { left: -halfWidth, right: halfWidth, bottom: top - height, top },
            camera,
            size,
          );
        }

        for (const entry of leadersRef.current.values()) {
          const { line, dot, descriptor } = entry;
          const opacity = descriptor.getOpacity();
          if (opacity <= 0.005) {
            line.style.opacity = "0";
            dot.style.opacity = "0";
            continue;
          }
          const marked = descriptor.globe
            ? visibleGlobePoint(descriptor.anchor, descriptor.globe, camPos)
            : { point: descriptor.anchor, onFarSide: false };
          projected.set(...marked.point).project(camera);
          if (projected.z >= 1) {
            line.style.opacity = "0";
            dot.style.opacity = "0";
            continue;
          }
          const target = canvasPixels(projected, size);
          const origin = descriptor.getOrigin(size, target);
          if (!origin) {
            line.style.opacity = "0";
            dot.style.opacity = "0";
            continue;
          }
          // When the point is around the far side of a globe, draw a dashed line to an open ring on the horizon.
          if (entry.onFarSide !== marked.onFarSide) {
            entry.onFarSide = marked.onFarSide;
            if (marked.onFarSide) {
              line.setAttribute("stroke-dasharray", "3 3");
              dot.setAttribute("r", "3");
              dot.setAttribute("fill", "none");
              dot.setAttribute("stroke", "var(--accent)");
              dot.setAttribute("stroke-width", "1.2");
            } else {
              line.removeAttribute("stroke-dasharray");
              dot.setAttribute("r", "2.5");
              dot.setAttribute("fill", "var(--accent)");
              dot.removeAttribute("stroke");
              dot.removeAttribute("stroke-width");
            }
          }
          const dx = target.x - origin.x;
          const dy = target.y - origin.y;
          const dist = Math.hypot(dx, dy);
          const endInset = marked.onFarSide && dist > 3 ? 3 : 0;
          const endX = endInset ? target.x - (dx / dist) * endInset : target.x;
          const endY = endInset ? target.y - (dy / dist) * endInset : target.y;
          line.setAttribute("x1", origin.x.toFixed(1));
          line.setAttribute("y1", origin.y.toFixed(1));
          line.setAttribute("x2", endX.toFixed(1));
          line.setAttribute("y2", endY.toFixed(1));
          line.style.opacity = opacity.toFixed(3);
          dot.setAttribute("cx", target.x.toFixed(1));
          dot.setAttribute("cy", target.y.toFixed(1));
          dot.style.opacity = opacity.toFixed(3);
        }
      },
    };
  }, []);

  return <PlateStageContext.Provider value={api}>{children}</PlateStageContext.Provider>;
}

export type PlateBacking = "glow" | "framed" | "haze";

const GLOW_TEXT_SHADOW = "[text-shadow:0_2px_18px_rgb(5_6_12/0.95),0_0_8px_rgb(5_6_12/0.9)]";

const BACKING_CLASS: Record<PlateBacking, string> = {
  glow: GLOW_TEXT_SHADOW,
  framed: "relative border border-hairline bg-background/55 px-6 py-5 backdrop-blur-[2px]",
  haze: cn("relative isolate px-6 py-5", GLOW_TEXT_SHADOW),
};

export interface PlateProps {
  id: string;
  /** The Journey stop the Plate belongs to: keyboard focus on it flies the camera there. */
  stop: JourneyStopId;
  /** 3D anchor and resting pose, or `null` before the live scene layout is ready. */
  projection: PlateProjection | null;
  /** Frame-by-frame opacity and facing weight (`0` = resting, `1` = facing visitor). */
  getState: () => { opacity: number; faceWeight: number };
  /**
   * "glow" for short text (soft dark glow only), "framed" for long text
   * (faint hairline-framed backing with corner ticks), "haze" for long text
   * that floats in the sky (a dark radial haze that fades out at its edges).
   */
  backing: PlateBacking;
  /** Hides the Plate from assistive technology when another representation is active (the HTML Hero before the scene is ready). */
  ariaHidden?: boolean;
  /** Prevents keyboard focus when another representation is active (e.g. pre-WebGL Hero). */
  inert?: boolean;
  /** Marks the outer framed box (including its padding) as an intro plate so 3D sky picking ignores it. */
  isIntroPlate?: boolean;
  /** Which point of the Plate sits on its anchor: its center (default), or the middle of its top edge. */
  align?: PlateAlign;
  /** On a screen shorter than this many CSS pixels, the Plate shrinks with the screen. */
  fitHeight?: number;
  /** True for the Hero Plate: the Arrival hides it during the descent (see `globals.css`). */
  arrivalChrome?: boolean;
  /**
   * The whole "framed" Plate is one link or button: the frame brightens and
   * its corner ticks grow on hover and keyboard focus.
   */
  interactive?: boolean;
  /**
   * A line from the Plate to its object, such as Manila on the Earth: it
   * leaves the side of the Plate that faces the object and ends in a dot.
   */
  leader?: PlateLeader;
  className?: string;
  children: React.ReactNode;
}

/** The object a Plate's leader line points to. See `LeaderDescriptor`. */
export interface PlateLeader {
  anchor: Vec3;
  globe?: Globe;
}

/** The gap, in CSS pixels, between a Plate's edge and the start of its leader line. */
const PLATE_LEADER_GAP_PX = 12;

/**
 * Places an HTML block on a 3D plane in the scene next to its object, rendered
 * in place inside its owning `<section>` so HTML reading order and SSR
 * completeness are always preserved.
 */
export function Plate({
  id,
  stop,
  projection,
  getState,
  backing,
  ariaHidden = false,
  inert = false,
  isIntroPlate = false,
  align = "center",
  fitHeight,
  arrivalChrome = false,
  interactive = false,
  leader,
  className,
  children,
}: PlateProps) {
  const stage = usePlateStage();
  const stageRef = useRef<HTMLDivElement>(null);
  const cameraLayerRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const latestState = useRef(getState);

  useLayoutEffect(() => {
    latestState.current = getState;
  });

  const anchor = projection?.anchor;
  const restQuaternion = projection?.restQuaternion;
  const holdDistance = projection?.holdDistance;

  useEffect(() => {
    const stageEl = stageRef.current;
    const cameraLayerEl = cameraLayerRef.current;
    const boxEl = boxRef.current;
    if (!stage || !stageEl || !cameraLayerEl || !boxEl || !anchor || !restQuaternion || holdDistance === undefined) {
      if (boxEl) {
        boxEl.style.opacity = "0";
        boxEl.style.pointerEvents = "none";
      }
      return;
    }
    return stage.registerPlate(
      id,
      { stage: stageEl, cameraLayer: cameraLayerEl, box: boxEl },
      {
        id,
        anchor,
        restQuaternion,
        holdDistance,
        align,
        fitHeight,
        getState: () => latestState.current(),
      },
    );
  }, [stage, id, anchor, restQuaternion, holdDistance, align, fitHeight]);

  const lineRef = useRef<SVGLineElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const leaderAnchor = leader?.anchor;
  const leaderGlobe = leader?.globe;
  useEffect(() => {
    if (!stage || !anchor || !leaderAnchor || !lineRef.current || !dotRef.current) return;
    const leaderId = `plate-${id}`;
    return stage.registerLeader(leaderId, lineRef.current, dotRef.current, {
      id: leaderId,
      anchor: leaderAnchor,
      globe: leaderGlobe,
      getOpacity: () => latestState.current().opacity,
      getOrigin: (_size, target) => {
        const rect = stage.plateScreenRect(id);
        return rect && leaderOrigin(rect, target, PLATE_LEADER_GAP_PX);
      },
    });
  }, [stage, id, anchor, leaderAnchor, leaderGlobe]);

  return (
    <>
      {leader && <LeaderLine lineRef={lineRef} dotRef={dotRef} />}
      <div
        ref={stageRef}
        {...{ [JOURNEY_STOP_ATTRIBUTE]: stop }}
        data-arrival-chrome={arrivalChrome ? "" : undefined}
        aria-hidden={ariaHidden || undefined}
        inert={inert || undefined}
        // `clip`, not `hidden`: a clipped box is no scroll container, so focus on a
        // control in the Plate never scrolls the stage out of line with the camera.
        className="pointer-events-none fixed inset-0 z-20 overflow-clip"
      >
        <div
          ref={cameraLayerRef}
          className="pointer-events-none absolute inset-0"
          style={{ transformStyle: "preserve-3d" }}
        >
          <div
            ref={boxRef}
            className="pointer-events-none absolute left-0 top-0 opacity-0 will-change-transform"
            style={{ backfaceVisibility: "hidden", transformOrigin: PLATE_TRANSFORM_ORIGIN[align] }}
          >
            <div
              data-intro-plate={isIntroPlate ? "true" : undefined}
              className={cn(
                BACKING_CLASS[backing],
                interactive &&
                  "group/frame transition-colors duration-500 hover:border-tick has-[:focus-visible]:border-tick",
                className,
              )}
            >
              {backing === "framed" && <FrameCorners interactive={interactive} />}
              {backing === "haze" && <PlateHaze />}
              {children}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/** A leader line and the dot at its object, drawn over the scene. Register them with `registerLeader`. */
export function LeaderLine({
  lineRef,
  dotRef,
  arrivalChrome = false,
}: {
  lineRef: React.RefObject<SVGLineElement | null>;
  dotRef: React.RefObject<SVGCircleElement | null>;
  /** True for the Hero caption's line: the Arrival hides it with the caption (see `globals.css`). */
  arrivalChrome?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      data-arrival-chrome={arrivalChrome ? "" : undefined}
      className="pointer-events-none fixed inset-0 z-20 h-full w-full overflow-visible"
    >
      <line ref={lineRef} stroke="var(--tick)" strokeWidth="1" strokeOpacity="0.65" style={{ opacity: 0 }} />
      <circle ref={dotRef} r="2.5" fill="var(--accent)" style={{ opacity: 0 }} />
    </svg>
  );
}

/**
 * The dark haze behind a "haze" Plate: it reaches past the text and fades to
 * transparent, so the Plate has no visible edge against the sky.
 */
function PlateHaze() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -inset-x-28 -inset-y-24 -z-10 bg-[radial-gradient(closest-side,rgb(5_6_12/0.82),rgb(5_6_12/0.72)_50%,rgb(5_6_12/0.35)_78%,transparent)]"
    />
  );
}

"use client";

import type React from "react";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useFrame } from "@react-three/fiber";
import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from "three";
import {
  cameraCssMatrix,
  isInFrontOfCamera,
  objectCssMatrix,
  plateBasis,
  plateWorldScale,
} from "@/lib/journey/plate";
import { canvasPixels } from "@/components/organisms/scene/labels";
import { cn } from "@/lib/utils";
import { FrameCorners } from "@/components/atoms/frame";
import type { Vec3 } from "@/lib/sky/vector";

/** Descriptor for one 3D HTML Plate projected into the scene. */
export interface PlateDescriptor {
  id: string;
  /** Anchor point in 3D scene coordinates. */
  anchor: Vec3;
  /** Resting orientation of the Plate in the scene (during a Flight). */
  restQuaternion: Quaternion;
  /** Reference distance at the Plate's Hold where 1 CSS px = 1 screen px. */
  holdDistance: number;
  /** Returns live opacity (`0..1`) and face-camera weight (`0..1`) every frame. */
  getState: () => { opacity: number; faceWeight: number };
}

/** Descriptor for one mobile leader line from the bottom caption area to a 3D object. */
export interface LeaderDescriptor {
  id: string;
  /** 3D point of the object (e.g. horizon mark or Sun). */
  anchor: Vec3;
  /** Returns live opacity (`0..1`) every frame. */
  getOpacity: () => number;
  /** Returns the screen-space origin `[x, y]` of the leader line at the bottom caption edge. */
  getOrigin: (size: { width: number; height: number }) => { x: number; y: number };
}

interface PlateEntry {
  element: HTMLDivElement;
  descriptor: PlateDescriptor;
}

interface LeaderEntry {
  line: SVGLineElement;
  dot: SVGCircleElement;
  descriptor: LeaderDescriptor;
}

export interface PlateStageApi {
  /** DOM element into which 3D Plates are portaled (`transform-style: preserve-3d`). */
  portalTarget: HTMLDivElement | null;
  registerPlate: (id: string, element: HTMLDivElement, descriptor: PlateDescriptor) => () => void;
  registerLeader: (
    id: string,
    line: SVGLineElement,
    dot: SVGCircleElement,
    descriptor: LeaderDescriptor,
  ) => () => void;
  /** Syncs CSS3D Plates and mobile leader lines from the live Three.js camera. */
  projectFrame: (
    camera: PerspectiveCamera,
    size: { width: number; height: number },
    flatPlates: boolean,
  ) => void;
}

const PlateStageContext = createContext<PlateStageApi | null>(null);

export function usePlateStage() {
  return useContext(PlateStageContext);
}

/**
 * Provides the shared CSS3D stage (`perspective` + `preserve-3d` camera layer)
 * and SVG mobile leader-line projection, keeping all Plates inside the main
 * React tree (so Journey, Lenis, and Radix Dialog contexts work natively).
 */
export function PlateStageProvider({ children }: { children: React.ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const cameraLayerRef = useRef<HTMLDivElement>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLDivElement | null>(null);
  const platesRef = useRef<Map<string, PlateEntry>>(new Map());
  const leadersRef = useRef<Map<string, LeaderEntry>>(new Map());

  const api = useMemo<PlateStageApi>(() => {
    const camForward = new Vector3();
    const worldMatrix = new Matrix4();
    const posVec = new Vector3();
    const quat = new Quaternion();
    const oneScale = new Vector3(1, 1, 1);
    const projected = new Vector3();

    return {
      portalTarget,
      registerPlate: (id, element, descriptor) => {
        platesRef.current.set(id, { element, descriptor });
        return () => {
          platesRef.current.delete(id);
        };
      },
      registerLeader: (id, line, dot, descriptor) => {
        leadersRef.current.set(id, { line, dot, descriptor });
        return () => {
          leadersRef.current.delete(id);
        };
      },
      projectFrame: (camera, size, flatPlates) => {
        const stageEl = stageRef.current;
        const camEl = cameraLayerRef.current;

        camera.updateMatrixWorld();
        camera.getWorldDirection(camForward);
        const camPos: Vec3 = [camera.position.x, camera.position.y, camera.position.z];
        const camFwd: Vec3 = [camForward.x, camForward.y, camForward.z];

        const halfW = size.width / 2;
        const halfH = size.height / 2;
        const fovPx = camera.projectionMatrix.elements[5] * halfH;

        if (stageEl && camEl) {
          stageEl.style.perspective = `${fovPx.toFixed(2)}px`;
          camEl.style.width = `${size.width}px`;
          camEl.style.height = `${size.height}px`;
          camEl.style.transform = `translateZ(${fovPx.toFixed(2)}px) ${cameraCssMatrix(
            camera.matrixWorldInverse,
          )} translate(${halfW.toFixed(2)}px, ${halfH.toFixed(2)}px)`;
        }

        for (const { element, descriptor } of platesRef.current.values()) {
          const { opacity, faceWeight } = descriptor.getState();
          const inFront = isInFrontOfCamera(
            descriptor.anchor,
            camPos,
            camFwd,
            Math.max(descriptor.holdDistance * 0.08, 0.05),
          );

          if (!inFront || opacity <= 0.005) {
            element.style.visibility = "hidden";
            element.style.opacity = "0";
            element.style.pointerEvents = "none";
            continue;
          }

          const effectiveFace = flatPlates ? 1 : faceWeight;
          plateBasis(descriptor.restQuaternion, camera.quaternion, effectiveFace, quat);
          posVec.set(...descriptor.anchor);
          worldMatrix.compose(posVec, quat, oneScale);
          const worldPerPx = plateWorldScale(descriptor.holdDistance, camera.fov, size.height);

          element.style.visibility = "visible";
          element.style.opacity = opacity.toFixed(3);
          element.style.pointerEvents = opacity > 0.25 ? "auto" : "none";
          element.style.transform = objectCssMatrix(worldMatrix, worldPerPx);
        }

        for (const { line, dot, descriptor } of leadersRef.current.values()) {
          const opacity = descriptor.getOpacity();
          if (opacity <= 0.005) {
            line.style.opacity = "0";
            dot.style.opacity = "0";
            continue;
          }
          projected.set(...descriptor.anchor).project(camera);
          if (projected.z >= 1) {
            line.style.opacity = "0";
            dot.style.opacity = "0";
            continue;
          }
          const target = canvasPixels(projected, size);
          const origin = descriptor.getOrigin(size);
          line.setAttribute("x1", origin.x.toFixed(1));
          line.setAttribute("y1", origin.y.toFixed(1));
          line.setAttribute("x2", target.x.toFixed(1));
          line.setAttribute("y2", target.y.toFixed(1));
          line.style.opacity = opacity.toFixed(3);
          dot.setAttribute("cx", target.x.toFixed(1));
          dot.setAttribute("cy", target.y.toFixed(1));
          dot.style.opacity = opacity.toFixed(3);
        }
      },
    };
  }, [portalTarget]);

  return (
    <PlateStageContext.Provider value={api}>
      {children}
      {/* CSS3D Plate layer: sits above Canvas (z-0) and empty Journey spacer, below nav/rail/dialogs. */}
      <div
        ref={stageRef}
        className="pointer-events-none fixed inset-0 z-20 overflow-hidden"
        aria-hidden="false"
      >
        <div
          ref={(el) => {
            cameraLayerRef.current = el;
            setPortalTarget(el);
          }}
          className="pointer-events-none absolute inset-0"
          style={{ transformStyle: "preserve-3d" }}
        />
      </div>
    </PlateStageContext.Provider>
  );
}

/**
 * Updates CSS3D Plate transforms and mobile SVG leader lines every animation
 * frame from the live Three.js camera. Place inside `<Canvas>`.
 */
export function PlateProjector({ flatPlates = false }: { flatPlates?: boolean }) {
  const stage = usePlateStage();

  useFrame(({ camera, size }) => {
    stage?.projectFrame(camera as PerspectiveCamera, size, flatPlates);
  });

  return null;
}

export interface PlateProps {
  id: string;
  /** World coordinates where the Plate sits in the 3D scene. */
  anchor: Vec3;
  /** Resting orientation in the scene (during a Flight). */
  restQuaternion: Quaternion;
  /** Reference distance at Hold where CSS pixels map 1:1 to screen pixels. */
  holdDistance: number;
  /** Frame-by-frame opacity and facing weight (`0` = resting, `1` = facing visitor). */
  getState: () => { opacity: number; faceWeight: number };
  /**
   * "glow" for short text (soft dark glow only), "framed" for long text
   * (faint hairline-framed backing with corner ticks).
   */
  backing: "glow" | "framed";
  className?: string;
  children: React.ReactNode;
}

/**
 * Places an HTML block on a 3D plane in the scene next to its object.
 * During a Flight it tilts, shrinks with distance, and passes by; at its Hold
 * it turns smoothly to face the visitor.
 */
export function Plate({
  id,
  anchor,
  restQuaternion,
  holdDistance,
  getState,
  backing,
  className,
  children,
}: PlateProps) {
  const stage = usePlateStage();
  const boxRef = useRef<HTMLDivElement>(null);
  const latestState = useRef(getState);

  useLayoutEffect(() => {
    latestState.current = getState;
  });

  useEffect(() => {
    const el = boxRef.current;
    if (!stage || !el) return;
    return stage.registerPlate(id, el, {
      id,
      anchor,
      restQuaternion,
      holdDistance,
      getState: () => latestState.current(),
    });
  }, [stage, id, anchor, restQuaternion, holdDistance]);

  if (!stage?.portalTarget) return null;

  return createPortal(
    <div
      ref={boxRef}
      className="invisible absolute left-0 top-0 will-change-transform"
      style={{ backfaceVisibility: "hidden" }}
    >
      <div
        className={cn(
          backing === "framed"
            ? "relative border border-hairline bg-background/55 px-6 py-5 backdrop-blur-[2px]"
            : "[text-shadow:0_2px_18px_rgb(5_6_12/0.95),0_0_8px_rgb(5_6_12/0.9)]",
          className,
        )}
      >
        {backing === "framed" && <FrameCorners />}
        {children}
      </div>
    </div>,
    stage.portalTarget,
  );
}

"use client";

import { useEffect, useId, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, Group, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import { FontLoader, TextGeometry, type Font } from "three-stdlib";
import regularFontData from "@/data/fonts/instrument-serif-regular.json";
import italicFontData from "@/data/fonts/instrument-serif-italic.json";
import type { Vec3 } from "@/features/sky/lib/vector";
import { LABEL_OBSTACLE_MIN_OPACITY, usePlateStage } from "@/features/journey/scene/plate-stage";
import { projectedPlaneRect, type PlaneRect } from "@/features/journey/lib/label-obstacles";
import type { ScreenRect } from "@/features/journey/lib/label-overlap";

export interface HeadingRun {
  text: string;
  italic?: boolean;
}

export interface HeadingLine {
  runs: readonly HeadingRun[];
}

export interface Heading3DProps {
  /** Lines of regular and/or italic text to extrude in 3D. */
  lines: readonly HeadingLine[];
  /** World position of the heading center. */
  position: Vec3;
  /** World orientation (faces along +Z in its local frame). Optional if `faceCamera` is true. */
  quaternion?: Quaternion;
  /** When true, turns gently to face the camera while keeping `up` aligned. */
  faceCamera?: boolean;
  /** World-unit cap height of one line on desktop. */
  size: number;
  /** Maximum fraction of viewport width the heading may occupy (prevents clipping on narrow screens). */
  maxViewportWidthFraction?: number;
  /** Returns opacity `0..1` every frame without causing React re-renders. */
  getOpacity: () => number;
}

/** The bundled Instrument Serif fonts, parsed once per module load (client-only). */
let cachedFonts: { regular: Font; italic: Font } | null = null;
export function getHeadingFonts() {
  if (!cachedFonts) {
    const loader = new FontLoader();
    cachedFonts = {
      regular: loader.parse(regularFontData as unknown as Parameters<FontLoader["parse"]>[0]),
      italic: loader.parse(italicFontData as unknown as Parameters<FontLoader["parse"]>[0]),
    };
  }
  return cachedFonts;
}

interface BuiltPiece {
  geometry: TextGeometry;
  x: number;
  y: number;
}

/**
 * True 3D extruded heading in the "Star chart" display typeface (Instrument
 * Serif), with depth and subtle HDR bloom on the front faces. The same text
 * must stay in the HTML as visually hidden (`sr-only`) in reading order.
 */
export function Heading3D({
  lines,
  position,
  quaternion,
  faceCamera = false,
  size,
  maxViewportWidthFraction = 0.84,
  getOpacity,
}: Heading3DProps) {
  const groupRef = useRef<Group>(null);
  const { camera } = useThree();
  const worldPos = useMemo(() => new Vector3(...position), [position]);

  const { pieces, totalWidth, bounds } = useMemo(() => {
    const { regular, italic } = getHeadingFonts();
    const depth = size * 0.14;
    const bevelThickness = size * 0.022;
    const bevelSize = size * 0.012;
    const spaceWidth = size * 0.24;
    const lineHeight = size * 1.18;

    const lineLayouts: { pieces: { geometry: TextGeometry; width: number; minX: number }[]; width: number }[] = [];

    for (const line of lines) {
      const row: { geometry: TextGeometry; width: number; minX: number }[] = [];
      let rowWidth = 0;

      line.runs.forEach((run, runIndex) => {
        if (!run.text) return;
        const geometry = new TextGeometry(run.text, {
          font: run.italic ? italic : regular,
          size,
          height: depth,
          curveSegments: 6,
          bevelEnabled: true,
          bevelThickness,
          bevelSize,
        });
        geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        const width = box.max.x - box.min.x;
        if (runIndex > 0) rowWidth += spaceWidth;
        row.push({ geometry, width, minX: box.min.x });
        rowWidth += width;
      });

      lineLayouts.push({ pieces: row, width: rowWidth });
    }

    const built: BuiltPiece[] = [];
    const totalHeight = (lineLayouts.length - 1) * lineHeight;
    let widest = 0;

    lineLayouts.forEach((line, lineIndex) => {
      widest = Math.max(widest, line.width);
      let cursorX = -line.width / 2;
      const y = totalHeight / 2 - lineIndex * lineHeight - size * 0.32;
      line.pieces.forEach((piece, pieceIndex) => {
        if (pieceIndex > 0) cursorX += spaceWidth;
        built.push({
          geometry: piece.geometry,
          x: cursorX - piece.minX,
          y,
        });
        cursorX += piece.width;
      });
    });

    // The heading's box in its own plane, for the scene labels to keep clear of.
    const bounds: PlaneRect = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };
    for (const { geometry, x, y } of built) {
      const box = geometry.boundingBox!;
      bounds.left = Math.min(bounds.left, x + box.min.x);
      bounds.right = Math.max(bounds.right, x + box.max.x);
      bounds.bottom = Math.min(bounds.bottom, y + box.min.y);
      bounds.top = Math.max(bounds.top, y + box.max.y);
    }

    return { pieces: built, totalWidth: Math.max(widest, size), bounds };
  }, [lines, size]);

  // Where the heading shows on screen this frame, while it is active.
  const screenRect = useRef<ScreenRect | null>(null);
  const stage = usePlateStage();
  const obstacleId = useId();
  useEffect(() => {
    if (!stage) return;
    return stage.registerLabelObstacle(obstacleId, () => screenRect.current);
  }, [stage, obstacleId]);

  // Dual materials: group 0 = front/back faces (warm white >1.0 for subtle bloom),
  // group 1 = extruded sides/bevels (dimmer warm-amber tint so 3D depth reads clearly).
  const materials = useMemo(() => {
    const front = new MeshBasicMaterial({
      color: new Color(1.32, 1.28, 1.18),
      toneMapped: false,
      transparent: true,
      opacity: 1,
      depthWrite: true,
    });
    const side = new MeshBasicMaterial({
      color: new Color(0.46, 0.4, 0.32),
      toneMapped: false,
      transparent: true,
      opacity: 1,
      depthWrite: true,
    });
    return [front, side] as const;
  }, []);

  useEffect(() => {
    return () => {
      pieces.forEach((p) => p.geometry.dispose());
    };
  }, [pieces]);

  useEffect(() => {
    return () => {
      materials[0].dispose();
      materials[1].dispose();
    };
  }, [materials]);

  useFrame(({ size: viewport }) => {
    const group = groupRef.current;
    if (!group) return;
    const opacity = Math.min(Math.max(getOpacity(), 0), 1);
    group.visible = opacity > 0.005;
    screenRect.current = null;
    if (!group.visible) return;

    group.traverse((child) => {
      if (child instanceof Mesh && Array.isArray(child.material)) {
        for (const mat of child.material) {
          mat.opacity = opacity;
        }
      }
    });

    if (faceCamera) {
      group.quaternion.copy(camera.quaternion);
    } else if (quaternion) {
      group.quaternion.copy(quaternion);
    }

    // Fit cleanly inside narrow viewports (e.g. 390x844 phones) without ever clipping horizontally.
    const dist = Math.max(camera.position.distanceTo(worldPos), 0.1);
    const vFovRad = ("fov" in camera ? (camera.fov as number) : 60) * (Math.PI / 180);
    const aspect = viewport.width / Math.max(viewport.height, 1);
    const frustumWidth = 2 * dist * Math.tan(vFovRad / 2) * aspect;
    const maxWorldWidth = frustumWidth * maxViewportWidthFraction;
    const fitScale = Math.min(1, maxWorldWidth / totalWidth);
    group.scale.setScalar(fitScale);

    if (opacity > LABEL_OBSTACLE_MIN_OPACITY && pieces.length > 0) {
      group.updateMatrixWorld();
      screenRect.current = projectedPlaneRect(group.matrixWorld, bounds, camera, viewport);
    }
  });

  return (
    <group ref={groupRef} position={position} renderOrder={7}>
      {pieces.map((piece, i) => (
        <mesh
          key={i}
          geometry={piece.geometry}
          material={materials as unknown as MeshBasicMaterial[]}
          position={[piece.x, piece.y, 0]}
        />
      ))}
    </group>
  );
}

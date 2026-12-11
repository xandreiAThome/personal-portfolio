"use client";

import { useFrame } from "@react-three/fiber";
import type { PerspectiveCamera } from "three";
import { usePlateStage } from "@/components/organisms/scene/plate-stage";

/**
 * Updates CSS3D Plate transforms and mobile SVG leader lines every animation
 * frame from the live Three.js camera. Place inside `<Canvas>`.
 */
export function PlateProjector({ flat = false }: { flat?: boolean }) {
  const stage = usePlateStage();

  useFrame(({ camera, size }) => {
    stage?.projectFrame(camera as PerspectiveCamera, size, flat);
  });

  return null;
}

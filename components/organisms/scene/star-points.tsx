"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AdditiveBlending, PerspectiveCamera, type Points, type ShaderMaterial } from "three";
import type { Vec3 } from "@/lib/sky/vector";

const vertexShader = /* glsl */ `
  attribute float size;
  attribute vec3 color;
  uniform float uPixelRatio;
  uniform float uWorldScale;
  varying vec3 vColor;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    // uWorldScale > 0: size is in scene units, so points shrink with distance.
    // uWorldScale = 0: size is in CSS pixels.
    float pixels = uWorldScale > 0.0 ? size * uWorldScale / -mvPosition.z : size;
    gl_PointSize = max(pixels * uPixelRatio, 1.0);
    vColor = color;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    // A solid core with a soft halo.
    float core = 1.0 - smoothstep(0.3, 0.7, d);
    float halo = (1.0 - d) * (1.0 - d) * 0.6;
    float alpha = min(core + halo, 1.0);
    gl_FragColor = vec4(vColor, alpha * uOpacity);
  }
`;

/** One point of `StarPoints`. */
export interface StarPoint {
  position: Vec3;
  /** Linear RGB. Values above 1 glow under the bloom. */
  color: Vec3;
  /** In CSS pixels, or in scene units if `worldSized`. */
  size: number;
}

/** The vertex buffers of `StarPoints`: three numbers per point for positions and colors, one for sizes. */
export interface StarPointData {
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
}

/** Packs points into the vertex buffers of `StarPoints`. */
export function starPointData(points: readonly StarPoint[]): StarPointData {
  const positions = new Float32Array(points.length * 3);
  const colors = new Float32Array(points.length * 3);
  const sizes = new Float32Array(points.length);
  points.forEach(({ position, color, size }, i) => {
    positions.set(position, i * 3);
    colors.set(color, i * 3);
    sizes[i] = size;
  });
  return { positions, colors, sizes };
}

interface StarPointsProps {
  points: StarPointData;
  /** If true, the sizes are in scene units. If false, in CSS pixels. */
  worldSized?: boolean;
  renderOrder?: number;
}

/**
 * Round, glowing points with their own color and size, such as stars. The
 * opacity follows the `opacity` of the material, so `FadeGroup` can fade them.
 */
export function StarPoints({ points: data, worldSized = false, renderOrder }: StarPointsProps) {
  const { positions, colors, sizes } = data;
  const gl = useThree((state) => state.gl);
  const points = useRef<Points>(null);
  const uniforms = useMemo(
    () => ({
      uPixelRatio: { value: 1 },
      uWorldScale: { value: 0 },
      uOpacity: { value: 1 },
    }),
    [],
  );

  useFrame(({ camera, size }) => {
    const material = points.current?.material as ShaderMaterial | undefined;
    if (!material) return;
    const { uPixelRatio, uWorldScale, uOpacity } = material.uniforms;
    uPixelRatio.value = gl.getPixelRatio();
    uOpacity.value = material.opacity;
    if (worldSized && camera instanceof PerspectiveCamera) {
      // Pixels per scene unit at distance 1.
      uWorldScale.value = size.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    }
  });

  return (
    <points ref={points} renderOrder={renderOrder} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
        <bufferAttribute attach="attributes-size" args={[sizes, 1]} />
      </bufferGeometry>
      <shaderMaterial
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
}

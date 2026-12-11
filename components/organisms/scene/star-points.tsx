"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AdditiveBlending, type Camera, PerspectiveCamera, type Points, type ShaderMaterial, Vector3 } from "three";
import type { Vec3 } from "@/lib/sky/vector";

const vertexShader = /* glsl */ `
  attribute float size;
  attribute vec3 color;
  uniform float uPixelRatio;
  uniform float uWorldScale;
  uniform float uTime;
  uniform float uTwinkle;
  uniform vec3 uUp;
  varying vec3 vColor;
  // A random number from 0 to 1 for each input.
  float hash(float v) {
    return fract(sin(v * 12.9898) * 43758.5453);
  }
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    // uWorldScale > 0: size is in scene units, so points shrink with distance.
    // uWorldScale = 0: size is in CSS pixels.
    float pixels = uWorldScale > 0.0 ? size * uWorldScale / -mvPosition.z : size;
    vColor = color;
    if (uTwinkle > 0.0) {
      // Each star gets its own random numbers from its direction.
      vec3 dir = normalize(position);
      float seed = hash(dot(dir, vec3(127.1, 311.7, 74.7)));
      // A star twinkles in short events at random moments, as real stars do,
      // and stays still between them. Time splits into slots of 4 to 8 seconds,
      // different for each star. A slot holds one event or none.
      float slotLength = 4.0 + hash(seed * 13.7) * 4.0;
      float starTime = uTime + seed * 97.0;
      float slot = floor(starTime / slotLength);
      float inSlot = starTime - slot * slotLength;
      // About one slot in four holds an event, so about 3% of the stars twinkle at any moment.
      float hasEvent = step(hash(seed * 17.3 + slot * 0.731), 0.25);
      float duration = 0.35 + hash(seed * 29.1 + slot * 1.113) * 0.65;
      float start = hash(seed * 41.9 + slot * 0.577) * (slotLength - duration);
      float x = clamp((inSlot - start) / duration, 0.0, 1.0);
      // A quick rise and fall, and each event has its own strength.
      float envelope = hasEvent * sin(3.14159265 * x) * (0.55 + 0.45 * hash(seed * 53.3 + slot * 0.917));
      // Inside an event the light flickers fast and unevenly. From -1 to 1.
      float speed = 10.0 + hash(seed * 67.1) * 8.0;
      float phase = seed * 6.2831853;
      float n = 0.6 * sin(uTime * speed + phase) + 0.4 * sin(uTime * speed * 2.31 + phase * 3.7);
      // Light from low stars crosses more air, so they twinkle more than stars overhead.
      float air = mix(1.0, 0.7, clamp(dot(dir, uUp), 0.0, 1.0));
      float amount = uTwinkle * air * envelope;
      // Dips, plus short bright glints at the peaks that the bloom picks up.
      float flicker = 1.0 + amount * (0.55 * n + 0.8 * pow(max(n, 0.0), 3.0));
      vColor *= max(flicker, 0.1);
      // The size changes too. The core of a bright star is already full white,
      // so only a change of size shows that it twinkles.
      pixels *= 1.0 + amount * (0.2 * n + 0.25 * pow(max(n, 0.0), 3.0));
    }
    gl_PointSize = max(pixels * uPixelRatio, 1.0);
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

/** How the points twinkle in one frame. */
export interface Twinkle {
  /** From 0 (no twinkle) to 1 (full twinkle). */
  strength: number;
  /** "Up" at the camera, as a unit vector, so low points twinkle more. Use `null` if there is no horizon. */
  up: Vector3 | null;
}

interface StarPointsProps {
  points: StarPointData;
  /** If true, the sizes are in scene units. If false, in CSS pixels. */
  worldSized?: boolean;
  renderOrder?: number;
  /**
   * Called once per frame to say how the points twinkle. Leave it out for
   * points that do not twinkle. The twinkle reads each point's local position
   * as its direction on the sky, so use it only in a group that follows the camera.
   */
  twinkle?: (camera: Camera) => Twinkle;
}

/**
 * Round, glowing points with their own color and size, such as stars. The
 * opacity follows the `opacity` of the material, so `FadeGroup` can fade them.
 */
export function StarPoints({ points: data, worldSized = false, renderOrder, twinkle }: StarPointsProps) {
  const { positions, colors, sizes } = data;
  const gl = useThree((state) => state.gl);
  const points = useRef<Points>(null);
  const uniforms = useMemo(
    () => ({
      uPixelRatio: { value: 1 },
      uWorldScale: { value: 0 },
      uOpacity: { value: 1 },
      uTime: { value: 0 },
      uTwinkle: { value: 0 },
      uUp: { value: new Vector3() },
    }),
    [],
  );

  useFrame(({ camera, size, clock }) => {
    const material = points.current?.material as ShaderMaterial | undefined;
    if (!material) return;
    const { uPixelRatio, uWorldScale, uOpacity, uTime, uTwinkle, uUp } = material.uniforms;
    uPixelRatio.value = gl.getPixelRatio();
    uOpacity.value = material.opacity;
    if (twinkle) {
      const { strength, up } = twinkle(camera);
      uTwinkle.value = strength;
      uTime.value = clock.elapsedTime;
      if (up) uUp.value.copy(up);
      else uUp.value.set(0, 0, 0);
    } else {
      uTwinkle.value = 0;
    }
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

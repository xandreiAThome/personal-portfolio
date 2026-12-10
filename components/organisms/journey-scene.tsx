"use client";

import { useMemo } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { cameraPose } from "@/lib/journey/progress";
import type { Vec3 } from "@/lib/journey/progress";
import { useJourney } from "@/components/organisms/journey-provider";

/**
 * The 3D scene behind the page. The camera flies between the Waypoints as the
 * visitor scrolls. This module touches WebGL, so load it only in the browser.
 */
export default function JourneyScene() {
  return (
    <Canvas
      camera={{ fov: 60, near: 0.1, far: 12000, position: [0, 0, 0] }}
      dpr={[1, 2]}
      gl={{ antialias: false, powerPreference: "high-performance" }}
    >
      <color attach="background" args={["#05060c"]} />
      <CameraRig />
      <PlaceholderObjects />
      <EffectComposer>
        <Bloom mipmapBlur luminanceThreshold={1} intensity={1.2} />
      </EffectComposer>
    </Canvas>
  );
}

/** Moves the camera to the pose for the current Journey progress, every frame. */
function CameraRig() {
  const { waypoints, progress } = useJourney();
  useFrame(({ camera }) => {
    if (waypoints.length === 0) return;
    const { position, target } = cameraPose(waypoints, progress.current);
    camera.position.set(...position);
    camera.lookAt(...target);
  });
  return null;
}

/**
 * One placeholder object at each Waypoint target. Ticket 04 replaces them with
 * the real sky.
 */
function PlaceholderObjects() {
  return (
    <>
      {/* Home: a dome of stars around the camera. */}
      <PointCloud center={[0, 0, 0]} count={2500} seed={1} shape="shell" radius={60} size={0.35} color={[1.6, 1.6, 1.8]} />
      {/* About: a glowing sun. */}
      <GlowSphere center={[120, 0, -200]} radius={6} color={[6, 3.6, 1.2]} />
      {/* Projects: a cluster of nearby stars. */}
      <PointCloud center={[-200, 60, -600]} count={40} seed={2} shape="ball" radius={60} size={3} color={[1.6, 1.9, 2.4]} />
      {/* Astrophotos: a nebula. */}
      <PointCloud center={[300, -100, -1400]} count={3000} seed={3} shape="ball" radius={130} size={3} color={[2.2, 0.6, 1.6]} />
      {/* Contact: a disk of stars for the Milky Way. */}
      <PointCloud center={[0, -400, -4000]} count={12000} seed={4} shape="disk" radius={1500} size={5} color={[0.8, 0.7, 1.1]} />
    </>
  );
}

function GlowSphere({ center, radius, color }: { center: Vec3; radius: number; color: Vec3 }) {
  return (
    <mesh position={center}>
      <sphereGeometry args={[radius, 48, 48]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>
  );
}

interface PointCloudProps {
  center: Vec3;
  count: number;
  /** Seeds the random spread, so every render draws the same points. */
  seed: number;
  shape: "shell" | "ball" | "disk";
  radius: number;
  size: number;
  color: Vec3;
}

function PointCloud({ center, count, seed, shape, radius, size, color }: PointCloudProps) {
  const positions = useMemo(() => {
    const random = seededRandom(seed);
    const array = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const [x, y, z] = pointIn(shape, radius, random);
      array.set([x, y, z], i * 3);
    }
    return array;
  }, [count, seed, shape, radius]);

  return (
    <points position={center}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color={color} size={size} sizeAttenuation toneMapped={false} />
    </points>
  );
}

function pointIn(shape: PointCloudProps["shape"], radius: number, random: () => number): Vec3 {
  if (shape === "disk") {
    // Two spiral arms, thicker near the center.
    const r = radius * Math.sqrt(random());
    const arm = random() < 0.5 ? 0 : Math.PI;
    const angle = arm + r / (radius / 5) + (random() - 0.5) * 0.9;
    const thickness = (random() - 0.5) * 60 * (1 - r / radius + 0.2);
    return [Math.cos(angle) * r, thickness, Math.sin(angle) * r];
  }
  // A random direction on the unit sphere.
  const u = random() * 2 - 1;
  const phi = random() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  const r = shape === "shell" ? radius : radius * Math.cbrt(random());
  return [s * Math.cos(phi) * r, u * r, s * Math.sin(phi) * r];
}

/** mulberry32: a small seeded random number generator. */
function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

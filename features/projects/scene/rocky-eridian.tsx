"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  IcosahedronGeometry,
  LineBasicMaterial,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Group,
} from "three";
import { canvasPixels } from "@/features/journey/lib/plate";
import type { SceneLayout } from "@/features/sky/lib/layout";
import { useIsMobile } from "@/shared/lib/browser-support";
import {
  ROCKY_LEG_COUNT,
  ROCKY_WAVE_PULSE_SECONDS,
  rockyAnchorPosition,
  rockyDriftPose,
  rockySphereRadius,
  stepWaveIntensity,
} from "@/features/projects/lib/rocky";

const PICK_RADIUS_PX_MOBILE = 72;
const PICK_RADIUS_PX_DESKTOP = 110;
const CLICK_DRAG_LIMIT_PX = 10;

const ROCKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const STONE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uHighlightColor;
  uniform vec3 uRimColor;
  uniform float uOpacity;
  uniform float uGrain;

  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vec3 n = normalize(vNormalWorld);
    vec3 v = normalize(vViewDir);
    vec3 keyDir = normalize(vec3(0.65, 0.55, 0.52));
    vec3 fillDir = normalize(vec3(-0.7, -0.35, -0.4));

    float key = max(dot(n, keyDir), 0.0);
    float fill = max(dot(n, fillDir), 0.0) * 0.28;
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.6);

    float mineral = sin(vLocalPos.x * 26.0) * cos(vLocalPos.y * 29.0) * sin(vLocalPos.z * 23.0);
    vec3 albedo = mix(uBaseColor, uHighlightColor, 0.5 + 0.5 * mineral * uGrain);

    vec3 color = albedo * (0.45 + key * 0.72 + fill) + uRimColor * fresnel * 0.55;
    gl_FragColor = vec4(color, uOpacity);
    #include <colorspace_fragment>
  }
`;

const XENONITE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform float uTime;
  uniform float uWave;

  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vec3 n = normalize(vNormalWorld);
    vec3 v = normalize(vViewDir);
    vec3 keyDir = normalize(vec3(0.65, 0.55, 0.52));
    float ndotv = abs(dot(n, v));
    float fresnel = pow(1.0 - ndotv, 2.2);
    // Flat-shaded polygon facet catchlight so each geodesic face reads distinctly
    float facetLight = pow(max(dot(n, keyDir), 0.0), 2.5) * 0.45;
    float shimmer = 0.5 + 0.5 * sin(dot(n, vec3(7.1, 11.3, 5.7)) + uTime * 0.5);

    vec3 coolRim = vec3(0.58, 0.86, 1.08);
    vec3 warmRim = vec3(1.18, 0.9, 0.6);
    vec3 rimColor = mix(coolRim, warmRim, 0.35 + 0.35 * uWave);

    vec3 color = rimColor * (0.18 + fresnel * (1.2 + uWave * 0.35) + facetLight + shimmer * 0.06);
    float alpha = clamp((0.04 + facetLight * 0.25 + fresnel * 0.46) * uOpacity, 0.0, 0.65);
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

function isOverInteractiveHtml(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return (
    target.closest(
      'a, button, input, textarea, select, [role="dialog"], [role="menu"], [data-intro-plate]',
    ) !== null
  );
}

function createStoneMaterial(
  baseHex: string,
  highlightHex: string,
  rimHex: string,
  grain: number,
): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: ROCKY_VERTEX_SHADER,
    fragmentShader: STONE_FRAGMENT_SHADER,
    uniforms: {
      uBaseColor: { value: new Color(baseHex) },
      uHighlightColor: { value: new Color(highlightHex) },
      uRimColor: { value: new Color(rimHex) },
      uOpacity: { value: 1 },
      uGrain: { value: grain },
    },
    transparent: true,
  });
}

function isObjectChainVisible(node: Group): boolean {
  let current: { visible: boolean; parent: { visible: boolean; parent: unknown } | null } | null = node;
  while (current) {
    if (!current.visible) return false;
    current = current.parent as typeof current;
  }
  return true;
}

function displaceVolcanic(geometry: CylinderGeometry | ConeGeometry, amplitude: number) {
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = Math.sin(x * 13.7 + y * 9.3) * Math.cos(z * 11.1 - y * 7.9);
    const scaleFactor = 1 + n * amplitude;
    pos.setXYZ(i, x * scaleFactor, y, z * scaleFactor);
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

const LEG_INDICES = Array.from({ length: ROCKY_LEG_COUNT }, (_, i) => i);

/**
 * Procedural 3D Rocky (from Project Hail Mary) drifting inside a softly rim-lit
 * translucent xenonite EVA sphere in the Projects Intro Hold background.
 * Hovering or clicking/tapping triggers a gentle "jazz hands" wave.
 */
export function RockyEridian({ layout }: { layout: SceneLayout }) {
  const isMobile = useIsMobile();
  const { camera, size } = useThree();

  const anchor = useMemo(() => rockyAnchorPosition(layout, isMobile), [layout, isMobile]);

  const rootRef = useRef<Group>(null);
  const bodyRef = useRef<Group>(null);
  const legRefs = useRef<(Group | null)[]>([]);
  const handRefs = useRef<(Group | null)[]>([]);

  const sphereRadius = rockySphereRadius(isMobile);
  const pickRadiusRef = useRef(isMobile ? PICK_RADIUS_PX_MOBILE : PICK_RADIUS_PX_DESKTOP);
  const cameraRef = useRef(camera);
  const sizeRef = useRef(size);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const downAtRef = useRef<{ x: number; y: number } | null>(null);
  const hoveredRef = useRef(false);
  const waveIntensityRef = useRef(0);
  const pulseRemainingRef = useRef(0);
  const worldPosRef = useRef(new Vector3());

  const assets = useMemo(() => {
    // Flatter, wider pentagonal volcanic-mineral carapace with dorsal ridge crown
    const carapaceBase = displaceVolcanic(new CylinderGeometry(0.5, 0.58, 0.22, 5, 2), 0.05);
    const carapaceUpper = displaceVolcanic(new CylinderGeometry(0.32, 0.5, 0.18, 5, 2), 0.06);
    const carapaceRidge = new CylinderGeometry(0.055, 0.075, 0.36, 4);
    const dorsalVent = new CylinderGeometry(0.16, 0.22, 0.07, 5);
    const underbelly = displaceVolcanic(new ConeGeometry(0.56, 0.14, 5), 0.04);

    // Woven Eridian shirt/tunic + tool belt & xenonite tools
    const tunic = new CylinderGeometry(0.53, 0.6, 0.14, 5);
    const belt = new CylinderGeometry(0.59, 0.6, 0.045, 5);
    const toolCylinder = new CylinderGeometry(0.045, 0.045, 0.22, 6);
    const toolPouch = new CylinderGeometry(0.055, 0.065, 0.1, 4);

    // Arched spider/crab-like rocky legs with high knees, segmented limbs, and 3-fingered hands
    const shoulder = new SphereGeometry(0.078, 6, 5);
    const upperLeg = new CylinderGeometry(0.062, 0.078, 0.44, 5);
    const knee = new SphereGeometry(0.082, 6, 5);
    const lowerLeg = new CylinderGeometry(0.066, 0.044, 0.54, 5);
    const wrist = new SphereGeometry(0.052, 6, 5);
    const palm = new CylinderGeometry(0.05, 0.042, 0.06, 5);
    const finger = new ConeGeometry(0.022, 0.16, 4);

    // Faceted geodesic xenonite EVA sphere
    const evaSphere = new IcosahedronGeometry(1, 1).toNonIndexed();
    evaSphere.computeVertexNormals();
    const evaEdges = new EdgesGeometry(evaSphere, 1);

    const stoneMat = createStoneMaterial("#4a433e", "#7d7269", "#ffd8a6", 0.95);
    const carapaceDarkMat = createStoneMaterial("#36312e", "#5e554e", "#e6c9a8", 0.9);
    const ventMat = createStoneMaterial("#7a6858", "#b89c82", "#ffe4bd", 0.3);
    const tunicMat = createStoneMaterial("#734e34", "#a67550", "#ffe0b2", 0.45);
    const toolMat = createStoneMaterial("#8ea3b3", "#c8dae6", "#ffffff", 0.2);
    const xenoniteMat = new ShaderMaterial({
      vertexShader: ROCKY_VERTEX_SHADER,
      fragmentShader: XENONITE_FRAGMENT_SHADER,
      uniforms: {
        uOpacity: { value: 1 },
        uTime: { value: 0 },
        uWave: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    const xenoniteEdgeMat = new LineBasicMaterial({
      color: "#a8dcff",
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });

    return {
      geometries: {
        carapaceBase,
        carapaceUpper,
        carapaceRidge,
        dorsalVent,
        underbelly,
        tunic,
        belt,
        toolCylinder,
        toolPouch,
        shoulder,
        upperLeg,
        knee,
        lowerLeg,
        wrist,
        palm,
        finger,
        evaSphere,
        evaEdges,
      },
      materials: {
        stoneMat,
        carapaceDarkMat,
        ventMat,
        tunicMat,
        toolMat,
        xenoniteMat,
        xenoniteEdgeMat,
      },
    };
  }, []);

  const materialsRef = useRef(assets.materials);

  useEffect(() => {
    materialsRef.current = assets.materials;
    return () => {
      Object.values(assets.geometries).forEach((g) => g.dispose());
      Object.values(assets.materials).forEach((m) => m.dispose());
    };
  }, [assets]);

  useEffect(() => {
    pickRadiusRef.current = isMobile ? PICK_RADIUS_PX_MOBILE : PICK_RADIUS_PX_DESKTOP;
  }, [isMobile]);

  const isHit = (clientX: number, clientY: number): boolean => {
    const root = rootRef.current;
    if (!root || !isObjectChainVisible(root) || materialsRef.current.stoneMat.opacity < 0.25) {
      return false;
    }
    root.getWorldPosition(worldPosRef.current);
    const projected = worldPosRef.current.project(cameraRef.current);
    if (projected.z > 1) return false;
    const s = sizeRef.current;
    const { x, y } = canvasPixels(projected, s);
    return Math.hypot(x + s.left - clientX, y + s.top - clientY) <= pickRadiusRef.current;
  };

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch" || isOverInteractiveHtml(event.target)) {
        pointerRef.current = null;
        hoveredRef.current = false;
        return;
      }
      pointerRef.current = { x: event.clientX, y: event.clientY };
    };

    const onLeave = () => {
      pointerRef.current = null;
      downAtRef.current = null;
      hoveredRef.current = false;
    };

    const onDown = (event: PointerEvent) => {
      if ((event.pointerType === "mouse" && event.button !== 0) || isOverInteractiveHtml(event.target)) {
        downAtRef.current = null;
        return;
      }
      if (isHit(event.clientX, event.clientY)) {
        downAtRef.current = { x: event.clientX, y: event.clientY };
      } else {
        downAtRef.current = null;
      }
    };

    const onUp = (event: PointerEvent) => {
      const start = downAtRef.current;
      downAtRef.current = null;
      if (!start || (event.pointerType === "mouse" && event.button !== 0) || isOverInteractiveHtml(event.target)) {
        return;
      }
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (moved <= CLICK_DRAG_LIMIT_PX && isHit(event.clientX, event.clientY)) {
        pulseRemainingRef.current = ROCKY_WAVE_PULSE_SECONDS;
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  useFrame(({ clock, camera: frameCamera, size: frameSize }, delta) => {
    cameraRef.current = frameCamera;
    sizeRef.current = frameSize;

    const root = rootRef.current;
    if (!root) return;

    const elapsed = clock.getElapsedTime();
    const { stoneMat, carapaceDarkMat, ventMat, tunicMat, toolMat, xenoniteMat } =
      materialsRef.current;

    // Update hover state from last pointer position
    hoveredRef.current = pointerRef.current
      ? isHit(pointerRef.current.x, pointerRef.current.y)
      : false;

    const stepped = stepWaveIntensity(
      waveIntensityRef.current,
      hoveredRef.current,
      pulseRemainingRef.current,
      Math.min(delta, 0.1),
    );
    waveIntensityRef.current = stepped.intensity;
    pulseRemainingRef.current = stepped.pulseRemaining;

    const pose = rockyDriftPose(elapsed, waveIntensityRef.current);
    root.position.set(
      anchor[0] + pose.offset[0],
      anchor[1] + pose.offset[1],
      anchor[2] + pose.offset[2],
    );

    if (bodyRef.current) {
      bodyRef.current.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2]);
    }

    for (let i = 0; i < ROCKY_LEG_COUNT; i++) {
      const leg = legRefs.current[i];
      if (leg) {
        leg.rotation.z = pose.legElevations[i];
      }
      const hand = handRefs.current[i];
      if (hand) {
        hand.rotation.x = i < 2 ? pose.handWiggle * (i === 0 ? 1 : -1) : 0;
      }
    }

    // Sync FadeGroup's material.opacity into our custom ShaderMaterial uniforms
    stoneMat.uniforms.uOpacity.value = stoneMat.opacity;
    carapaceDarkMat.uniforms.uOpacity.value = carapaceDarkMat.opacity;
    ventMat.uniforms.uOpacity.value = ventMat.opacity;
    tunicMat.uniforms.uOpacity.value = tunicMat.opacity;
    toolMat.uniforms.uOpacity.value = toolMat.opacity;
    xenoniteMat.uniforms.uOpacity.value = xenoniteMat.opacity;
    xenoniteMat.uniforms.uTime.value = elapsed;
    xenoniteMat.uniforms.uWave.value = waveIntensityRef.current;
  });

  const rockyScale = sphereRadius * 0.68;

  return (
    <group ref={rootRef} position={anchor}>
      {/* Rocky (layered pentagonal Eridian carapace + arched 5-legged silhouette) */}
      <group ref={bodyRef} scale={rockyScale}>
        {/* Layered pentagonal volcanic-mineral carapace */}
        <mesh
          geometry={assets.geometries.carapaceBase}
          material={assets.materials.carapaceDarkMat}
          position={[0, 0.04, 0]}
        />
        <mesh
          geometry={assets.geometries.carapaceUpper}
          material={assets.materials.stoneMat}
          position={[0, 0.21, 0]}
        />
        <mesh
          geometry={assets.geometries.dorsalVent}
          material={assets.materials.ventMat}
          position={[0, 0.31, 0]}
        />
        <mesh
          geometry={assets.geometries.underbelly}
          material={assets.materials.carapaceDarkMat}
          position={[0, -0.14, 0]}
          rotation={[Math.PI, 0, 0]}
        />

        {/* 5 radial dorsal ridge plates along the pentagonal shell */}
        {LEG_INDICES.map((index) => {
          const angle = (index / ROCKY_LEG_COUNT) * Math.PI * 2;
          return (
            <group key={`ridge-${index}`} rotation={[0, angle, 0]}>
              <mesh
                geometry={assets.geometries.carapaceRidge}
                material={assets.materials.stoneMat}
                position={[0.31, 0.2, 0]}
                rotation={[0, 0, -1.08]}
              />
            </group>
          );
        })}

        {/* Woven Eridian shirt/tunic, tool belt, and xenonite tools */}
        <mesh
          geometry={assets.geometries.tunic}
          material={assets.materials.tunicMat}
          position={[0, -0.02, 0]}
        />
        <mesh
          geometry={assets.geometries.belt}
          material={assets.materials.carapaceDarkMat}
          position={[0, -0.08, 0]}
        />
        <mesh
          geometry={assets.geometries.toolCylinder}
          material={assets.materials.toolMat}
          position={[0.5, -0.03, 0.24]}
          rotation={[0.22, 0, 0.3]}
        />
        <mesh
          geometry={assets.geometries.toolPouch}
          material={assets.materials.tunicMat}
          position={[-0.48, -0.07, 0.26]}
        />

        {/* 5 arched spider/crab-like rocky legs with high knees and 3-fingered hands */}
        {LEG_INDICES.map((index) => {
          const angle = (index / ROCKY_LEG_COUNT) * Math.PI * 2;
          return (
            <group key={index} rotation={[0, angle, 0]}>
              <group
                ref={(el) => {
                  legRefs.current[index] = el;
                }}
                position={[0.5, -0.04, 0]}
              >
                {/* Shoulder socket */}
                <mesh
                  geometry={assets.geometries.shoulder}
                  material={assets.materials.carapaceDarkMat}
                />
                {/* Upper leg rising outward to a high spider-like knee */}
                <mesh
                  geometry={assets.geometries.upperLeg}
                  material={assets.materials.stoneMat}
                  position={[0.17, 0.15, 0]}
                  rotation={[0, 0, -0.82]}
                />
                {/* Pronounced rocky knee joint */}
                <mesh
                  geometry={assets.geometries.knee}
                  material={assets.materials.carapaceDarkMat}
                  position={[0.34, 0.3, 0]}
                />
                {/* Lower leg angling sharply down from the high knee */}
                <mesh
                  geometry={assets.geometries.lowerLeg}
                  material={assets.materials.stoneMat}
                  position={[0.47, 0.05, 0]}
                  rotation={[0, 0, -2.62]}
                />
                {/* Wrist & 3-fingered Eridian hand */}
                <group
                  ref={(el) => {
                    handRefs.current[index] = el;
                  }}
                  position={[0.6, -0.2, 0]}
                >
                  <mesh
                    geometry={assets.geometries.wrist}
                    material={assets.materials.carapaceDarkMat}
                  />
                  <mesh
                    geometry={assets.geometries.palm}
                    material={assets.materials.stoneMat}
                    position={[0.03, -0.03, 0]}
                    rotation={[0, 0, -2.5]}
                  />
                  <mesh
                    geometry={assets.geometries.finger}
                    material={assets.materials.stoneMat}
                    position={[0.08, -0.09, 0]}
                    rotation={[0, 0, -2.35]}
                  />
                  <mesh
                    geometry={assets.geometries.finger}
                    material={assets.materials.stoneMat}
                    position={[0.06, -0.09, 0.065]}
                    rotation={[0.52, 0, -2.4]}
                  />
                  <mesh
                    geometry={assets.geometries.finger}
                    material={assets.materials.stoneMat}
                    position={[0.06, -0.09, -0.065]}
                    rotation={[-0.52, 0, -2.4]}
                  />
                </group>
              </group>
            </group>
          );
        })}
      </group>

      {/* Faceted geodesic xenonite EVA sphere with polygon edges */}
      <group scale={sphereRadius}>
        <mesh
          geometry={assets.geometries.evaSphere}
          material={assets.materials.xenoniteMat}
        />
        <lineSegments
          geometry={assets.geometries.evaEdges}
          material={assets.materials.xenoniteEdgeMat}
        />
      </group>
    </group>
  );
}

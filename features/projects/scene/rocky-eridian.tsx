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
  uniform float uSurfaceKind; // 0.0 = volcanic mineral rock, 1.0 = woven cloth, 2.0 = metallic/vent

  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);
    return mix(nxy0, nxy1, f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 2; i++) {
      v += a * noise3(p);
      p = p * 2.05 + vec3(13.7, 7.1, 19.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 n = normalize(vNormalWorld);
    vec3 v = normalize(vViewDir);
    vec3 keyDir = normalize(vec3(0.65, 0.55, 0.52));
    vec3 fillDir = normalize(vec3(-0.7, -0.35, -0.4));

    vec3 albedo = uBaseColor;
    float specPower = 18.0;
    float specStrength = 0.2;
    float bumpHeight = 0.0;
    float crevice = 1.0;

    if (uSurfaceKind < 0.5) {
      // Subtle volcanic basalt & mineral rock carapace/limbs
      float coarse = fbm(vLocalPos * 4.5);
      float fine = noise3(vLocalPos * 10.0);
      float ridge = 1.0 - abs(noise3(vLocalPos * 6.5 + coarse * 0.6) * 2.0 - 1.0);
      float crack = smoothstep(0.84, 0.98, ridge);
      float fleck = smoothstep(0.88, 0.96, noise3(vLocalPos * 28.0));

      bumpHeight = (coarse * 0.5 + fine * 0.25 - crack * 0.2) * uGrain;
      crevice = 1.0 - crack * 0.18;

      albedo = mix(uBaseColor, uHighlightColor, clamp(coarse * 0.6 + fine * 0.15 + 0.12, 0.0, 1.0));
      albedo *= crevice;
      albedo += vec3(0.18, 0.15, 0.12) * fleck * 0.22;
      specPower = mix(12.0, 32.0, fleck);
      specStrength = mix(0.06, 0.2, fleck);
    } else if (uSurfaceKind < 1.5) {
      // Coarse woven Eridian cloth tunic
      float warp = sin(vLocalPos.x * 95.0 + vLocalPos.z * 95.0);
      float weft = sin(vLocalPos.y * 105.0);
      float weave = 0.5 + 0.25 * warp + 0.25 * weft;
      float clothWear = fbm(vLocalPos * 9.0);
      bumpHeight = weave * 0.22;
      albedo = mix(uBaseColor, uHighlightColor, clamp(weave * 0.55 + clothWear * 0.45, 0.0, 1.0));
      specPower = 10.0;
      specStrength = 0.08;
    } else {
      // Brushed metallic xenonite tool / dorsal radiator vent
      float brush = noise3(vec3(vLocalPos.x * 40.0, vLocalPos.y * 8.0, vLocalPos.z * 40.0));
      bumpHeight = brush * 0.12;
      albedo = mix(uBaseColor, uHighlightColor, brush * 0.6 + 0.2);
      specPower = 48.0;
      specStrength = 0.55;
    }

    // Screen-space micro-bump perturbation from procedural heightfield
    vec3 dpdx = dFdx(vLocalPos);
    vec3 dpdy = dFdy(vLocalPos);
    float dhdx = dFdx(bumpHeight);
    float dhdy = dFdy(bumpHeight);
    vec3 grad = normalize(cross(dpdy, n) * dhdx + cross(n, dpdx) * dhdy + 1e-5);
    float bumpScale = uSurfaceKind < 0.5 ? 0.12 : 0.08;
    vec3 perturbedN = normalize(n - grad * bumpScale);

    float key = max(dot(perturbedN, keyDir), 0.0);
    float fill = max(dot(perturbedN, fillDir), 0.0) * 0.32;
    vec3 halfVec = normalize(keyDir + v);
    float spec = pow(max(dot(perturbedN, halfVec), 0.0), specPower) * specStrength;
    float fresnel = pow(1.0 - max(dot(perturbedN, v), 0.0), 2.5);

    vec3 color = albedo * (0.26 + key * 0.54 + fill * 0.75) + vec3(0.95, 0.88, 0.78) * spec + uRimColor * fresnel * 0.22 * crevice;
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
    vec3 keyDir = normalize(vec3(0.55, 0.65, 0.52));
    float ndotv = abs(dot(n, v));
    float fresnel = pow(1.0 - ndotv, 2.1);

    // Warm amber-gold glass with subtle cool sky-blue facet reflections (like the movie sphere)
    float facetKey = pow(max(dot(n, keyDir), 0.0), 2.4);
    float coolRefl = smoothstep(0.15, 0.85, dot(n, normalize(vec3(0.7, 0.4, -0.5))));
    float shimmer = 0.5 + 0.5 * sin(dot(n, vec3(7.1, 11.3, 5.7)) + uTime * 0.4);

    vec3 warmAmber = vec3(0.76, 0.52, 0.3);
    vec3 champagneRim = vec3(0.92, 0.68, 0.44);
    vec3 coolSteel = vec3(0.42, 0.56, 0.72);

    vec3 glassColor = mix(warmAmber, coolSteel, coolRefl * 0.3);
    vec3 rimColor = mix(champagneRim, vec3(1.05, 0.8, 0.52), uWave * 0.4);

    vec3 color = glassColor * (0.16 + facetKey * 0.38 + shimmer * 0.04) + rimColor * fresnel * (0.85 + uWave * 0.22);
    float alpha = clamp((0.04 + facetKey * 0.18 + fresnel * 0.42) * uOpacity, 0.0, 0.58);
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
  surfaceKind: 0 | 1 | 2 = 0,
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
      uSurfaceKind: { value: surfaceKind },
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
    // Chiseled pale-limestone pentagonal carapace (upright faceted rock body)
    const carapaceBase = displaceVolcanic(new CylinderGeometry(0.42, 0.38, 0.62, 5, 2), 0.05);
    const carapaceUpper = displaceVolcanic(new ConeGeometry(0.42, 0.16, 5), 0.04);
    const carapaceRidge = new CylinderGeometry(0.045, 0.065, 0.44, 4);
    const dorsalVent = new CylinderGeometry(0.14, 0.2, 0.06, 5);
    const underbelly = displaceVolcanic(new ConeGeometry(0.38, 0.16, 5), 0.04);

    // Subtle dark-bronze seam bands/straps around upper arms & waist
    const tunic = new CylinderGeometry(0.41, 0.41, 0.06, 5);
    const belt = new CylinderGeometry(0.088, 0.088, 0.035, 5);
    const toolCylinder = new CylinderGeometry(0.04, 0.04, 0.18, 6);
    const toolPouch = new CylinderGeometry(0.05, 0.055, 0.09, 4);

    // Chunky, faceted pale-stone limbs with distinct elbow/knee joints and 3-fingered hands
    const shoulder = new SphereGeometry(0.095, 6, 5);
    const upperLeg = new CylinderGeometry(0.075, 0.092, 0.48, 5);
    const knee = new SphereGeometry(0.095, 6, 5);
    const lowerLeg = new CylinderGeometry(0.078, 0.058, 0.56, 5);
    const wrist = new SphereGeometry(0.062, 6, 5);
    const palm = new CylinderGeometry(0.058, 0.048, 0.07, 5);
    const finger = new ConeGeometry(0.028, 0.19, 4);

    // Faceted geodesic xenonite EVA sphere
    const evaSphere = new IcosahedronGeometry(1, 1).toNonIndexed();
    evaSphere.computeVertexNormals();
    const evaEdges = new EdgesGeometry(evaSphere, 1);

    // Warm matte sandstone / clay-brown carapace & limbs with subtle verdigris mineral bands
    const stoneMat = createStoneMaterial("#7a5e47", "#b08e6e", "#cfa984", 0.8, 0);
    const carapaceDarkMat = createStoneMaterial("#5c4433", "#8c6e54", "#b89474", 0.8, 0);
    const ventMat = createStoneMaterial("#594739", "#87715d", "#b59a82", 0.3, 2);
    const tunicMat = createStoneMaterial("#4a786c", "#6ca394", "#9cc7ba", 0.4, 1);
    const toolMat = createStoneMaterial("#523a29", "#78573f", "#a68265", 0.3, 1);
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
      color: "#c49462",
      transparent: true,
      opacity: 0.26,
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
      {/* Rocky (pale-limestone faceted Eridian with 2 raised arms & 3 braced lower legs) */}
      <group ref={bodyRef} scale={rockyScale}>
        {/* Upright chiseled pentagonal stone carapace */}
        <mesh
          geometry={assets.geometries.carapaceBase}
          material={assets.materials.stoneMat}
          position={[0, 0, 0]}
        />
        <mesh
          geometry={assets.geometries.carapaceUpper}
          material={assets.materials.stoneMat}
          position={[0, 0.39, 0]}
        />
        <mesh
          geometry={assets.geometries.dorsalVent}
          material={assets.materials.ventMat}
          position={[0, 0.45, 0]}
        />
        <mesh
          geometry={assets.geometries.underbelly}
          material={assets.materials.carapaceDarkMat}
          position={[0, -0.39, 0]}
          rotation={[Math.PI, 0, 0]}
        />

        {/* Subtle waist strap & xenonite tool */}
        <mesh
          geometry={assets.geometries.tunic}
          material={assets.materials.tunicMat}
          position={[0, -0.08, 0]}
        />
        <mesh
          geometry={assets.geometries.toolCylinder}
          material={assets.materials.toolMat}
          position={[0.36, -0.06, 0.18]}
          rotation={[0.22, 0, 0.3]}
        />
        <mesh
          geometry={assets.geometries.toolPouch}
          material={assets.materials.tunicMat}
          position={[-0.36, -0.08, 0.18]}
        />

        {/* 5 chunky faceted limbs: 2 upper arms raised wide, 3 lower legs bracing downward */}
        {LEG_INDICES.map((index) => {
          const isUpperArm = index < 2;
          // Spread 2 upper arms left/right-up, 3 lower legs left/center/right-down
          const yaw = isUpperArm
            ? index === 0
              ? 0.32
              : Math.PI - 0.32
            : index === 2
              ? -0.45
              : index === 3
                ? Math.PI + 0.45
                : Math.PI * 1.5;
          const mountY = isUpperArm ? 0.16 : -0.14;
          return (
            <group key={index} rotation={[0, yaw, 0]}>
              <group
                ref={(el) => {
                  legRefs.current[index] = el;
                }}
                position={[0.36, mountY, 0]}
              >
                <mesh
                  geometry={assets.geometries.shoulder}
                  material={assets.materials.carapaceDarkMat}
                />
                {isUpperArm ? (
                  <>
                    {/* Upper arm angled outward & up */}
                    <mesh
                      geometry={assets.geometries.upperLeg}
                      material={assets.materials.stoneMat}
                      position={[0.2, 0.1, 0]}
                      rotation={[0, 0, -1.12]}
                    />
                    {/* Decorative arm seam strap */}
                    <mesh
                      geometry={assets.geometries.belt}
                      material={assets.materials.tunicMat}
                      position={[0.22, 0.11, 0]}
                      rotation={[0, 0, -1.12]}
                    />
                    <mesh
                      geometry={assets.geometries.knee}
                      material={assets.materials.carapaceDarkMat}
                      position={[0.42, 0.2, 0]}
                    />
                    {/* Forearm reaching high toward the upper geodesic shell */}
                    <mesh
                      geometry={assets.geometries.lowerLeg}
                      material={assets.materials.stoneMat}
                      position={[0.56, 0.44, 0]}
                      rotation={[0, 0, -0.52]}
                    />
                    <group
                      ref={(el) => {
                        handRefs.current[index] = el;
                      }}
                      position={[0.7, 0.68, 0]}
                    >
                      <mesh
                        geometry={assets.geometries.wrist}
                        material={assets.materials.carapaceDarkMat}
                      />
                      <mesh
                        geometry={assets.geometries.palm}
                        material={assets.materials.stoneMat}
                        position={[0.03, 0.04, 0]}
                        rotation={[0, 0, -0.45]}
                      />
                      <mesh
                        geometry={assets.geometries.finger}
                        material={assets.materials.stoneMat}
                        position={[0.06, 0.13, 0]}
                        rotation={[0, 0, -0.35]}
                      />
                      <mesh
                        geometry={assets.geometries.finger}
                        material={assets.materials.stoneMat}
                        position={[0.04, 0.12, 0.075]}
                        rotation={[0.55, 0, -0.3]}
                      />
                      <mesh
                        geometry={assets.geometries.finger}
                        material={assets.materials.stoneMat}
                        position={[0.04, 0.12, -0.075]}
                        rotation={[-0.55, 0, -0.3]}
                      />
                    </group>
                  </>
                ) : (
                  <>
                    {/* Lower leg arching outward then bracing down to the bottom of the sphere */}
                    <mesh
                      geometry={assets.geometries.upperLeg}
                      material={assets.materials.stoneMat}
                      position={[0.2, -0.04, 0]}
                      rotation={[0, 0, -1.75]}
                    />
                    <mesh
                      geometry={assets.geometries.knee}
                      material={assets.materials.carapaceDarkMat}
                      position={[0.4, -0.08, 0]}
                    />
                    <mesh
                      geometry={assets.geometries.lowerLeg}
                      material={assets.materials.stoneMat}
                      position={[0.44, -0.36, 0]}
                      rotation={[0, 0, -3.0]}
                    />
                    <group
                      ref={(el) => {
                        handRefs.current[index] = el;
                      }}
                      position={[0.48, -0.64, 0]}
                    >
                      <mesh
                        geometry={assets.geometries.wrist}
                        material={assets.materials.carapaceDarkMat}
                      />
                      <mesh
                        geometry={assets.geometries.palm}
                        material={assets.materials.stoneMat}
                        position={[0.02, -0.04, 0]}
                        rotation={[0, 0, -2.9]}
                      />
                      <mesh
                        geometry={assets.geometries.finger}
                        material={assets.materials.stoneMat}
                        position={[0.06, -0.1, 0]}
                        rotation={[0, 0, -2.5]}
                      />
                      <mesh
                        geometry={assets.geometries.finger}
                        material={assets.materials.stoneMat}
                        position={[0.03, -0.1, 0.07]}
                        rotation={[0.52, 0, -2.6]}
                      />
                      <mesh
                        geometry={assets.geometries.finger}
                        material={assets.materials.stoneMat}
                        position={[0.03, -0.1, -0.07]}
                        rotation={[-0.52, 0, -2.6]}
                      />
                    </group>
                  </>
                )}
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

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
  applyRockyNudge,
  createRockyNudge,
  rockyAnchorPosition,
  rockyDriftPose,
  rockySphereRadius,
  stepRockyNudge,
  stepWaveIntensity,
} from "@/features/projects/lib/rocky";

const PICK_RADIUS_PX_MOBILE = 72;
const PICK_RADIUS_PX_DESKTOP = 110;
const CLICK_DRAG_LIMIT_PX = 10;
const INITIAL_GREETING_SECONDS = 6.0;
const HOVER_BUBBLE_SECONDS = 0.9;
const CLICK_BUBBLE_SECONDS = 2.4;
const GREETING_TEXT = "Amaze! Look at projects, question?";
const INTERACTION_TEXT = "Jazz hands! Amaze, amaze!";
const SURFACE_ROCK = 0;
const SURFACE_CLOTH = 1;
type SurfaceKind = typeof SURFACE_ROCK | typeof SURFACE_CLOTH;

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
  uniform float uSurfaceKind; // 0.0 = volcanic mineral rock, 1.0 = woven cloth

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
    } else {
      // Coarse woven Eridian cloth tunic
      float warp = sin(vLocalPos.x * 95.0 + vLocalPos.z * 95.0);
      float weft = sin(vLocalPos.y * 105.0);
      float weave = 0.5 + 0.25 * warp + 0.25 * weft;
      float clothWear = fbm(vLocalPos * 9.0);
      bumpHeight = weave * 0.22;
      albedo = mix(uBaseColor, uHighlightColor, clamp(weave * 0.55 + clothWear * 0.45, 0.0, 1.0));
      specPower = 10.0;
      specStrength = 0.08;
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

    // Realistic subtle space-lit glass: mostly clear center, neutral starlight/solar rim
    float facetKey = pow(max(dot(n, keyDir), 0.0), 3.0);
    float shimmer = 0.5 + 0.5 * sin(dot(n, vec3(7.1, 11.3, 5.7)) + uTime * 0.35);

    vec3 starlight = vec3(0.62, 0.68, 0.76);
    vec3 solarGlint = vec3(0.84, 0.78, 0.7);
    vec3 rimColor = mix(starlight, solarGlint, 0.35 + uWave * 0.3);

    vec3 color = rimColor * (0.1 + facetKey * 0.24 + fresnel * (0.58 + uWave * 0.18) + shimmer * 0.02);
    float alpha = clamp((0.02 + facetKey * 0.08 + fresnel * 0.26) * uOpacity, 0.0, 0.34);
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
  surfaceKind: SurfaceKind = SURFACE_ROCK,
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
  const bubbleAnchorRef = useRef<HTMLDivElement>(null);
  const bubbleCardRef = useRef<HTMLDivElement>(null);
  const bubbleTextRef = useRef<HTMLSpanElement>(null);
  const bubbleTailRef = useRef<HTMLSpanElement>(null);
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
  const hasGreetedRef = useRef(false);
  const bubbleModeRef = useRef<"greeting" | "interaction">("greeting");
  const bubbleVisibleUntilRef = useRef(0);
  const nudgeRef = useRef(createRockyNudge());
  const worldPosRef = useRef(new Vector3());
  const camRightRef = useRef(new Vector3());
  const camUpRef = useRef(new Vector3());

  const assets = useMemo(() => {
    const carapace = displaceVolcanic(new CylinderGeometry(0.45, 0.56, 0.34, 5, 2), 0.06);
    const domeTop = displaceVolcanic(new ConeGeometry(0.45, 0.18, 5), 0.05);
    const domeBottom = displaceVolcanic(new ConeGeometry(0.56, 0.14, 5), 0.05);
    const tunic = new CylinderGeometry(0.52, 0.56, 0.055, 5);
    const toolCylinder = new CylinderGeometry(0.055, 0.055, 0.24, 6);
    const upperLeg = new CylinderGeometry(0.075, 0.06, 0.48, 5);
    const elbow = new SphereGeometry(0.072, 6, 5);
    const forearm = new CylinderGeometry(0.06, 0.042, 0.5, 5);
    const finger = new ConeGeometry(0.024, 0.15, 4);

    // Faceted geodesic xenonite EVA sphere
    const evaSphere = new IcosahedronGeometry(1, 1).toNonIndexed();
    evaSphere.computeVertexNormals();
    const evaEdges = new EdgesGeometry(evaSphere, 1);

    // Warm matte sandstone / clay-brown carapace & limbs with subtle verdigris tunic band
    const stoneMat = createStoneMaterial("#7a5e47", "#b08e6e", "#cfa984", 0.8, SURFACE_ROCK);
    const tunicMat = createStoneMaterial("#596660", "#76877e", "#9aa8a0", 0.35, SURFACE_CLOTH);
    const toolMat = createStoneMaterial("#523a29", "#78573f", "#a68265", 0.3, SURFACE_CLOTH);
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
      color: "#9aa6b5",
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });

    return {
      geometries: {
        carapace,
        domeTop,
        domeBottom,
        tunic,
        toolCylinder,
        upperLeg,
        elbow,
        forearm,
        finger,
        evaSphere,
        evaEdges,
      },
      materials: {
        stoneMat,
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
    rootRef.current?.traverse((obj) => {
      obj.renderOrder = 10;
    });
    return () => {
      Object.values(assets.geometries).forEach((g) => g.dispose());
      Object.values(assets.materials).forEach((m) => m.dispose());
    };
  }, [assets]);

  useEffect(() => {
    const anchorEl = document.createElement("div");
    anchorEl.setAttribute("aria-hidden", "true");
    anchorEl.className = "pointer-events-none fixed top-0 left-0 z-50 select-none";
    anchorEl.style.willChange = "transform";

    const card = document.createElement("div");
    card.className =
      "relative flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-2xl border border-amber-200/20 bg-zinc-950/75 px-3.5 py-2 font-mono text-[11px] tracking-wide text-amber-50/90 shadow-[0_8px_32px_rgba(0,0,0,0.45),0_0_20px_rgba(251,191,36,0.08)] backdrop-blur-xl transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] sm:whitespace-nowrap";
    card.style.opacity = "0";
    card.style.transform = "translateY(10px) scale(0.86)";
    card.style.transformOrigin = "bottom center";
    card.style.willChange = "transform, opacity";

    const glyph = document.createElement("span");
    glyph.textContent = "♪";
    glyph.className = "text-amber-300/80 text-xs leading-none";

    const text = document.createElement("span");
    text.textContent = GREETING_TEXT;

    const tail = document.createElement("span");
    tail.setAttribute("aria-hidden", "true");
    tail.className =
      "absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-r border-b border-amber-200/20 bg-zinc-950/75";

    card.appendChild(glyph);
    card.appendChild(text);
    card.appendChild(tail);
    anchorEl.appendChild(card);
    document.body.appendChild(anchorEl);

    bubbleAnchorRef.current = anchorEl;
    bubbleCardRef.current = card;
    bubbleTextRef.current = text;
    bubbleTailRef.current = tail;

    return () => {
      anchorEl.remove();
      bubbleAnchorRef.current = null;
      bubbleCardRef.current = null;
      bubbleTextRef.current = null;
      bubbleTailRef.current = null;
    };
  }, []);

  useEffect(() => {
    pickRadiusRef.current = isMobile ? PICK_RADIUS_PX_MOBILE : PICK_RADIUS_PX_DESKTOP;
  }, [isMobile]);

  const projectRootToClient = (
    root: Group,
    cam = cameraRef.current,
    s = sizeRef.current,
  ): { x: number; y: number } | null => {
    root.getWorldPosition(worldPosRef.current);
    const projected = worldPosRef.current.project(cam);
    if (projected.z > 1) return null;
    const { x, y } = canvasPixels(projected, s);
    return { x: x + s.left, y: y + s.top };
  };

  const isHit = (clientX: number, clientY: number): boolean => {
    const root = rootRef.current;
    if (!root || !isObjectChainVisible(root) || materialsRef.current.stoneMat.opacity < 0.25) {
      return false;
    }
    const screen = projectRootToClient(root);
    if (!screen) return false;
    return Math.hypot(screen.x - clientX, screen.y - clientY) <= pickRadiusRef.current;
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
        const root = rootRef.current;
        const screen = root ? projectRootToClient(root) : null;
        if (screen) {
          const r = pickRadiusRef.current;
          const dx = (event.clientX - screen.x) / r;
          const dy = (event.clientY - screen.y) / r;
          camRightRef.current.setFromMatrixColumn(cameraRef.current.matrixWorld, 0).normalize();
          camUpRef.current.setFromMatrixColumn(cameraRef.current.matrixWorld, 1).normalize();
          nudgeRef.current = applyRockyNudge(
            nudgeRef.current,
            dx,
            dy,
            [camRightRef.current.x, camRightRef.current.y, camRightRef.current.z],
            [camUpRef.current.x, camUpRef.current.y, camUpRef.current.z],
          );
        }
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
    const { stoneMat, tunicMat, toolMat, xenoniteMat } = materialsRef.current;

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

    nudgeRef.current = stepRockyNudge(nudgeRef.current, delta);
    const nudge = nudgeRef.current;

    const pose = rockyDriftPose(elapsed, waveIntensityRef.current);
    root.position.set(
      anchor[0] + pose.offset[0] + nudge.offset[0],
      anchor[1] + pose.offset[1] + nudge.offset[1],
      anchor[2] + pose.offset[2] + nudge.offset[2],
    );

    if (bodyRef.current) {
      bodyRef.current.rotation.set(
        pose.rotation[0] + nudge.spin[0],
        pose.rotation[1] + nudge.spin[1],
        pose.rotation[2] + nudge.spin[2],
      );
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
    tunicMat.uniforms.uOpacity.value = tunicMat.opacity;
    toolMat.uniforms.uOpacity.value = toolMat.opacity;
    xenoniteMat.uniforms.uOpacity.value = xenoniteMat.opacity;
    xenoniteMat.uniforms.uTime.value = elapsed;
    xenoniteMat.uniforms.uWave.value = waveIntensityRef.current;

    // Sync speech bubble position, auto-hide timer, and animated pop-in/out without React re-renders
    if (bubbleAnchorRef.current && bubbleCardRef.current) {
      const rockyVisible = isObjectChainVisible(root) && stoneMat.opacity > 0.2;
      if (!rockyVisible) {
        hasGreetedRef.current = false;
        bubbleModeRef.current = "greeting";
        bubbleVisibleUntilRef.current = 0;
      } else {
        if (!hasGreetedRef.current) {
          hasGreetedRef.current = true;
          bubbleModeRef.current = "greeting";
          bubbleVisibleUntilRef.current = elapsed + INITIAL_GREETING_SECONDS;
        }
        if (pulseRemainingRef.current > 0) {
          bubbleModeRef.current = "interaction";
          bubbleVisibleUntilRef.current = Math.max(
            bubbleVisibleUntilRef.current,
            elapsed + CLICK_BUBBLE_SECONDS,
          );
        } else if (hoveredRef.current) {
          bubbleModeRef.current = "interaction";
          bubbleVisibleUntilRef.current = Math.max(
            bubbleVisibleUntilRef.current,
            elapsed + HOVER_BUBBLE_SECONDS,
          );
        }
      }

      const showBubble = rockyVisible && elapsed < bubbleVisibleUntilRef.current;
      const screen = projectRootToClient(root, frameCamera, frameSize);
      if (screen) {
        const bubbleOffsetY = isMobile ? 64 : 102;
        const margin = 12;
        const halfW = bubbleCardRef.current.offsetWidth / 2;
        const bubbleH = bubbleCardRef.current.offsetHeight;
        const clampedX = Math.max(
          margin + halfW,
          Math.min(window.innerWidth - margin - halfW, screen.x),
        );
        const clampedY = Math.max(
          margin + bubbleH,
          Math.min(window.innerHeight - margin, screen.y - bubbleOffsetY),
        );
        bubbleAnchorRef.current.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0) translate(-50%, -100%)`;
        if (bubbleTailRef.current) {
          const tailInset = 14;
          const tailX = Math.max(
            tailInset,
            Math.min(halfW * 2 - tailInset, halfW + (screen.x - clampedX)),
          );
          bubbleTailRef.current.style.left = `${tailX}px`;
        }
      }

      if (showBubble && screen) {
        bubbleCardRef.current.style.opacity = String(Math.min(1, stoneMat.opacity));
        bubbleCardRef.current.style.transform = "translateY(0) scale(1)";
      } else {
        bubbleCardRef.current.style.opacity = "0";
        bubbleCardRef.current.style.transform = "translateY(8px) scale(0.88)";
      }
    }
    if (bubbleTextRef.current) {
      const nextText =
        bubbleModeRef.current === "interaction" ? INTERACTION_TEXT : GREETING_TEXT;
      if (bubbleTextRef.current.textContent !== nextText) {
        bubbleTextRef.current.textContent = nextText;
      }
    }
  });

  const rockyScale = sphereRadius * 0.68;

  return (
    <group ref={rootRef} position={anchor}>
      {/* Rocky (simplified pentagonal Eridian with improved sandstone & verdigris shaders) */}
      <group ref={bodyRef} scale={rockyScale}>
        {/* Pentagonal volcanic-stone carapace */}
        <mesh geometry={assets.geometries.carapace} material={assets.materials.stoneMat} />
        <mesh
          geometry={assets.geometries.domeTop}
          material={assets.materials.stoneMat}
          position={[0, 0.25, 0]}
        />
        <mesh
          geometry={assets.geometries.domeBottom}
          material={assets.materials.stoneMat}
          position={[0, -0.23, 0]}
          rotation={[Math.PI, 0, 0]}
        />

        {/* Simple Eridian tunic / tool belt & tool cylinder */}
        <mesh
          geometry={assets.geometries.tunic}
          material={assets.materials.tunicMat}
          position={[0, -0.02, 0]}
        />
        <mesh
          geometry={assets.geometries.toolCylinder}
          material={assets.materials.toolMat}
          position={[0.48, 0.02, 0.22]}
          rotation={[0.2, 0, 0.35]}
        />

        {/* 5 articulated spider-like legs with 3-fingered hands */}
        {LEG_INDICES.map((index) => {
          const angle = (index / ROCKY_LEG_COUNT) * Math.PI * 2;
          return (
            <group key={index} rotation={[0, angle, 0]}>
              <group
                ref={(el) => {
                  legRefs.current[index] = el;
                }}
                position={[0.48, -0.04, 0]}
              >
                <mesh
                  geometry={assets.geometries.upperLeg}
                  material={assets.materials.stoneMat}
                  position={[0.19, 0.08, 0]}
                  rotation={[0, 0, -1.18]}
                />
                <mesh
                  geometry={assets.geometries.elbow}
                  material={assets.materials.stoneMat}
                  position={[0.38, 0.16, 0]}
                />
                <mesh
                  geometry={assets.geometries.forearm}
                  material={assets.materials.stoneMat}
                  position={[0.53, -0.02, 0]}
                  rotation={[0, 0, -2.42]}
                />
                <group
                  ref={(el) => {
                    handRefs.current[index] = el;
                  }}
                  position={[0.66, -0.2, 0]}
                >
                  <mesh
                    geometry={assets.geometries.finger}
                    material={assets.materials.stoneMat}
                    position={[0.04, -0.05, 0]}
                    rotation={[0, 0, -2.5]}
                  />
                  <mesh
                    geometry={assets.geometries.finger}
                    material={assets.materials.stoneMat}
                    position={[0.03, -0.05, 0.045]}
                    rotation={[0.45, 0, -2.5]}
                  />
                  <mesh
                    geometry={assets.geometries.finger}
                    material={assets.materials.stoneMat}
                    position={[0.03, -0.05, -0.045]}
                    rotation={[-0.45, 0, -2.5]}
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

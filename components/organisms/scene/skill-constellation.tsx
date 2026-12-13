"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CanvasTexture,
  LinearFilter,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type Mesh,
} from "three";
import { LABEL_PRIORITY } from "@/features/journey/lib/label-overlap";
import type { SceneLayout } from "@/features/sky/lib/layout";
import { skillConstellation, trimmedConstellationSegment } from "@/features/sky/lib/skill-constellation";
import { drawSkillIconToCanvas, skillIconFor } from "@/features/sky/lib/skill-icons";
import { add, scale, type Vec3 } from "@/features/sky/lib/vector";
import { FadeGroup } from "@/features/journey/scene/fade";
import type { SceneLabel } from "@/features/journey/scene/labels";
import { canvasPixels } from "@/features/journey/lib/plate";

/** Constellation spread in scene units, adapted for desktop vs narrow phone screens. */
const SPREAD = {
  wide: {
    halfWidth: 94,
    halfHeightScale: 64,
    centerOffsetY: 0,
    quadBase: 18.0,
    quadRange: 3.2,
    lineGap: 5.8,
  },
  narrow: {
    halfWidth: 46,
    halfHeightScale: 54,
    centerOffsetY: -9,
    quadBase: 14.5,
    quadRange: 2.4,
    lineGap: 4.6,
  },
} as const;

/** How close the pointer must be to a logo star to highlight it, in CSS pixels. */
const HOVER_RADIUS = 28;
/** Texture resolution (px) for each skill logo star. */
const ICON_TEXTURE_SIZE = 256;
/** Portion of the star quad occupied by the crisp logo glyph (leaving room for halo & reticle). */
const ICON_GLYPH_RATIO = 0.44;

const starLogoVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const starLogoFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uBrightness;
  uniform float uHover;
  uniform float uOpacity;
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv - 0.5;
    float r = length(p);
    if (r > 0.5) discard;

    float glyph = texture2D(uMap, vUv).a;

    // Soft starlight aura hugging the logo's actual silhouette.
    float px = 0.018;
    float px2 = 0.036;
    float blur = (
      texture2D(uMap, vUv + vec2( px, 0.0)).a +
      texture2D(uMap, vUv + vec2(-px, 0.0)).a +
      texture2D(uMap, vUv + vec2(0.0,  px)).a +
      texture2D(uMap, vUv + vec2(0.0, -px)).a +
      texture2D(uMap, vUv + vec2( px,  px)).a * 0.7 +
      texture2D(uMap, vUv + vec2(-px,  px)).a * 0.7 +
      texture2D(uMap, vUv + vec2( px, -px)).a * 0.7 +
      texture2D(uMap, vUv + vec2(-px, -px)).a * 0.7 +
      texture2D(uMap, vUv + vec2( px2, 0.0)).a * 0.45 +
      texture2D(uMap, vUv + vec2(-px2, 0.0)).a * 0.45 +
      texture2D(uMap, vUv + vec2(0.0,  px2)).a * 0.45 +
      texture2D(uMap, vUv + vec2(0.0, -px2)).a * 0.45
    ) / 8.6;

    // Gentle stellar scintillation so each logo breathes subtly like starlight.
    float twinkle = 0.96 + 0.04 * sin(uTime * 1.4 + uPhase);

    // Subtle radial stellar corona + razor-delicate 4-point diffraction needles.
    float corona = exp(-r * r * 20.0) * (0.22 + 0.14 * uBrightness + 0.18 * uHover);
    float spikeH = exp(-abs(p.y) * 56.0) * exp(-abs(p.x) * 7.0);
    float spikeV = exp(-abs(p.x) * 56.0) * exp(-abs(p.y) * 7.0);
    float spikes = (spikeH + spikeV) * smoothstep(0.49, 0.10, r) * (0.16 * uBrightness + 0.22 * uHover);

    // Hairline star-chart corner reticle (echoing FrameCorners) on hover.
    vec2 ap = abs(p);
    float box = max(ap.x, ap.y);
    float minSide = min(ap.x, ap.y);
    float cornerSize = 0.34;
    float cornerLen = 0.085;
    float cornerBand = (1.0 - smoothstep(0.004, 0.011, abs(box - cornerSize)))
      * smoothstep(cornerSize - cornerLen - 0.006, cornerSize - cornerLen, minSide)
      * step(box, cornerSize + 0.012);
    float reticle = cornerBand * uHover * 0.85;

    // Starlight alabaster-lavender at rest, warming to dim star-chart amber on hover.
    float mag = mix(0.86, 1.15, uBrightness) * twinkle;
    vec3 restInk = vec3(1.06, 1.08, 1.24) * mag;
    vec3 hoverInk = vec3(1.48, 1.16, 0.58);
    vec3 glyphColor = mix(restInk, hoverInk, uHover);

    vec3 restHalo = vec3(0.58, 0.64, 1.18) * mag;
    vec3 hoverHalo = vec3(1.18, 0.86, 0.38);
    vec3 haloColor = mix(restHalo, hoverHalo, uHover);

    vec3 reticleColor = vec3(1.32, 1.05, 0.55);

    float haloAlpha = clamp(blur * (0.38 + 0.20 * uHover) + corona + spikes, 0.0, 0.9);
    float baseAlpha = max(glyph, max(haloAlpha, reticle));
    if (baseAlpha < 0.003) discard;

    vec3 col = haloColor;
    col = mix(col, reticleColor, clamp(reticle / max(baseAlpha, 1e-4), 0.0, 1.0));
    col = mix(col, glyphColor, glyph);

    gl_FragColor = vec4(col, baseAlpha * uOpacity);
  }
`;

/** The stars of the Skill Constellation, placed in the scene. */
export interface PlacedSkillConstellation {
  stars: { name: string; brightness: number; position: Vec3 }[];
  lines: [number, number][];
  narrow: boolean;
}

/** Places the Skill Constellation on its plane at the Solar System Skill Constellation Hold. */
export function placeSkillConstellation(
  layout: SceneLayout,
  skills: readonly string[],
  narrow = false,
): PlacedSkillConstellation {
  const { stars, lines } = skillConstellation(skills);
  const { center, right, up } = layout.skillPlane;
  const { halfWidth, halfHeightScale, centerOffsetY } = narrow ? SPREAD.narrow : SPREAD.wide;
  const origin = add(center, scale(up, centerOffsetY));
  return {
    stars: stars.map(({ name, brightness, x, y }) => ({
      name,
      brightness,
      position: add(
        origin,
        add(scale(right, x * halfWidth), scale(up, y * halfHeightScale)),
      ),
    })),
    lines,
    narrow,
  };
}

/**
 * Labels for every logo star of the Skill Constellation. Positioned cleanly
 * beneath each logo star; planet labels win on overlap, while an actively
 * hovered skill rises above other labels so its name always reads clearly.
 */
export function skillLabels(
  constellation: PlacedSkillConstellation,
  hovered: number | null,
): SceneLabel[] {
  const offset = constellation.narrow ? 19 : 23;
  return constellation.stars.map(({ name, position }, index) => ({
    id: `skill-${name}`,
    position,
    text: name,
    offset,
    strong: hovered === index,
    priority: hovered === index ? LABEL_PRIORITY.planet + 2 : LABEL_PRIORITY.skill,
  }));
}

/** Draws a crisp high-DPI alpha texture of a skill's logo for its 3D star billboard. */
function createSkillStarTexture(name: string): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = ICON_TEXTURE_SIZE;
  canvas.height = ICON_TEXTURE_SIZE;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, ICON_TEXTURE_SIZE, ICON_TEXTURE_SIZE);
    drawSkillIconToCanvas(ctx, skillIconFor(name), ICON_TEXTURE_SIZE, ICON_GLYPH_RATIO);
  }
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function packTrimmedLines(
  stars: PlacedSkillConstellation["stars"],
  lines: readonly [number, number][],
  gap: number,
): Float32Array {
  const coords: number[] = [];
  for (const [a, b] of lines) {
    const trimmed = trimmedConstellationSegment(stars[a].position, stars[b].position, gap);
    if (!trimmed) continue;
    coords.push(...trimmed[0], ...trimmed[1]);
  }
  return new Float32Array(coords);
}

interface SkillConstellationProps {
  constellation: PlacedSkillConstellation;
  /** The index of the currently hovered logo star, or null. */
  hovered: number | null;
  /** Whether hovering highlights a skill star: only at the Skill Constellation Hold. */
  hoverable: boolean;
  /** Called with the index of the star under the pointer, or null. */
  onHover: (index: number | null) => void;
}

/**
 * The Skill Constellation at the Solar System Hold: each skill's monochrome
 * vector logo shines as a luminous star in the constellation, joined by
 * trimmed star-chart hairlines. The HTML About Section keeps the plain list
 * of skills for screen readers and static mode.
 *
 * The scene does not take pointer events, so that the page scrolls and the
 * HTML stays clickable. Instead, it follows the pointer over the window and
 * reports the logo star nearest to it.
 */
export function SkillConstellation({
  constellation,
  hovered,
  hoverable,
  onHover,
}: SkillConstellationProps) {
  const { stars, lines, narrow } = constellation;
  const { quadBase, quadRange, lineGap } = narrow ? SPREAD.narrow : SPREAD.wide;
  const meshRefs = useRef<(Mesh | null)[]>([]);
  const hoverWeights = useRef<number[]>([]);

  const geometry = useMemo(() => new PlaneGeometry(1, 1), []);

  const linePositions = useMemo(
    () => packTrimmedLines(stars, lines, lineGap),
    [stars, lines, lineGap],
  );

  const hoveredLinePositions = useMemo(() => {
    if (hovered === null) return null;
    const incident = lines.filter(([a, b]) => a === hovered || b === hovered);
    if (incident.length === 0) return null;
    const packed = packTrimmedLines(stars, incident, lineGap);
    return packed.length > 0 ? packed : null;
  }, [stars, lines, hovered, lineGap]);

  const starMaterials = useMemo(() => {
    return stars.map((star, index) => {
      const texture = createSkillStarTexture(star.name);
      const material = new ShaderMaterial({
        vertexShader: starLogoVertexShader,
        fragmentShader: starLogoFragmentShader,
        uniforms: {
          uMap: { value: texture },
          uBrightness: { value: star.brightness },
          uHover: { value: 0 },
          uOpacity: { value: 1 },
          uTime: { value: 0 },
          uPhase: { value: index * 1.73 },
        },
        transparent: true,
        depthWrite: false,
      });
      return { texture, material };
    });
  }, [stars]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useEffect(() => {
    return () => {
      for (const { texture, material } of starMaterials) {
        texture.dispose();
        material.dispose();
      }
    };
  }, [starMaterials]);

  useHoveredStar(stars, hoverable, onHover);

  useFrame(({ camera, clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const elapsed = clock.getElapsedTime();
    const weights = hoverWeights.current;
    if (weights.length !== stars.length) {
      weights.length = stars.length;
      weights.fill(0);
    }

    for (let i = 0; i < stars.length; i++) {
      const target = hovered === i ? 1 : 0;
      const rate = target > weights[i] ? 14 : 9;
      weights[i] += (target - weights[i]) * Math.min(dt * rate, 1);
      if (weights[i] < 1e-4 && target === 0) weights[i] = 0;

      const mesh = meshRefs.current[i];
      if (!mesh) continue;
      mesh.quaternion.copy(camera.quaternion);
      const baseSize = quadBase + quadRange * stars[i].brightness;
      mesh.scale.setScalar(baseSize * (1 + 0.22 * weights[i]));

      const material = mesh.material as ShaderMaterial;
      material.uniforms.uHover.value = weights[i];
      material.uniforms.uOpacity.value = material.opacity;
      material.uniforms.uTime.value = elapsed;
    }
  });

  return (
    <FadeGroup part="skillConstellation">
      <lineSegments renderOrder={5}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[linePositions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color={[0.72, 0.68, 1.24]} transparent opacity={0.42} depthWrite={false} />
      </lineSegments>
      {hoveredLinePositions && (
        <lineSegments key={`hover-lines-${hovered}`} renderOrder={6}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[hoveredLinePositions, 3]} />
          </bufferGeometry>
          <lineBasicMaterial color={[1.25, 0.96, 0.52]} transparent opacity={0.78} depthWrite={false} />
        </lineSegments>
      )}
      {stars.map((star, index) => (
        <mesh
          key={star.name}
          ref={(el) => {
            meshRefs.current[index] = el;
          }}
          position={star.position}
          geometry={geometry}
          material={starMaterials[index].material}
          renderOrder={hovered === index ? 8 : 7}
          frustumCulled={false}
        />
      ))}
    </FadeGroup>
  );
}

/** Reports the index of the star nearest to the pointer, if it is close enough. */
function useHoveredStar(
  stars: PlacedSkillConstellation["stars"],
  enabled: boolean,
  onHover: (index: number | null) => void,
) {
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const hovered = useRef<number | null>(null);
  const projected = useRef(new Vector3());

  useEffect(() => {
    if (!enabled) return;
    const move = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
    };
    const leave = () => {
      pointer.current = null;
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      pointer.current = null;
    };
  }, [enabled]);

  useFrame(({ camera, size }) => {
    let nearest: number | null = null;
    if (enabled && pointer.current) {
      let best = HOVER_RADIUS;
      stars.forEach(({ position }, index) => {
        const point = projected.current.set(...position).project(camera);
        if (point.z > 1) return; // Behind the camera.
        const { x, y } = canvasPixels(point, size);
        // The pointer is in window pixels.
        const distance = Math.hypot(
          x + size.left - pointer.current!.x,
          y + size.top - pointer.current!.y,
        );
        if (distance < best) {
          best = distance;
          nearest = index;
        }
      });
    }
    if (nearest !== hovered.current) {
      hovered.current = nearest;
      onHover(nearest);
    }
  });
}

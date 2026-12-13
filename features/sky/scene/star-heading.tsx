"use client";

import { type RefObject, useEffect, useId, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  type Group,
  type LineSegments,
  type Points,
  type Quaternion,
  ShaderMaterial,
  Vector3,
  Vector4,
} from "three";
import type { Font } from "three-stdlib";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { sampleArrival } from "@/features/journey/lib/arrival";
import { getHeadingFonts, type HeadingLine } from "./heading-3d";
import { LABEL_OBSTACLE_MIN_OPACITY, usePlateStage } from "@/features/journey/scene/plate-stage";
import { CAMERA_FOV_DEG } from "@/features/journey/lib/hold-frame";
import { projectedPlaneRect, type PlaneRect } from "@/features/journey/lib/label-obstacles";
import type { ScreenRect } from "@/features/journey/lib/label-overlap";
import { SCALE } from "@/features/sky/lib/layout";
import {
  GATHER,
  letterHaze,
  letterLinks,
  letterStars,
  letterTint,
  linksDrawn,
  seededRandom,
  type LetterShape,
  type Ring,
} from "@/features/sky/lib/star-lettering";
import type { Vec3 } from "@/features/sky/lib/vector";

/** How far the title is from the camera: on the sky, in front of the star sphere and the horizon. */
const SKY_DISTANCE = SCALE.skyRadius * 0.85;
/** The heading sizes are given as if the title were this far away, as the other 3D headings are. */
const REFERENCE_DISTANCE = 10;
/** The real constellation lines fade out this far around the title, in units of the sky distance. */
const MASK_MARGIN = 0.012;
const MASK_FEATHER = 0.03;

/**
 * Where the Hero title is on the sky, for the real constellation lines to
 * fade out behind it. The title writes it each frame. The lines copy it into
 * their shader uniforms of the same names (`uMaskCenter` and so on).
 */
export interface SkyTextMask {
  center: Vector3;
  right: Vector3;
  up: Vector3;
  /** Left, right, bottom, top, on the plane one unit from the camera. */
  rect: Vector4;
  /** 0: no fade. 1: the lines are gone behind the title. */
  strength: number;
}

export function createSkyTextMask(): SkyTextMask {
  return {
    center: new Vector3(0, 0, -1),
    right: new Vector3(1, 0, 0),
    up: new Vector3(0, 1, 0),
    rect: new Vector4(),
    strength: 0,
  };
}

/** The shader uniforms that `SKY_TEXT_MASK_GLSL` reads. */
export function skyTextMaskUniforms() {
  return {
    uMaskCenter: { value: new Vector3(0, 0, -1) },
    uMaskRight: { value: new Vector3(1, 0, 0) },
    uMaskUp: { value: new Vector3(0, 1, 0) },
    uMaskRect: { value: new Vector4() },
    uMaskFeather: { value: MASK_FEATHER },
    uMaskStrength: { value: 0 },
  };
}

/** Copies the mask into a material made with `skyTextMaskUniforms`. */
export function applySkyTextMask(material: ShaderMaterial, mask: SkyTextMask) {
  const u = material.uniforms;
  u.uMaskCenter.value.copy(mask.center);
  u.uMaskRight.value.copy(mask.right);
  u.uMaskUp.value.copy(mask.up);
  u.uMaskRect.value.copy(mask.rect);
  u.uMaskStrength.value = mask.strength;
}

/** GLSL for `SkyTextMask`: `skyTextMask(dir)` is 1 away from the title and 0 behind it. */
export const SKY_TEXT_MASK_GLSL = /* glsl */ `
  uniform vec3 uMaskCenter;
  uniform vec3 uMaskRight;
  uniform vec3 uMaskUp;
  uniform vec4 uMaskRect;
  uniform float uMaskFeather;
  uniform float uMaskStrength;
  float skyTextMask(vec3 dir) {
    float c = dot(dir, uMaskCenter);
    if (c <= 0.0) return 1.0;
    // Where the direction meets the plane of the title, one unit from the camera.
    vec3 q = dir / c - uMaskCenter;
    float u = dot(q, uMaskRight);
    float v = dot(q, uMaskUp);
    float d = max(max(uMaskRect.x - u, u - uMaskRect.y), max(uMaskRect.z - v, v - uMaskRect.w));
    return mix(1.0, smoothstep(0.0, uMaskFeather, d), uMaskStrength);
  }
`;

const starVertexShader = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 color;
  attribute float size;
  attribute float aDelay;
  attribute float aPhase;
  uniform float uElapsed;
  uniform float uFlight;
  uniform float uTime;
  uniform float uSettle;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float t = clamp((uElapsed - aDelay) / uFlight, 0.0, 1.0);
    float p = 1.0 - pow(1.0 - t, 3.0);
    vec4 mvPosition = modelViewMatrix * vec4(mix(aStart, position, p), 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = max(size * uPixelRatio, 1.0);
    // Each star twinkles at its own pace, once the title has settled.
    float speed = 0.7 + fract(aPhase * 3.7) * 1.3;
    float twinkle = 1.0 + 0.28 * sin(uTime * speed + aPhase) * uSettle;
    vColor = color * twinkle;
    vAlpha = smoothstep(0.0, 0.35, t);
  }
`;

const starFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uSoft;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    // Stars: a solid core with a soft halo, as in StarPoints. Haze: a soft blob.
    float star = min(1.0 - smoothstep(0.3, 0.7, d) + (1.0 - d) * (1.0 - d) * 0.6, 1.0);
    float haze = exp(-d * d * 4.0) * (1.0 - d);
    gl_FragColor = vec4(vColor, mix(star, haze, uSoft) * vAlpha * uOpacity);
  }
`;

const linkVertexShader = /* glsl */ `
  attribute float aAlong;
  varying float vAlong;
  void main() {
    vAlong = aAlong;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const linkFragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uDraw;
  uniform float uOpacity;
  varying float vAlong;
  void main() {
    if (vAlong > uDraw) discard;
    gl_FragColor = vec4(uColor, uOpacity);
  }
`;

const LINK_COLOR = new Vector3(0.62, 0.7, 1);
const LINK_ALPHA = 0.08;

interface Layout {
  letters: LetterShape[];
  bounds: PlaneRect;
}

/** Lays out the lines of the title letter by letter, centered, as `Heading3D` does. */
function layoutLetters(lines: readonly HeadingLine[], size: number): Layout {
  const { regular, italic } = getHeadingFonts();
  const spaceWidth = size * 0.24;
  const lineHeight = size * 1.18;
  const totalHeight = (lines.length - 1) * lineHeight;
  const letters: LetterShape[] = [];
  const bounds: PlaneRect = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };

  lines.forEach((line, lineIndex) => {
    const placed: { font: Font; char: string; x: number; italic: boolean }[] = [];
    let cursor = 0;
    line.runs.forEach((run, runIndex) => {
      if (!run.text) return;
      if (runIndex > 0) cursor += spaceWidth;
      const font = run.italic ? italic : regular;
      const unit = size / font.data.resolution;
      for (const char of run.text) {
        const glyph = font.data.glyphs[char];
        if (char.trim()) placed.push({ font, char, x: cursor, italic: !!run.italic });
        cursor += glyph ? glyph.ha * unit : spaceWidth;
      }
    });

    const y = totalHeight / 2 - lineIndex * lineHeight - size * 0.32;
    const offset = -cursor / 2;
    for (const { font, char, x, italic: isItalic } of placed) {
      const rings: Ring[] = [];
      for (const shape of font.generateShapes(char, size)) {
        const { shape: outer, holes } = shape.extractPoints(6);
        for (const ring of [outer, ...holes]) {
          rings.push(ring.map((p) => [p.x + x + offset, p.y + y] as const));
        }
      }
      for (const ring of rings) {
        for (const [px, py] of ring) {
          bounds.left = Math.min(bounds.left, px);
          bounds.right = Math.max(bounds.right, px);
          bounds.bottom = Math.min(bounds.bottom, py);
          bounds.top = Math.max(bounds.top, py);
        }
      }
      letters.push({ rings, style: isItalic ? 1 : 0, line: lineIndex });
    }
  });

  return { letters, bounds };
}

/** How much the title shrinks to fit a narrow screen, and how many CSS pixels one unit of it covers. */
function screenFit(viewport: { width: number; height: number }, titleWidth: number, maxWidthFraction: number) {
  const tanHalf = Math.tan((CAMERA_FOV_DEG * Math.PI) / 360);
  const frustumWidth = 2 * REFERENCE_DISTANCE * tanHalf * (viewport.width / Math.max(viewport.height, 1));
  const fit = Math.min(1, (frustumWidth * maxWidthFraction) / titleWidth);
  const pxPerUnit = (viewport.height / (2 * REFERENCE_DISTANCE * tanHalf)) * fit;
  return { fit, pxPerUnit };
}

/** Rounds to steps of 8 %, so a small resize does not scatter the stars again. */
function quantize(value: number): number {
  const step = Math.log(1.08);
  return Math.exp(Math.round(Math.log(value) / step) * step);
}

function buildGeometries(layout: Layout, pxPerUnit: number, size: number) {
  const width = layout.bounds.right - layout.bounds.left;
  const stars = letterStars(layout.letters, { pxPerUnit, fontSize: size, gatherSpread: width * 0.55 });
  const haze = letterHaze(layout.letters, { pxPerUnit, fontSize: size });
  const links = letterLinks(stars, layout.letters);
  const jitter = seededRandom(3);

  const starGeometry = new BufferGeometry();
  starGeometry.setAttribute("position", new Float32BufferAttribute(stars.flatMap((s) => [s.x, s.y, 0]), 3));
  starGeometry.setAttribute("aStart", new Float32BufferAttribute(stars.flatMap((s) => [s.startX, s.startY, 0]), 3));
  starGeometry.setAttribute(
    "color",
    new Float32BufferAttribute(
      stars.flatMap((s) => letterTint(s.style, jitter()).map((c) => c * s.brightness)),
      3,
    ),
  );
  starGeometry.setAttribute("size", new Float32BufferAttribute(stars.map((s) => s.size), 1));
  starGeometry.setAttribute("aDelay", new Float32BufferAttribute(stars.map((s) => s.delay), 1));
  starGeometry.setAttribute("aPhase", new Float32BufferAttribute(stars.map((s) => s.phase), 1));

  // The haze does not travel: it fades in where the letters form, late in the gather.
  const hazeGeometry = new BufferGeometry();
  const hazePositions = haze.flatMap((h) => [h.x, h.y, 0]);
  hazeGeometry.setAttribute("position", new Float32BufferAttribute(hazePositions, 3));
  hazeGeometry.setAttribute("aStart", new Float32BufferAttribute(hazePositions, 3));
  hazeGeometry.setAttribute(
    "color",
    new Float32BufferAttribute(
      haze.flatMap((h) => letterTint(h.style, 0.5).map((c) => c * h.brightness)),
      3,
    ),
  );
  hazeGeometry.setAttribute("size", new Float32BufferAttribute(haze.map((h) => h.size), 1));
  hazeGeometry.setAttribute("aDelay", new Float32BufferAttribute(haze.map(() => 0.45 + jitter() * 0.2), 1));
  hazeGeometry.setAttribute("aPhase", new Float32BufferAttribute(haze.map(() => 0), 1));

  const linkGeometry = new BufferGeometry();
  linkGeometry.setAttribute(
    "position",
    new Float32BufferAttribute(links.flatMap((l) => [l.from[0], l.from[1], 0, l.to[0], l.to[1], 0]), 3),
  );
  linkGeometry.setAttribute("aAlong", new Float32BufferAttribute(links.flatMap((l) => [l.alongFrom, l.alongTo]), 1));

  return { starGeometry, hazeGeometry, linkGeometry };
}

function pointsMaterial(soft: boolean) {
  return new ShaderMaterial({
    vertexShader: starVertexShader,
    fragmentShader: starFragmentShader,
    uniforms: {
      uElapsed: { value: -1 },
      uFlight: { value: GATHER.flight },
      uTime: { value: 0 },
      uSettle: { value: 0 },
      uPixelRatio: { value: 1 },
      uOpacity: { value: 0 },
      uSoft: { value: soft ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

export interface StarHeadingProps {
  lines: readonly HeadingLine[];
  /** The direction of the title from the camera. */
  direction: Vec3;
  /** The orientation of the title: its local +Z faces the camera. */
  quaternion: Quaternion;
  /** The font size, as if the title were `REFERENCE_DISTANCE` away. */
  size: number;
  /** The largest share of the screen width that the title may take. */
  maxViewportWidthFraction: number;
  /** Returns the opacity `0..1` every frame, without React re-renders. */
  getOpacity: () => number;
  /** Where the title is on the sky, written here each frame for the constellation lines. */
  maskRef: RefObject<SkyTextMask>;
}

/**
 * The Hero title written in stars on the sky. Each letter is a field of
 * small stars with a bright anchor star, a faint haze under it, and a faint
 * line to the next letter. On the first visit the stars gather out of the sky
 * into the words. Then they twinkle gently. The title sits on the sky, so it
 * moves with the stars and not against them.
 *
 * The same text stays in the HTML, visually hidden, for screen readers.
 */
export function StarHeading({
  lines,
  direction,
  quaternion,
  size,
  maxViewportWidthFraction,
  getOpacity,
  maskRef,
}: StarHeadingProps) {
  const follow = useRef<Group>(null);
  const plane = useRef<Group>(null);
  const starPoints = useRef<Points>(null);
  const hazePoints = useRef<Points>(null);
  const linkLines = useRef<LineSegments>(null);
  const { gl, size: viewport } = useThree();
  const { sceneReady, arrivalRef } = useJourney();
  const layout = useMemo(() => layoutLetters(lines, size), [lines, size]);
  const titleWidth = Math.max(layout.bounds.right - layout.bounds.left, size);
  const { fit, pxPerUnit } = screenFit(viewport, titleWidth, maxViewportWidthFraction);
  const samplingPx = quantize(pxPerUnit);

  const geometries = useMemo(() => buildGeometries(layout, samplingPx, size), [layout, samplingPx, size]);
  useEffect(
    () => () => {
      geometries.starGeometry.dispose();
      geometries.hazeGeometry.dispose();
      geometries.linkGeometry.dispose();
    },
    [geometries],
  );

  const materials = useMemo(
    () => ({
      stars: pointsMaterial(false),
      haze: pointsMaterial(true),
      links: new ShaderMaterial({
        vertexShader: linkVertexShader,
        fragmentShader: linkFragmentShader,
        uniforms: { uColor: { value: LINK_COLOR }, uDraw: { value: 0 }, uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    }),
    [],
  );
  useEffect(
    () => () => {
      materials.stars.dispose();
      materials.haze.dispose();
      materials.links.dispose();
    },
    [materials],
  );

  // The time the gather starts. It plays once: coming back to the Hero only fades the title in.
  const gatherStart = useRef<number | null>(null);
  const screenRect = useRef<ScreenRect | null>(null);
  const stage = usePlateStage();
  const obstacleId = useId();
  useEffect(() => {
    if (!stage) return;
    return stage.registerLabelObstacle(obstacleId, () => screenRect.current);
  }, [stage, obstacleId]);

  const center = useMemo(() => new Vector3(...direction).normalize(), [direction]);
  const right = useMemo(() => new Vector3(1, 0, 0).applyQuaternion(quaternion), [quaternion]);
  const up = useMemo(() => new Vector3(0, 1, 0).applyQuaternion(quaternion), [quaternion]);

  useFrame(({ camera, clock }) => {
    const opacity = Math.min(Math.max(getOpacity(), 0), 1);
    const visible = opacity > 0.005;
    const sky = maskRef.current;
    screenRect.current = null;
    sky.strength = opacity;
    if (!follow.current || !plane.current || !starPoints.current || !hazePoints.current || !linkLines.current) return;
    follow.current.visible = visible;
    if (!visible) return;

    const now = clock.elapsedTime;
    // The Arrival says when the gather starts: late in the descent, or soon after the scene shows without it.
    const { gatherDelaySec } = sampleArrival(arrivalRef.current, performance.now());
    if (sceneReady && gatherDelaySec !== null) gatherStart.current ??= now + gatherDelaySec;
    // Before the gather starts, the stars wait out of sight at their start places.
    const elapsed = gatherStart.current === null ? -1 : now - gatherStart.current;
    const settle = Math.min(Math.max(elapsed - GATHER.linksTo + 0.2, 0), 1);
    for (const points of [starPoints.current, hazePoints.current]) {
      const u = (points.material as ShaderMaterial).uniforms;
      u.uElapsed.value = elapsed;
      u.uTime.value = now;
      u.uSettle.value = settle;
      u.uPixelRatio.value = gl.getPixelRatio();
      u.uOpacity.value = opacity;
    }
    const links = (linkLines.current.material as ShaderMaterial).uniforms;
    links.uDraw.value = linksDrawn(elapsed);
    links.uOpacity.value = opacity * LINK_ALPHA;

    follow.current.position.copy(camera.position);
    plane.current.quaternion.copy(quaternion);
    plane.current.scale.setScalar((SKY_DISTANCE / REFERENCE_DISTANCE) * fit);

    // The title area on the plane one unit from the camera, for the constellation lines.
    const toUnit = fit / REFERENCE_DISTANCE;
    sky.center.copy(center);
    sky.right.copy(right);
    sky.up.copy(up);
    sky.rect.set(
      layout.bounds.left * toUnit - MASK_MARGIN,
      layout.bounds.right * toUnit + MASK_MARGIN,
      layout.bounds.bottom * toUnit - MASK_MARGIN,
      layout.bounds.top * toUnit + MASK_MARGIN,
    );

    if (opacity > LABEL_OBSTACLE_MIN_OPACITY) {
      follow.current.updateMatrixWorld();
      screenRect.current = projectedPlaneRect(plane.current.matrixWorld, layout.bounds, camera, viewport);
    }
  });

  const position = useMemo(() => center.clone().multiplyScalar(SKY_DISTANCE), [center]);

  return (
    <group ref={follow} visible={false}>
      <group ref={plane} position={position}>
        <points ref={hazePoints} geometry={geometries.hazeGeometry} material={materials.haze} renderOrder={6} frustumCulled={false} />
        <lineSegments ref={linkLines} geometry={geometries.linkGeometry} material={materials.links} renderOrder={6} frustumCulled={false} />
        <points ref={starPoints} geometry={geometries.starGeometry} material={materials.stars} renderOrder={7} frustumCulled={false} />
      </group>
    </group>
  );
}

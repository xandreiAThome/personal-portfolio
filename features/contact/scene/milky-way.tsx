"use client";

import { useMemo, useRef, useState } from "react";
import { extend, useFrame, useThree, type ThreeElement } from "@react-three/fiber";
import {
  AdditiveBlending,
  DoubleSide,
  Matrix4,
  PerspectiveCamera,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Group,
  type Points,
  type Texture,
  type WebGLRenderer,
} from "three";
import { NARROW_SCREEN, useIsMobile } from "@/shared/lib/browser-support";
import { seededRandom } from "@/shared/lib/random";
import { GALACTIC_CENTER_LIGHT_YEARS, SCALE, type SceneLayout } from "@/features/sky/lib/layout";
import { cross } from "@/features/sky/lib/vector";
import { FadeGroup } from "@/features/journey/scene/fade";
import { milkyWayContactShift } from "@/features/journey/lib/anchors";
import type { SceneLabel } from "@/features/journey/scene/labels";
import { StarPoints, starPointData, type StarPoint, type StarPointData } from "@/features/sky/scene/star-points";

const LY = SCALE.galaxyPerLightYear;
const DISK_RADIUS = 50_000 * LY;
const STAR_POINTS = 26_000;
const NEBULA_POINTS = 7_500;
/**
 * The desktop Contact Hold right-shift (`milkyWayContactShift` in
 * journey/lib/anchors) ramps in only as the camera climbs out of the disk
 * toward Contact, by distance from the Sun: inside the disk, at
 * Astrophotos, the galaxy and the Sun marker keep their true positions.
 * The marker and its label move with the galaxy, so their relation to the
 * disk never changes.
 */
const CONTACT_SHIFT_START_DISTANCE = 6_000;
const CONTACT_SHIFT_FULL_DISTANCE = 18_000;

function smoothstepBetween(value: number, edge0: number, edge1: number) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** The pitch angle of the spiral arms. */
const PITCH = (13 * Math.PI) / 180;
/** The angle of the central bar from the Sun–center line, toward Galactic longitude 270° (+z). */
const BAR_ANGLE = (28 * Math.PI) / 180;
/** The length of the fade-in once the NASA map finishes loading, in seconds. */
const TEXTURE_FADE_S = 0.8;

/**
 * In the NASA/JPL-Caltech roadmap (`ssc2008-10a1`), the Galactic Center sits at
 * the middle of the square image and the Sun sits 196/1024 of the image width
 * below it (at Galactic longitude 180°). Scaling the plane by this ratio puts
 * the Galactic Center at the local origin and the Sun (`[0, 0, 0]` in scene
 * space) right on the Orion Spur.
 */
const MAP_SUN_FRACTION = 196 / 1024;
const MAP_SIZE = (GALACTIC_CENTER_LIGHT_YEARS * LY) / MAP_SUN_FRACTION;

/**
 * Four logarithmic spiral arms: two major and two minor. The galaxy turns
 * clockwise seen from the north galactic pole, and the arms trail. The phase
 * is an angle in the local frame, from +x toward +z.
 */
const ARMS = [
  { phase: 0.3, weight: 1 },
  { phase: 0.3 + Math.PI, weight: 1 },
  { phase: 0.3 + Math.PI / 2, weight: 0.55 },
  { phase: 0.3 + (3 * Math.PI) / 2, weight: 0.55 },
];

let galaxyTexture: Promise<Texture> | undefined;

/**
 * Loads the NASA Milky Way map once for the whole scene: 2048 px wide on
 * desktop and 1024 px wide on phones. Uploads to the GPU right away so the
 * Flight out of the galaxy stays smooth.
 */
function loadGalaxyTexture(gl: WebGLRenderer): Promise<Texture> {
  galaxyTexture ??= (async () => {
    const phone = window.matchMedia(`(max-width: ${NARROW_SCREEN - 1}px)`).matches;
    const map = await new TextureLoader().loadAsync(
      phone ? "/galaxy/milky-way-1024.webp" : "/galaxy/milky-way-2048.webp",
    );
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    gl.initTexture(map);
    return map;
  })();
  return galaxyTexture;
}

const diskVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const diskFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uTextureMix;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    if (uTextureMix <= 0.0 || uOpacity <= 0.001) discard;
    // Keep the flat disk map hidden while inside the galaxy (Astrophotos, where
    // uOpacity is 0.1) and at grazing angles, then bring it in smoothly as the
    // camera climbs above the galactic plane toward Contact.
    float outsideFade = smoothstep(0.14, 0.48, uOpacity);
    float tilt = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float angleFade = smoothstep(0.15, 0.42, tilt);
    float planeFade = outsideFade * angleFade;
    if (planeFade <= 0.001) discard;

    vec3 raw = texture2D(uMap, vUv).rgb;
    // Deepen midtones so dark dust lanes and inter-arm gaps sit well against
    // the midnight background, with a highlight rolloff that keeps the golden
    // bar and nucleus well below bloom threshold so inner detail stays sharp.
    vec3 graded = pow(max(raw, vec3(0.0)), vec3(1.26)) * 0.84;
    graded = graded / (1.0 + graded * 0.35);

    float r = length(vUv - 0.5) * 2.0;
    float edge = 1.0 - smoothstep(0.84, 0.99, r);
    vec3 color = graded * (uOpacity * uTextureMix * planeFade * edge);

    gl_FragColor = vec4(color, 1.0);
    // Encodes to sRGB when drawing to the screen (no bloom). With bloom, the effect pass does it.
    #include <colorspace_fragment>
  }
`;

/** The textured galactic disk material. */
class GalaxyDiskMaterial extends ShaderMaterial {
  constructor() {
    super({
      vertexShader: diskVertexShader,
      fragmentShader: diskFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uMap: { value: null },
        uOpacity: { value: 1 },
        uTextureMix: { value: 0 },
      },
    });
  }
}

const bulgeVertexShader = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const bulgeFragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  void main() {
    float ndotv = max(dot(normalize(vNormalView), normalize(vViewDir)), 0.0);
    float outer = pow(ndotv, 2.8);
    float core = pow(ndotv, 8.5);
    // Strong warm 3D bulge from inside the disk (Astrophotos, uOpacity = 0.1),
    // fading almost completely away at Contact (uOpacity = 1) so the painted
    // golden bar and nucleus in the NASA map stay crisp and un-clipped.
    float inside = 1.0 - smoothstep(0.14, 0.55, uOpacity);
    float weight = mix(uOpacity * 0.04, min(uOpacity * 3.0, 1.0), inside);
    vec3 glow = vec3(0.17, 0.115, 0.055) * outer + vec3(0.20, 0.145, 0.08) * core;
    // No #include <colorspace_fragment>: additive blending on a no-bloom sRGB
    // canvas would gamma-boost this glow before summing with the clouds/disk.
    gl_FragColor = vec4(glow * weight, 1.0);
  }
`;

/** A soft 3D volumetric glow for the central galactic bar and bulge. */
class GalacticBulgeMaterial extends ShaderMaterial {
  constructor() {
    super({
      vertexShader: bulgeVertexShader,
      fragmentShader: bulgeFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uOpacity: { value: 1 },
      },
    });
  }
}

const galaxyPointsVertexShader = /* glsl */ `
  attribute float size;
  attribute vec3 color;
  uniform float uPixelRatio;
  uniform float uWorldScale;
  uniform float uMaxPixels;
  uniform float uNearFadeStart;
  uniform float uNearFadeEnd;
  varying vec3 vColor;
  varying float vNearFade;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float depth = max(-mvPosition.z, 1.0);
    float pixels = size * uWorldScale / depth;
    gl_PointSize = clamp(pixels * uPixelRatio, 1.0, uMaxPixels * uPixelRatio);
    vColor = color;
    vNearFade = uNearFadeEnd > uNearFadeStart
      ? smoothstep(uNearFadeStart, uNearFadeEnd, depth)
      : 1.0;
  }
`;

const galaxyStarsFragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vNearFade;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = 1.0 - smoothstep(0.25, 0.65, d);
    float halo = (1.0 - d) * (1.0 - d) * 0.55;
    float alpha = min(core + halo, 1.0);
    // Keep the 3D star river vivid from inside the disk (uOpacity = 0.1) while
    // fading cleanly to 0 before Astrophotos and staying crisp at Contact (1.0).
    float inside = 1.0 - smoothstep(0.16, 0.55, uOpacity);
    float weight = mix(uOpacity, min(uOpacity * 5.2, 1.0), inside) * vNearFade;
    gl_FragColor = vec4(vColor, alpha * weight);
  }
`;

const galaxyNebulaFragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vNearFade;
  void main() {
    // Soft inside-the-disk clouds of starlight and dust that hand off smoothly
    // to the NASA texture as the camera climbs above the galactic plane.
    float inside = 1.0 - smoothstep(0.16, 0.58, uOpacity);
    float weight = min(uOpacity * 10.0, 1.0) * inside * vNearFade;
    if (weight <= 0.001) discard;
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float falloff = exp(-d * d * 2.8) * (1.0 - d * d);
    // No #include <colorspace_fragment>: gamma-encoding each small additive
    // puff on a no-bloom sRGB canvas inflates overlapping clouds ~6-10x.
    gl_FragColor = vec4(vColor * (falloff * weight), 1.0);
  }
`;

extend({ GalaxyDiskMaterial, GalacticBulgeMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    galaxyDiskMaterial: ThreeElement<typeof GalaxyDiskMaterial>;
    galacticBulgeMaterial: ThreeElement<typeof GalacticBulgeMaterial>;
  }
}

/**
 * The label of the Sun in the Milky Way. The Sun is at the scene origin,
 * shifted with the galaxy on wide screens (see `milkyWayContactShift`), so
 * the label stays on the marker. The label sits right of the Sun: the
 * contact card is on its left, and a label that touched the card would hide.
 */
export function milkyWayLabels(layout: SceneLayout, narrow: boolean): SceneLabel[] {
  return [
    {
      id: "you-are-here",
      position: milkyWayContactShift(layout, narrow),
      text: "You are here",
      side: "right",
      strong: true,
    },
  ];
}

/**
 * The Milky Way seen from inside and outside:
 * - From inside the disk (Astrophotos), a 3D golden bulge, soft volumetric
 *   spiral-arm star clouds, and a crisp 3D starfield sweep across the sky in
 *   the true galactic plane.
 * - As the camera climbs out toward Contact, the NASA/JPL-Caltech barred-spiral
 *   roadmap takes over seamlessly, layered with the 3D bulge and starfield.
 * Its center is in the true direction of Sagittarius A*, about 26,000
 * light-years from the Sun, and a marker shows where the Sun sits in the Orion
 * Spur.
 */
export function MilkyWay({ layout, particleShare }: { layout: SceneLayout; particleShare: number }) {
  const stars = useMemo(() => galaxyStarPoints(particleShare), [particleShare]);
  const nebula = useMemo(() => galaxyNebulaPoints(particleShare), [particleShare]);
  const isMobile = useIsMobile();
  const contactShift = useMemo(() => milkyWayContactShift(layout, isMobile), [layout, isMobile]);
  const offsetGroup = useRef<Group>(null);

  // Nudge the galaxy right on wide screens as the camera climbs out to the
  // Contact Hold. Phones keep the true framing, where the galaxy fits
  // above the bottom caption. The Sun marker is inside the offset group,
  // so it moves with the galaxy and stays on the same point of the disk.
  useFrame(({ camera }) => {
    const group = offsetGroup.current;
    if (!group) return;
    const ramp = smoothstepBetween(
      camera.position.length(),
      CONTACT_SHIFT_START_DISTANCE,
      CONTACT_SHIFT_FULL_DISTANCE,
    );
    group.position.set(contactShift[0] * ramp, contactShift[1] * ramp, contactShift[2] * ramp);
  });

  // Local frame: +x from the Sun toward the center (l = 0°), +y toward the
  // north galactic pole (b = +90°), +z toward l = 270°. The center is at the
  // local origin, so the Sun sits at -x, GALACTIC_CENTER_LIGHT_YEARS away: at
  // the scene origin.
  const matrix = useMemo(() => {
    const { center, towardCenter, north } = layout.galaxy;
    return new Matrix4()
      .makeBasis(
        new Vector3(...towardCenter),
        new Vector3(...north),
        new Vector3(...cross(towardCenter, north)),
      )
      .setPosition(...center);
  }, [layout]);

  return (
    <FadeGroup part="milkyWay">
      <group ref={offsetGroup}>
        <group matrix={matrix} matrixAutoUpdate={false}>
          <GalaxyDisk />
          <GalacticBulge />
          <GalaxyCloudLayer
            data={nebula}
            fragmentShader={galaxyNebulaFragmentShader}
            maxPixels={140}
            nearFade={[1400, 3200]}
          />
          <GalaxyCloudLayer data={stars} fragmentShader={galaxyStarsFragmentShader} maxPixels={7.5} />
        </group>
        <YouAreHere />
      </group>
    </FadeGroup>
  );
}

/**
 * The textured disk plane, aligned so image top (l = 0°) points along +x,
 * image left (l = 90°) along -z, image bottom (Sun, l = 180°) along -x, and
 * front normal along +y (north galactic pole).
 */
function GalaxyDisk() {
  const gl = useThree((state) => state.gl);
  const material = useRef<GalaxyDiskMaterial>(null);
  const [map, setMap] = useState<Texture>();
  const started = useRef(false);

  useFrame((_, delta) => {
    if (!started.current) {
      started.current = true;
      loadGalaxyTexture(gl).then(setMap, () => {
        // Without the map, the 3D bulge and starfield still show the galaxy.
      });
    }
    const m = material.current;
    if (!m) return;
    m.uniforms.uOpacity.value = m.opacity;
    if (map && m.uniforms.uMap.value !== map) m.uniforms.uMap.value = map;
    const mix = m.uniforms.uTextureMix;
    if (map && mix.value < 1) mix.value = Math.min(1, mix.value + delta / TEXTURE_FADE_S);
  });

  return (
    <mesh rotation={[-Math.PI / 2, 0, -Math.PI / 2]}>
      <planeGeometry args={[MAP_SIZE, MAP_SIZE]} />
      <galaxyDiskMaterial ref={material} />
    </mesh>
  );
}

/** The 3D ellipsoidal glow of the central galactic bar and nuclear bulge. */
function GalacticBulge() {
  const material = useRef<GalacticBulgeMaterial>(null);

  useFrame(() => {
    const m = material.current;
    if (!m) return;
    m.uniforms.uOpacity.value = m.opacity;
  });

  return (
    <mesh rotation={[0, -BAR_ANGLE, 0]} scale={[2300, 760, 1050]}>
      <sphereGeometry args={[1, 32, 24]} />
      <galacticBulgeMaterial ref={material} />
    </mesh>
  );
}

/** World-sized galaxy point cloud with a clamped screen-space maximum size. */
function GalaxyCloudLayer({
  data,
  fragmentShader,
  maxPixels,
  nearFade = [0, 0],
}: {
  data: StarPointData;
  fragmentShader: string;
  maxPixels: number;
  nearFade?: readonly [number, number];
}) {
  const { positions, colors, sizes } = data;
  const gl = useThree((state) => state.gl);
  const points = useRef<Points>(null);
  const [nearStart, nearEnd] = nearFade;
  const uniforms = useMemo(
    () => ({
      uPixelRatio: { value: 1 },
      uWorldScale: { value: 0 },
      uOpacity: { value: 1 },
      uMaxPixels: { value: maxPixels },
      uNearFadeStart: { value: nearStart },
      uNearFadeEnd: { value: nearEnd },
    }),
    [maxPixels, nearStart, nearEnd],
  );

  useFrame(({ camera, size }) => {
    const material = points.current?.material as ShaderMaterial | undefined;
    if (!material) return;
    const { uPixelRatio, uWorldScale, uOpacity } = material.uniforms;
    uPixelRatio.value = gl.getPixelRatio();
    uOpacity.value = material.opacity;
    if (camera instanceof PerspectiveCamera) {
      uWorldScale.value = size.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    }
  });

  return (
    <points ref={points} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
        <bufferAttribute attach="attributes-size" args={[sizes, 1]} />
      </bufferGeometry>
      <shaderMaterial
        vertexShader={galaxyPointsVertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
}

/** The Sun, in the galaxy. */
function YouAreHere() {
  const marker = useMemo(
    () => starPointData([{ position: [0, 0, 0], color: [3, 2.4, 1.2], size: 16 }]),
    [],
  );
  return <StarPoints points={marker} renderOrder={2} />;
}

/** A normal random number, by the Box-Muller method. */
function gaussian(random: () => number) {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

/**
 * A point in the central bar: a Gaussian along and across the bar, rotated by
 * `BAR_ANGLE` into the disk, with a Gaussian height scaled by `ySpread`.
 */
function barPoint(random: () => number, ySpread: number): [number, number, number] {
  const along = gaussian(random) * 1250;
  const across = gaussian(random) * 480;
  const x = along * Math.cos(BAR_ANGLE) - across * Math.sin(BAR_ANGLE);
  const z = along * Math.sin(BAR_ANGLE) + across * Math.cos(BAR_ANGLE);
  return [x, gaussian(random) * ySpread, z];
}

/**
 * A point on a spiral arm: a logarithmic spiral from `innerRadius` outward,
 * scattered by a Gaussian spread that widens with radius, with a Gaussian
 * height scaled by `ySpread`. Returns the arm and radius too, for coloring.
 */
function spiralArmPoint(
  random: () => number,
  {
    innerRadius,
    radiusExponent,
    spreadBase,
    ySpread,
  }: { innerRadius: number; radiusExponent: number; spreadBase: number; ySpread: number },
): { arm: (typeof ARMS)[number]; radius: number; point: [number, number, number] } {
  const arm = ARMS[random() < 0.67 ? Math.floor(random() * 2) : 2 + Math.floor(random() * 2)];
  const r = innerRadius + Math.pow(random(), radiusExponent) * (DISK_RADIUS - innerRadius);
  const angle = arm.phase - Math.log(r / innerRadius) / Math.tan(PITCH);
  const spread = spreadBase + r * 0.05;
  const x = r * Math.cos(angle) + gaussian(random) * spread;
  const z = r * Math.sin(angle) + gaussian(random) * spread;
  return { arm, radius: r, point: [x, gaussian(random) * ySpread, z] };
}

/**
 * Crisp 3D stars layered through the galactic bulge, spiral arms, disk, and
 * halo. Screen size is clamped so nearby stars stay jewel-like points during
 * inside-the-disk Astrophotos views instead of blowing up into wide discs.
 */
function galaxyStarPoints(share: number) {
  const random = seededRandom(7);
  const points: StarPoint[] = [];
  const count = Math.round(STAR_POINTS * share);
  const gain = STAR_POINTS / count;

  for (let i = 0; i < count; i++) {
    const kind = random();
    let x: number;
    let y: number;
    let z: number;
    let color: [number, number, number];
    let size: number;

    if (kind < 0.10) {
      // Sparse 3D bulge and bar stars so they add sparkle without whitewashing the bar map.
      [x, y, z] = barPoint(random, 340);
      const bright = random() < 0.14 ? 1.8 : 1;
      color = [0.075 * bright, 0.055 * bright, 0.032 * bright];
      size = 11 + random() * 14;
    } else if (kind < 0.72) {
      // Spiral-arm stars, young blue OB clusters, and pink H-II knots.
      const { arm, radius: r, point } = spiralArmPoint(random, {
        innerRadius: 1000,
        radiusExponent: 0.82,
        spreadBase: 75,
        ySpread: 85,
      });
      [x, y, z] = point;
      const pink = random() < 0.055;
      const bright = random() < 0.1 ? 2.2 : 1;
      const fade = arm.weight * (1 - (0.45 * r) / DISK_RADIUS);
      color = pink
        ? [0.48 * fade, 0.15 * fade, 0.30 * fade]
        : [0.19 * fade * bright, 0.24 * fade * bright, 0.38 * fade * bright];
      size = pink ? 30 : 14 + random() * 24;
    } else if (kind < 0.9) {
      // Broad disk stars across the galactic plane.
      const r = -Math.log(1 - random() * 0.96) * 3800;
      const angle = random() * Math.PI * 2;
      x = r * Math.cos(angle);
      z = r * Math.sin(angle);
      y = gaussian(random) * 120;
      const warm = random();
      color = [0.12 + warm * 0.06, 0.12 + warm * 0.03, 0.16 - warm * 0.03];
      size = 14 + random() * 22;
    } else {
      // Sparse 3D stellar halo and globular clusters above and below the disk.
      const u = random() * 2 - 1;
      const theta = random() * Math.PI * 2;
      const rad = Math.pow(random(), 1.6) * 7200;
      const s = Math.sqrt(1 - u * u);
      x = rad * s * Math.cos(theta);
      y = rad * u * 0.45;
      z = rad * s * Math.sin(theta);
      const cluster = random() < 0.04;
      color = cluster ? [0.45, 0.38, 0.26] : [0.10, 0.095, 0.09];
      size = cluster ? 34 : 14 + random() * 16;
    }

    points.push({ position: [x, y, z], color: [color[0] * gain, color[1] * gain, color[2] * gain], size });
  }
  return starPointData(points);
}

/**
 * Soft volumetric star-cloud and nebula puffs for the inside-the-disk
 * Astrophotos view: warm gold around the galactic core, blue-violet starlight
 * and rose H-II regions along the spiral arms. Fades out automatically as the
 * camera climbs above the disk and the NASA map fades in.
 */
function galaxyNebulaPoints(share: number) {
  const random = seededRandom(19);
  const points: StarPoint[] = [];
  const count = Math.round(NEBULA_POINTS * share);
  const gain = NEBULA_POINTS / count;

  for (let i = 0; i < count; i++) {
    const kind = random();
    let x: number;
    let y: number;
    let z: number;
    let color: [number, number, number];
    let size: number;

    if (kind < 0.34) {
      // Warm golden-amber clouds of the galactic core and bar.
      [x, y, z] = barPoint(random, 170);
      color = [0.015, 0.010, 0.0055];
      size = 260 + random() * 260;
    } else if (kind < 0.88) {
      // Luminous blue-violet spiral-arm star clouds and soft rose H-II regions.
      const { arm, radius: r, point } = spiralArmPoint(random, {
        innerRadius: 950,
        radiusExponent: 0.8,
        spreadBase: 100,
        ySpread: 60,
      });
      [x, y, z] = point;
      const pink = random() < 0.14;
      const fade = arm.weight * (1 - (0.4 * r) / DISK_RADIUS);
      color = pink
        ? [0.026 * fade, 0.008 * fade, 0.019 * fade]
        : [0.011 * fade, 0.0155 * fade, 0.029 * fade];
      size = (pink ? 180 : 230) + random() * 240;
    } else {
      // Faint cool-warm diffuse haze hugging the galactic plane.
      const r = -Math.log(1 - random() * 0.95) * 3600;
      const angle = random() * Math.PI * 2;
      x = r * Math.cos(angle);
      z = r * Math.sin(angle);
      y = gaussian(random) * 75;
      color = [0.008, 0.0095, 0.016];
      size = 270 + random() * 220;
    }

    points.push({ position: [x, y, z], color: [color[0] * gain, color[1] * gain, color[2] * gain], size });
  }
  return starPointData(points);
}

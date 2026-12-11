"use client";

import { useMemo, useRef, useState } from "react";
import { extend, useFrame, useThree, type ThreeElement } from "@react-three/fiber";
import {
  AdditiveBlending,
  DoubleSide,
  Matrix4,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from "three";
import { NARROW_SCREEN } from "@/lib/browser-support";
import { seededRandom } from "@/lib/random";
import { GALACTIC_CENTER_LIGHT_YEARS, SCALE, type SceneLayout } from "@/lib/sky/layout";
import { cross } from "@/lib/sky/vector";
import { FadeGroup } from "./fade";
import type { SceneLabel } from "./labels";
import { StarPoints, starPointData, type StarPoint } from "./star-points";

const LY = SCALE.galaxyPerLightYear;
const DISK_RADIUS = 50_000 * LY;
const POINTS = 18_000;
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
    float outsideFade = smoothstep(0.14, 0.42, uOpacity);
    float tilt = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float angleFade = smoothstep(0.15, 0.42, tilt);
    float planeFade = outsideFade * angleFade;
    if (planeFade <= 0.001) discard;

    vec3 raw = texture2D(uMap, vUv).rgb;
    // Deepen midtones so dark dust lanes and inter-arm gaps sit well against
    // the midnight background while keeping arms, H-II knots, and bar detail vivid.
    vec3 graded = pow(max(raw, vec3(0.0)), vec3(1.34)) * 0.85;

    float r = length(vUv - 0.5) * 2.0;
    float edge = 1.0 - smoothstep(0.84, 0.99, r);
    // Compact HDR lift at Sagittarius A* so only the nucleus blooms softly.
    float core = exp(-r * r * 320.0) * 0.42;
    vec3 color = (graded + vec3(1.0, 0.88, 0.68) * core) * (uOpacity * uTextureMix * planeFade * edge);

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
    float outer = pow(ndotv, 3.0);
    float core = pow(ndotv, 9.0);
    vec3 glow = vec3(0.16, 0.11, 0.05) * outer + vec3(0.22, 0.17, 0.10) * core;
    gl_FragColor = vec4(glow * uOpacity, 1.0);
    #include <colorspace_fragment>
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

extend({ GalaxyDiskMaterial, GalacticBulgeMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    galaxyDiskMaterial: ThreeElement<typeof GalaxyDiskMaterial>;
    galacticBulgeMaterial: ThreeElement<typeof GalacticBulgeMaterial>;
  }
}

/**
 * The label of the Sun in the Milky Way. The Sun is at the scene origin. The
 * label sits right of the Sun: the contact card is on its left, and a label
 * that touched the card would hide.
 */
export const MILKY_WAY_LABELS: SceneLabel[] = [
  { id: "you-are-here", position: [0, 0, 0], text: "You are here", side: "right", strong: true },
];

/**
 * The Milky Way seen from outside: the NASA/JPL-Caltech barred-spiral map in
 * the true galactic plane, layered with a 3D central bulge and a 3D field of
 * disk, arm, and halo stars so it keeps depth during flights and from inside
 * the disk. Its center is in the true direction of Sagittarius A*, about
 * 26,000 light-years from the Sun, and a marker shows where the Sun sits in
 * the Orion Spur.
 */
export function MilkyWay({ layout, particleShare }: { layout: SceneLayout; particleShare: number }) {
  const points = useMemo(() => galaxyPoints(particleShare), [particleShare]);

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
      <group matrix={matrix} matrixAutoUpdate={false}>
        <GalaxyDisk />
        <GalacticBulge />
        <StarPoints points={points} worldSized />
      </group>
      <YouAreHere />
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
    <mesh rotation={[0, -BAR_ANGLE, 0]} scale={[2300, 720, 1050]}>
      <sphereGeometry args={[1, 32, 24]} />
      <galacticBulgeMaterial ref={material} />
    </mesh>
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
 * The 3D stars layered over the galactic disk: crisp pinpoint stars along the
 * arms and bar, a local scatter around the Orion Spur, and a sparse spherical
 * halo of older stars and globular clusters. At a lower quality, `share` of
 * them are drawn with higher gain so the field keeps its presence.
 */
function galaxyPoints(share: number) {
  const random = seededRandom(7);
  const points: StarPoint[] = [];
  const count = Math.round(POINTS * share);
  const gain = POINTS / count;

  for (let i = 0; i < count; i++) {
    const kind = random();
    let x: number;
    let y: number;
    let z: number;
    let color: [number, number, number];
    let size: number;

    if (kind < 0.18) {
      // 3D bulge and bar stars, warm golden-amber.
      const along = gaussian(random) * 1200;
      const across = gaussian(random) * 480;
      x = along * Math.cos(BAR_ANGLE) - across * Math.sin(BAR_ANGLE);
      z = along * Math.sin(BAR_ANGLE) + across * Math.cos(BAR_ANGLE);
      y = gaussian(random) * 320;
      const bright = random() < 0.12 ? 1.8 : 1;
      color = [0.16 * bright, 0.12 * bright, 0.07 * bright];
      size = 18 + random() * 26;
    } else if (kind < 0.72) {
      // Spiral-arm stars and scattered OB clusters with genuine vertical spread.
      const arm = ARMS[random() < 0.67 ? Math.floor(random() * 2) : 2 + Math.floor(random() * 2)];
      const r = 1100 + Math.pow(random(), 0.85) * (DISK_RADIUS - 1100);
      const angle = arm.phase - Math.log(r / 1100) / Math.tan(PITCH);
      const spread = 80 + r * 0.055;
      x = r * Math.cos(angle) + gaussian(random) * spread;
      z = r * Math.sin(angle) + gaussian(random) * spread;
      y = gaussian(random) * 75;
      const pink = random() < 0.045;
      const bright = random() < 0.08 ? 2.2 : 1;
      const fade = arm.weight * (1 - (0.45 * r) / DISK_RADIUS);
      color = pink
        ? [0.45 * fade, 0.14 * fade, 0.28 * fade]
        : [0.18 * fade * bright, 0.22 * fade * bright, 0.34 * fade * bright];
      size = pink ? 28 : 14 + random() * 22;
    } else if (kind < 0.88) {
      // Broad disk stars (including around the Sun's neighborhood for inside-the-disk views).
      const r = -Math.log(1 - random() * 0.96) * 3800;
      const angle = random() * Math.PI * 2;
      x = r * Math.cos(angle);
      z = r * Math.sin(angle);
      y = gaussian(random) * 110;
      const warm = random();
      color = [0.11 + warm * 0.05, 0.11 + warm * 0.03, 0.14 - warm * 0.03];
      size = 14 + random() * 20;
    } else {
      // Sparse 3D stellar halo & globular clusters above and below the disk.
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

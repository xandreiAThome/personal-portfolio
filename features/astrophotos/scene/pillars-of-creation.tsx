"use client";

import { useMemo, useRef, useState } from "react";
import { extend, useFrame, useThree, type ThreeElement } from "@react-three/fiber";
import {
  AdditiveBlending,
  FrontSide,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type BufferGeometry,
  type Points,
  type Texture,
  type WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { NARROW_SCREEN } from "@/shared/lib/browser-support";
import { astrophotosIntroFrame } from "@/features/journey/lib/deep-sky-flight";
import { orthogonalUp } from "@/features/journey/lib/earth-to-sun";
import { seededRandom } from "@/shared/lib/random";
import { deepSkyPosition, PILLARS_OF_CREATION, type SceneLayout } from "@/features/sky/lib/layout";
import { add, cross, normalize, scale, sub, type Vec3 } from "@/features/sky/lib/vector";
import { starPointData, type StarPoint, type StarPointData } from "@/features/sky/scene/star-points";

/**
 * Scene-unit height of the normalized NASA/STScI 4-pillar 3D model at M16's
 * compressed distance, sized for the telephoto Intro Hold depth (`1350`).
 */
export const PILLARS_HEIGHT = 820;
/**
 * Gentle Z-depth compression on the 4-pillar mesh so Pillar 3 stays tucked
 * beside Pillar 2 as a cohesive reaching-hand silhouette while retaining
 * unmistakable 3D parallax.
 */
const PILLARS_DEPTH_SCALE = 0.48;
/** Length of the fade-in once the mesh and JWST map finish uploading to the GPU, in seconds. */
const REVEAL_FADE_S = 0.8;
const CLUSTER_STARS = 280;
const CAVITY_GLOW_PUFFS = 220;
const PALM_DUST_PUFFS = 420;
const SURFACE_WISP_PUFFS = 1400;

let pillarsTexturePromise: Promise<Texture> | undefined;
let pillarsGeometryPromise: Promise<BufferGeometry> | undefined;

/**
 * Loads the JWST NIRCam Pillars of Creation portrait once for the whole scene
 * (`flipY = false` to match the glTF UV convention baked into the 3D mesh).
 */
function loadPillarsTexture(gl: WebGLRenderer): Promise<Texture> {
  pillarsTexturePromise ??= (async () => {
    const phone = window.matchMedia(`(max-width: ${NARROW_SCREEN - 1}px)`).matches;
    const map = await new TextureLoader().loadAsync(
      phone ? "/nebula/pillars-1024.webp" : "/nebula/pillars-1536.webp",
    );
    map.flipY = false;
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    gl.initTexture(map);
    return map;
  })();
  return pillarsTexturePromise;
}

/**
 * Loads the decimated NASA/STScI 4-pillar 3D geometry once for the whole scene.
 */
function loadPillarsGeometry(): Promise<BufferGeometry> {
  pillarsGeometryPromise ??= (async () => {
    const gltf = await new GLTFLoader().loadAsync("/nebula/pillars-of-creation.glb");
    let found: BufferGeometry | undefined;
    gltf.scene.traverse((child) => {
      if (!found && child instanceof Mesh && child.geometry) {
        found = child.geometry as BufferGeometry;
      }
    });
    if (!found) throw new Error("No mesh geometry found in pillars-of-creation.glb");
    return found;
  })();
  return pillarsGeometryPromise;
}

const NOISE_GLSL = /* glsl */ `
  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash3(i + vec3(0, 0, 0)), hash3(i + vec3(1, 0, 0)), f.x),
        mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x),
        f.y
      ),
      mix(
        mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
        mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x),
        f.y
      ),
      f.z
    );
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    v += 0.55 * noise3(p);
    v += 0.28 * noise3(p * 2.07 + vec3(3.1, 1.7, 4.3));
    v += 0.17 * noise3(p * 4.19 + vec3(7.4, 2.9, 1.2));
    return v;
  }
`;

const coreVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vLocalPos = position;
    vLocalNormal = normalize(normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const coreFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uHasMap;
  uniform float uOpacity;
  uniform float uReveal;
  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  ${NOISE_GLSL}

  void main() {
    if (uOpacity <= 0.001 || uReveal <= 0.001) discard;

    vec3 nView = normalize(vNormalView);
    vec3 vDir = normalize(vViewDir);
    vec3 nLocal = normalize(vLocalNormal);

    float ndotv = clamp(abs(dot(nView, vDir)), 0.0, 1.0);
    float fbm = fbm3(vLocalPos * 14.0);
    float fineFbm = fbm3(vLocalPos * 30.0 + vec3(1.4, 5.2, 2.7));

    // Ionizing OB star cluster NGC 6611 sits above-left of the pillars.
    vec3 obLightDir = normalize(vec3(-0.34, 0.86, 0.38));
    float obFacing = clamp(dot(nLocal, obLightDir) * 0.5 + 0.5, 0.0, 1.0);
    float topExposure = smoothstep(-0.30, 0.44, vLocalPos.y);

    // Rich 3D procedural dusty copper/mahogany base for steep side flanks so
    // side viewing angles show organic dust rather than stretched front UVs.
    vec3 deepDust = vec3(0.055, 0.022, 0.014);
    vec3 warmCopper = vec3(0.42, 0.21, 0.10);
    vec3 sunlitOchre = vec3(0.76, 0.50, 0.22);
    vec3 procColor = mix(deepDust, warmCopper, smoothstep(0.22, 0.72, fbm * 0.7 + obFacing * 0.4));
    procColor = mix(procColor, sunlitOchre, pow(obFacing, 2.2) * topExposure * (0.45 + 0.55 * fineFbm));

    // Calibrated front-projected JWST NIRCam texture blended smoothly onto side flanks.
    vec3 baseColor = procColor;
    if (uHasMap > 0.5) {
      vec3 jwst = texture2D(uMap, vUv).rgb;
      jwst = pow(max(jwst, vec3(0.0)), vec3(1.12)) * 1.02;
      jwst = jwst / (1.0 + jwst * 0.20);
      float frontWeight = smoothstep(0.05, 0.38, abs(nLocal.z));
      baseColor = mix(procColor, jwst, frontWeight);
    }

    // Subtle depth separation across the four pillars + organic dust grain.
    float depthTint = smoothstep(-0.55, 0.55, vLocalPos.z);
    baseColor *= mix(0.84, 1.06, depthTint);
    baseColor *= 0.88 + 0.24 * fineFbm;

    // Soft internal photo-evaporation scatter: peaks gently just inside the
    // silhouette and tapers to 0 at the very edge (never a hard contour line).
    float innerRim = pow(1.0 - ndotv, 1.45) * smoothstep(0.02, 0.32, ndotv);
    vec3 cyanRim = vec3(0.22, 0.68, 0.84);
    vec3 goldRim = vec3(0.92, 0.56, 0.20);
    vec3 rimColor = mix(goldRim, cyanRim, smoothstep(0.02, 0.40, vLocalPos.y) * 0.78);
    float rimStrength = innerRim * (0.22 + 0.78 * obFacing * (0.35 + 0.65 * topExposure)) * (0.65 + 0.55 * fbm);

    vec3 color = baseColor + rimColor * rimStrength * 0.55;

    // Feather outer silhouette and dissolve the rounded bottom bases smoothly
    // into the warm lower palm dust cloud.
    float edgeFeather = smoothstep(0.04, 0.44, ndotv + (fbm - 0.5) * 0.24);
    float baseFade = smoothstep(-0.48, -0.22, vLocalPos.y + (fbm - 0.5) * 0.14);
    float alpha = edgeFeather * baseFade * 0.96 * uOpacity * uReveal;
    if (alpha <= 0.005) discard;

    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

/** Soft volumetric glow anchored on the 3D pillars: peaks inward, zero at edges. */
const glowVertexShader = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vLocalPos = position;
    vLocalNormal = normalize(normal);
    vec3 expanded = position + normalize(normal) * 0.022;
    vec4 mvPos = modelViewMatrix * vec4(expanded, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const glowFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uReveal;
  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  ${NOISE_GLSL}

  void main() {
    if (uOpacity <= 0.001 || uReveal <= 0.001) discard;

    vec3 nView = normalize(vNormalView);
    vec3 vDir = normalize(vViewDir);
    vec3 nLocal = normalize(vLocalNormal);

    float ndotv = max(dot(nView, vDir), 0.0);
    // Volumetric falloff (like GalacticBulge): zero at silhouette, soft glow inside.
    float body = pow(ndotv, 2.4);
    float fbm = fbm3(vLocalPos * 12.0 + vec3(4.1, 1.2, 6.8));

    vec3 obLightDir = normalize(vec3(-0.34, 0.86, 0.38));
    float obFacing = clamp(dot(nLocal, obLightDir) * 0.5 + 0.5, 0.0, 1.0);
    float topExposure = smoothstep(-0.34, 0.44, vLocalPos.y);
    float baseFade = smoothstep(-0.48, -0.22, vLocalPos.y + (fbm - 0.5) * 0.14);

    vec3 cyanGas = vec3(0.10, 0.34, 0.48);
    vec3 amberGas = vec3(0.42, 0.22, 0.08);
    vec3 tint = mix(amberGas, cyanGas, smoothstep(-0.08, 0.34, vLocalPos.y));

    float glow = body * (0.35 + 0.65 * obFacing) * (0.35 + 0.65 * topExposure) * (0.65 + 0.55 * fbm) * baseFade;
    vec3 color = tint * (glow * 0.42 * uOpacity * uReveal);

    gl_FragColor = vec4(color, 1.0);
  }
`;

class PillarsCoreMaterial extends ShaderMaterial {
  constructor() {
    super({
      vertexShader: coreVertexShader,
      fragmentShader: coreFragmentShader,
      transparent: true,
      depthWrite: true,
      side: FrontSide,
      uniforms: {
        uMap: { value: null },
        uHasMap: { value: 0 },
        uOpacity: { value: 1 },
        uReveal: { value: 0 },
      },
    });
  }
}

class PillarsGlowMaterial extends ShaderMaterial {
  constructor() {
    super({
      vertexShader: glowVertexShader,
      fragmentShader: glowFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: FrontSide,
      uniforms: {
        uOpacity: { value: 1 },
        uReveal: { value: 0 },
      },
    });
  }
}

const cloudPointsVertexShader = /* glsl */ `
  attribute float size;
  attribute vec3 color;
  uniform float uPixelRatio;
  uniform float uWorldScale;
  uniform float uMaxPixels;
  varying vec3 vColor;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float depth = max(-mvPosition.z, 1.0);
    float pixels = size * uWorldScale / depth;
    gl_PointSize = clamp(pixels * uPixelRatio, 1.0, uMaxPixels * uPixelRatio);
    vColor = color;
  }
`;

const nebulaPuffFragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() {
    if (uOpacity <= 0.001) discard;
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float falloff = exp(-d * d * 4.4) * (1.0 - d * d);
    gl_FragColor = vec4(vColor * (falloff * uOpacity), 1.0);
  }
`;

const clusterStarFragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() {
    if (uOpacity <= 0.001) discard;
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = 1.0 - smoothstep(0.24, 0.62, d);
    float halo = (1.0 - d) * (1.0 - d) * 0.58;
    float alpha = min(core + halo, 1.0);
    gl_FragColor = vec4(vColor, alpha * uOpacity);
  }
`;

extend({ PillarsCoreMaterial, PillarsGlowMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    pillarsCoreMaterial: ThreeElement<typeof PillarsCoreMaterial>;
    pillarsGlowMaterial: ThreeElement<typeof PillarsGlowMaterial>;
  }
}

/**
 * The local frame of the Pillars of Creation anchored at M16's true sky
 * position: oriented to face the Astrophotos Intro Hold camera directly with a
 * subtle low-angle upward pitch (~7.5°) and slight inward yaw (~5°) so Pillar 3
 * tucks beside Pillar 2 and the columns read together as a reaching hand.
 */
export function pillarsFrame(layout: SceneLayout) {
  const center = deepSkyPosition(layout, PILLARS_OF_CREATION);
  const intro = astrophotosIntroFrame(layout, false);
  const toCam = normalize(sub(intro.position, center));
  const baseY = orthogonalUp(scale(toCam, -1), intro.up);
  const baseX = normalize(cross(baseY, toCam));

  // Gentle inward yaw pulls foreground Pillar 3 snugly alongside Pillar 2.
  const yaw = (-5 * Math.PI) / 180;
  const yawZ = normalize(add(scale(toCam, Math.cos(yaw)), scale(baseX, Math.sin(yaw))));
  const localX = normalize(cross(baseY, yawZ));

  // Subtle low-angle upward tilt so the viewer looks gently up into the reaching fingers.
  const pitch = (7.5 * Math.PI) / 180;
  const localZ = normalize(add(scale(yawZ, Math.cos(pitch)), scale(baseY, Math.sin(pitch))));
  const localY = normalize(cross(localZ, localX));

  return { center, localX, localY, localZ };
}

/**
 * Anchor point for the quiet `"Pillars of Creation · M16"` sky label: just
 * beneath the base of the pillars so it reads like an atlas caption without
 * crossing the towers.
 */
export function pillarsLabelPosition(layout: SceneLayout): Vec3 {
  const { center, localY } = pillarsFrame(layout);
  return sub(center, scale(localY, PILLARS_HEIGHT * 0.43));
}

/**
 * The Pillars of Creation inside the Eagle Nebula (M16 / NGC 6611), anchored
 * in its true J2000 direction from Earth (ADR 0002):
 * - Official NASA/STScI 4-pillar 3D model (Leah Hustak & Ralf Crawford, built
 *   from ESO VLT MUSE 3D spectroscopy + Hubble + JWST) shaded as a volumetric
 *   dust & photo-evaporating gas nebula with calibrated JWST NIRCam color.
 * - Soft surface-sampled 3D gas wisps hugging the 4 pillars to dissolve hard
 *   polygon silhouettes into organic billowing interstellar dust.
 * - A soft surrounding Eagle Nebula (IC 4703) ionized cavity glow and a 3D
 *   cloud of embedded NGC 6611 cluster stars spanning full depth in Z.
 */
export function PillarsOfCreation({
  layout,
  particleShare,
}: {
  layout: SceneLayout;
  particleShare: number;
}) {
  const matrix = useMemo(() => {
    const { center, localX, localY, localZ } = pillarsFrame(layout);
    return new Matrix4()
      .makeBasis(new Vector3(...localX), new Vector3(...localY), new Vector3(...localZ))
      .setPosition(...center);
  }, [layout]);

  const cavity = useMemo(() => eagleNebulaCavityPoints(particleShare), [particleShare]);
  const palmDust = useMemo(() => pillarsPalmDustPoints(particleShare), [particleShare]);
  const stars = useMemo(() => ngc6611ClusterStars(particleShare), [particleShare]);

  return (
    <group matrix={matrix} matrixAutoUpdate={false}>
      <NebulaPointLayer data={cavity} fragmentShader={nebulaPuffFragmentShader} maxPixels={220} renderOrder={0} />
      <PillarsVolumetricModel particleShare={particleShare} />
      <NebulaPointLayer data={palmDust} fragmentShader={nebulaPuffFragmentShader} maxPixels={120} renderOrder={3} />
      <NebulaPointLayer data={stars} fragmentShader={clusterStarFragmentShader} maxPixels={9.5} renderOrder={4} />
    </group>
  );
}

function PillarsVolumetricModel({ particleShare }: { particleShare: number }) {
  const gl = useThree((state) => state.gl);
  const coreMat = useRef<PillarsCoreMaterial>(null);
  const glowMat = useRef<PillarsGlowMaterial>(null);
  const [geometry, setGeometry] = useState<BufferGeometry>();
  const [map, setMap] = useState<Texture>();
  const started = useRef(false);

  const surfaceWisps = useMemo(
    () => (geometry ? sampleSurfaceWisps(geometry, particleShare) : null),
    [geometry, particleShare],
  );

  useFrame((_, delta) => {
    if (!started.current) {
      started.current = true;
      loadPillarsGeometry().then(setGeometry, () => {
        // Without the GLB, the cavity glow and NGC 6611 cluster still mark M16.
      });
      loadPillarsTexture(gl).then(setMap, () => {
        // Without the map, the 3D shader falls back to procedural dusty shading.
      });
    }

    const core = coreMat.current;
    if (core) {
      core.uniforms.uOpacity.value = core.opacity;
      // Only write depth while strongly visible so fading out toward Contact stays clean.
      core.depthWrite = core.opacity > 0.25;
      if (map && core.uniforms.uMap.value !== map) {
        core.uniforms.uMap.value = map;
        core.uniforms.uHasMap.value = 1;
      }
      const reveal = core.uniforms.uReveal;
      if (geometry && reveal.value < 1) {
        reveal.value = Math.min(1, reveal.value + delta / REVEAL_FADE_S);
      }
    }

    const glow = glowMat.current;
    if (glow) {
      glow.uniforms.uOpacity.value = glow.opacity;
      const reveal = glow.uniforms.uReveal;
      if (geometry && reveal.value < 1) {
        reveal.value = Math.min(1, reveal.value + delta / REVEAL_FADE_S);
      }
    }
  });

  if (!geometry) return null;

  return (
    <group>
      <group scale={[PILLARS_HEIGHT, PILLARS_HEIGHT, PILLARS_HEIGHT * PILLARS_DEPTH_SCALE]}>
        <mesh geometry={geometry} renderOrder={1}>
          <pillarsCoreMaterial ref={coreMat} />
        </mesh>
        <mesh geometry={geometry} renderOrder={2}>
          <pillarsGlowMaterial ref={glowMat} />
        </mesh>
      </group>
      {surfaceWisps && (
        <NebulaPointLayer
          data={surfaceWisps}
          fragmentShader={nebulaPuffFragmentShader}
          maxPixels={72}
          renderOrder={3}
        />
      )}
    </group>
  );
}

/**
 * Samples soft 3D wispy gas and dust puffs directly along the vertices of the
 * NASA/STScI 4-pillar mesh so the silhouette edges and bases billow softly in
 * true 3D lockstep with the geometry.
 */
function sampleSurfaceWisps(geometry: BufferGeometry, share: number): StarPointData {
  const posAttr = geometry.getAttribute("position");
  const normAttr = geometry.getAttribute("normal");
  const vCount = posAttr.count;
  const random = seededRandom(109);
  const count = Math.max(1, Math.round(SURFACE_WISP_PUFFS * share));
  const gain = SURFACE_WISP_PUFFS / count;
  const points: StarPoint[] = [];

  for (let i = 0; i < count; i++) {
    const idx = Math.floor(random() * vCount);
    const vx = posAttr.getX(idx);
    const vy = posAttr.getY(idx);
    const vz = posAttr.getZ(idx);
    const nx = normAttr ? normAttr.getX(idx) : 0;
    const ny = normAttr ? normAttr.getY(idx) : 1;
    const nz = normAttr ? normAttr.getZ(idx) : 0;

    // Slight outward offset along the surface normal creates a fuzzy photo-evaporating sheath.
    const lift = (0.004 + random() * 0.030) * PILLARS_HEIGHT;
    const jitter = 9;
    const x = vx * PILLARS_HEIGHT + nx * lift + (random() - 0.5) * jitter;
    const y = vy * PILLARS_HEIGHT + ny * lift + (random() - 0.5) * jitter;
    const z = vz * PILLARS_HEIGHT * PILLARS_DEPTH_SCALE + nz * lift * PILLARS_DEPTH_SCALE + (random() - 0.5) * jitter;

    // Ionized cyan-teal wisps along the upper pillar crests; warm ochre/copper dust below.
    const heightT = Math.min(Math.max((vy + 0.42) / 0.86, 0), 1);
    const obFacing = Math.max(0, (-0.34 * nx + 0.86 * ny + 0.38 * nz) * 0.5 + 0.5);
    const isCyan = heightT > 0.45 && random() < heightT * 0.72;
    const intensity = (0.38 + 0.62 * obFacing) * (0.011 + random() * 0.009) * gain;
    const color: Vec3 = isCyan
      ? [0.22 * intensity, 0.68 * intensity, 0.88 * intensity]
      : [0.85 * intensity, 0.48 * intensity, 0.22 * intensity];
    // Larger soft dust clouds near the base help dissolve the lower edges seamlessly.
    const baseBoost = vy < -0.22 ? 1.45 : 1.0;
    const size = (28 + random() * 44) * baseBoost;
    points.push({ position: [x, y, z], color, size });
  }
  return starPointData(points);
}

function NebulaPointLayer({
  data,
  fragmentShader,
  maxPixels,
  renderOrder,
}: {
  data: StarPointData;
  fragmentShader: string;
  maxPixels: number;
  renderOrder: number;
}) {
  const { positions, colors, sizes } = data;
  const gl = useThree((state) => state.gl);
  const points = useRef<Points>(null);
  const uniforms = useMemo(
    () => ({
      uPixelRatio: { value: 1 },
      uWorldScale: { value: 0 },
      uOpacity: { value: 1 },
      uMaxPixels: { value: maxPixels },
    }),
    [maxPixels],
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
    <points ref={points} renderOrder={renderOrder} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
        <bufferAttribute attach="attributes-size" args={[sizes, 1]} />
      </bufferGeometry>
      <shaderMaterial
        vertexShader={cloudPointsVertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
      />
    </points>
  );
}

function gaussian(random: () => number) {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

/**
 * Soft warm copper/mahogany dust cloud forming the lower "palm" base beneath
 * Pillars 1B, 2, and 3 so the three columns rise as one unified reaching hand.
 */
function pillarsPalmDustPoints(share: number): StarPointData {
  const random = seededRandom(163);
  const count = Math.max(1, Math.round(PALM_DUST_PUFFS * share));
  const gain = PALM_DUST_PUFFS / count;
  const points: StarPoint[] = [];

  for (let i = 0; i < count; i++) {
    // Concentrated across the lower trunk bridge from Pillar 1B through Pillar 2 toward Pillar 3.
    const rightBridge = random() < 0.32;
    const x = (rightBridge ? 0.14 + gaussian(random) * 0.10 : -0.02 + gaussian(random) * 0.15) * PILLARS_HEIGHT;
    const y = (rightBridge ? -0.18 + gaussian(random) * 0.11 : -0.32 + gaussian(random) * 0.12) * PILLARS_HEIGHT;
    const z = (rightBridge ? 0.10 + gaussian(random) * 0.12 : -0.02 + gaussian(random) * 0.14) * PILLARS_HEIGHT * PILLARS_DEPTH_SCALE;
    const warmGold = random() < 0.28;
    const intensity = (0.010 + random() * 0.008) * gain;
    const color: Vec3 = warmGold
      ? [0.95 * intensity, 0.56 * intensity, 0.22 * intensity]
      : [0.68 * intensity, 0.32 * intensity, 0.15 * intensity];
    const size = 70 + random() * 88;
    points.push({ position: [x, y, z], color, size });
  }
  return starPointData(points);
}

/**
 * Silky ionized-gas cavity glow behind and around the 3D pillars, echoing the
 * Eagle Nebula's teal-blue backdrop and warm ochre base dust.
 */
function eagleNebulaCavityPoints(share: number): StarPointData {
  const random = seededRandom(41);
  const count = Math.max(1, Math.round(CAVITY_GLOW_PUFFS * share));
  const gain = CAVITY_GLOW_PUFFS / count;
  const points: StarPoint[] = [];

  for (let i = 0; i < count; i++) {
    const warm = random() < 0.36;
    const x = gaussian(random) * (PILLARS_HEIGHT * (warm ? 0.22 : 0.27));
    const y = gaussian(random) * (PILLARS_HEIGHT * (warm ? 0.20 : 0.27)) + (warm ? -115 : 70);
    const z = warm ? -40 + gaussian(random) * 140 : -220 - random() * 180;
    const color: Vec3 = warm
      ? [0.014 * gain, 0.0085 * gain, 0.0042 * gain]
      : [0.007 * gain, 0.016 * gain, 0.025 * gain];
    const size = 250 + random() * 280;
    points.push({ position: [x, y, z], color, size });
  }
  return starPointData(points);
}

/**
 * 3D stars of the young open cluster NGC 6611 and embedded protostars woven
 * around and between all four 3D pillars across full Z depth.
 */
function ngc6611ClusterStars(share: number): StarPointData {
  const random = seededRandom(73);
  const count = Math.max(1, Math.round(CLUSTER_STARS * share));
  const points: StarPoint[] = [];

  for (let i = 0; i < count; i++) {
    const kind = random();
    let x: number;
    let y: number;
    let z: number;
    let color: Vec3;
    let size: number;

    if (kind < 0.30) {
      // Hot blue-white OB stars of NGC 6611 ionizing the pillars from upper-left.
      x = -105 + gaussian(random) * 235;
      y = 190 + gaussian(random) * 195;
      z = -180 + random() * 440;
      const bright = random() < 0.16 ? 1.55 : 0.72 + random() * 0.45;
      color = [0.78 * bright, 0.9 * bright, 1.14 * bright];
      size = 2.6 + random() * 4.4;
    } else if (kind < 0.58) {
      // Warm amber/crimson newborn protostars woven among the 4 pillar volumes.
      x = gaussian(random) * 185;
      y = -15 + gaussian(random) * 260;
      z = -200 + random() * 480;
      const glint = random() < 0.2 ? 1.5 : 0.78 + random() * 0.38;
      color = [1.2 * glint, 0.68 * glint, 0.42 * glint];
      size = 2.4 + random() * 3.8;
    } else {
      // Surrounding Eagle Nebula field stars across foreground and background depth.
      x = gaussian(random) * (PILLARS_HEIGHT * 0.56);
      y = gaussian(random) * (PILLARS_HEIGHT * 0.52);
      z = -340 + random() * 680;
      const warm = random();
      const dim = 0.42 + random() * 0.48;
      color = [(0.75 + warm * 0.25) * dim, (0.78 + warm * 0.12) * dim, (0.95 - warm * 0.22) * dim];
      size = 1.9 + random() * 3.2;
    }

    points.push({ position: [x, y, z], color, size });
  }
  return starPointData(points);
}

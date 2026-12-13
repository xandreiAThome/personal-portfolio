"use client";

import { useMemo, useRef, useState } from "react";
import { extend, useFrame, useThree, type ThreeElement } from "@react-three/fiber";
import {
  Matrix4,
  Quaternion,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from "three";
import type { SkyPosition } from "@/features/sky/lib/coordinates";
import type { PlanetName } from "@/features/sky/lib/planets";
import { cross, normalize, sub, type Vec3 } from "@/features/sky/lib/vector";

/** The length of the crossfade from the plain globe to the textured planet, in seconds. */
const TEXTURE_FADE_S = 0.8;

interface PlanetMap {
  /** The equirectangular map, with latitude 90° N at the top. See public/planets/README.md. */
  url: string;
  /** The north pole of the planet's spin axis (IAU 2015), in equatorial coordinates. */
  north: SkyPosition;
  /** The color of the plain globe until the map arrives. */
  placeholder: Vec3;
  /**
   * How much brighter than the lit map to draw the planet. Above 1, its
   * brightest parts pass the bloom threshold and get a soft glow, so a disc
   * a few pixels wide still stands out in the view.
   */
  gain: number;
  /** How much light the night side gets, from 0 to 1, so the map still shows there. */
  fill: number;
}

/**
 * The inner planets are only a few pixels wide in the Solar System view, and
 * the view sees mostly their night side, so they get more fill light than
 * Jupiter. Their gains differ because their maps differ in brightness.
 */
const INNER_PLANET_FILL = 0.65;

/** The planets that show in the Solar System view, with their maps. The others stay bright dots. */
export const PLANET_MAPS: Partial<Record<PlanetName, PlanetMap>> = {
  Mercury: {
    url: "/planets/mercury-1024.webp",
    north: { ra: 281.0103, dec: 61.4155 },
    placeholder: [0.45, 0.42, 0.38],
    gain: 2,
    fill: INNER_PLANET_FILL,
  },
  Venus: {
    url: "/planets/venus-1024.webp",
    north: { ra: 272.76, dec: 67.16 },
    placeholder: [0.55, 0.42, 0.2],
    gain: 1.2,
    fill: INNER_PLANET_FILL,
  },
  Earth: {
    url: "/earth/earth-day-2048.webp",
    north: { ra: 0, dec: 90 },
    placeholder: [0.12, 0.25, 0.5],
    gain: 2.6,
    fill: INNER_PLANET_FILL,
  },
  Mars: {
    url: "/planets/mars-1024.webp",
    north: { ra: 317.269202, dec: 54.432516 },
    placeholder: [0.45, 0.18, 0.1],
    gain: 2,
    fill: INNER_PLANET_FILL,
  },
  Jupiter: {
    url: "/planets/jupiter-2048.webp",
    north: { ra: 268.056595, dec: 64.495303 },
    placeholder: [0.62, 0.5, 0.38],
    gain: 1,
    fill: 0.3,
  },
};

const textures = new Map<string, Promise<Texture>>();

/** Loads a map once and sends it to the GPU at once, so the first sight of the planet does not stall a Flight. */
function loadPlanetTexture(gl: WebGLRenderer, url: string): Promise<Texture> {
  let texture = textures.get(url);
  if (!texture) {
    texture = (async () => {
      const map = await new TextureLoader().loadAsync(url);
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
      gl.initTexture(map);
      return map;
    })();
    textures.set(url, texture);
  }
  return texture;
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uSun;
  uniform float uOpacity;
  uniform float uTextureMix;
  uniform vec3 uPlaceholder;
  uniform float uGain;
  uniform float uFill;
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vec3 n = normalize(vNormal);
    vec3 view = normalize(cameraPosition - vWorld);
    float light = max(dot(n, uSun), 0.0);
    // Darker toward the edge of the disc.
    float limb = mix(0.55, 1.0, sqrt(max(dot(n, view), 0.0)));

    // The plain globe until the map arrives.
    vec3 surface = uPlaceholder;
    if (uTextureMix > 0.0) {
      surface = mix(surface, texture2D(uMap, vUv).rgb, uTextureMix);
    }
    // A soft fill keeps the night side readable: the Solar System view looks
    // toward the Sun, so the planets show mostly their night side.
    // With a gain of 1 it stays below 1, so the bloom pass leaves the disc sharp.
    vec3 color = surface * limb * (uFill + (1.0 - uFill) * light) * uGain;
    gl_FragColor = vec4(color, uOpacity);
    // Encodes to sRGB when drawing to the screen (no bloom). With bloom, the effect pass does it.
    #include <colorspace_fragment>
  }
`;

/** The material of a textured planet. */
class PlanetMaterial extends ShaderMaterial {
  constructor(sunDirection: Vec3, { placeholder, gain, fill }: PlanetMap) {
    super({
      vertexShader,
      fragmentShader,
      transparent: true,
      uniforms: {
        uSun: { value: new Vector3(...sunDirection) },
        uOpacity: { value: 1 },
        uTextureMix: { value: 0 },
        uPlaceholder: { value: new Vector3(...placeholder) },
        uGain: { value: gain },
        uFill: { value: fill },
        uMap: { value: null },
      },
    });
  }
}

extend({ PlanetMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    planetMaterial: ThreeElement<typeof PlanetMaterial>;
  }
}

/** The rotation that puts the +y axis of a `SphereGeometry` on the planet's north pole. */
function poleRotation(north: Vec3): Quaternion {
  const y = normalize(north);
  const helper: Vec3 = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const x = normalize(cross(helper, y));
  const z = cross(x, y);
  const basis = new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z));
  return new Quaternion().setFromRotationMatrix(basis);
}

/**
 * A planet with its NASA map, lit by the Sun and turned so its equator lies
 * true. It loads the map after the scene drew its first frame, and shows a
 * plain globe until then. A parent `FadeGroup` sets the material's
 * `opacity`, and this component passes it to the shader.
 */
export function PlanetSurface({
  map: planetMap,
  position,
  radius,
  sun,
  north,
}: {
  map: PlanetMap;
  position: Vec3;
  radius: number;
  /** The Sun's scene position. */
  sun: Vec3;
  /** The scene direction of the planet's north pole. */
  north: Vec3;
}) {
  const gl = useThree((state) => state.gl);
  const material = useRef<PlanetMaterial>(null);
  const [map, setMap] = useState<Texture>();
  const started = useRef(false);
  const sunDirection = useMemo(() => normalize(sub(sun, position)), [sun, position]);
  const rotation = useMemo(() => poleRotation(north), [north]);

  useFrame((_, delta) => {
    if (!started.current) {
      started.current = true;
      loadPlanetTexture(gl, planetMap.url).then(setMap, () => {
        // Without the map, the plain globe stays.
      });
    }
    const m = material.current;
    if (!m) return;
    m.uniforms.uOpacity.value = m.opacity;
    m.uniforms.uSun.value.set(...sunDirection);
    if (map && m.uniforms.uMap.value !== map) m.uniforms.uMap.value = map;
    const mix = m.uniforms.uTextureMix;
    if (map && mix.value < 1) mix.value = Math.min(1, mix.value + delta / TEXTURE_FADE_S);
  });

  return (
    <mesh position={position} quaternion={rotation}>
      <sphereGeometry args={[radius, 64, 48]} />
      <planetMaterial ref={material} args={[sunDirection, planetMap]} />
    </mesh>
  );
}

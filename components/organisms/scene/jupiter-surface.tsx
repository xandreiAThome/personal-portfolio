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
import { cross, normalize, sub, type Vec3 } from "@/lib/sky/vector";

/** The length of the crossfade from the plain globe to the textured Jupiter, in seconds. */
const TEXTURE_FADE_S = 0.8;

/** The north pole of Jupiter's spin axis (IAU 2015), in equatorial coordinates. */
export const JUPITER_NORTH_POLE = { ra: 268.056595, dec: 64.495303 } as const;

let jupiterTexture: Promise<Texture> | undefined;

/** Loads the NASA map once and sends it to the GPU at once, so the first sight of Jupiter does not stall a Flight. */
function loadJupiterTexture(gl: WebGLRenderer): Promise<Texture> {
  jupiterTexture ??= (async () => {
    const map = await new TextureLoader().loadAsync("/jupiter/jupiter-2048.webp");
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    gl.initTexture(map);
    return map;
  })();
  return jupiterTexture;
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
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vec3 n = normalize(vNormal);
    vec3 view = normalize(cameraPosition - vWorld);
    float light = max(dot(n, uSun), 0.0);
    // Gas giants darken toward the edge of the disc.
    float limb = mix(0.55, 1.0, sqrt(max(dot(n, view), 0.0)));

    // The plain tan globe until the map arrives.
    vec3 surface = vec3(0.62, 0.5, 0.38);
    if (uTextureMix > 0.0) {
      surface = mix(surface, texture2D(uMap, vUv).rgb, uTextureMix);
    }
    // Kept below 1, so the bloom pass leaves the disc sharp.
    vec3 color = surface * (0.025 + 0.9 * light * limb);
    gl_FragColor = vec4(color, uOpacity);
    // Encodes to sRGB when drawing to the screen (no bloom). With bloom, the effect pass does it.
    #include <colorspace_fragment>
  }
`;

/** The material of the textured Jupiter. */
class JupiterMaterial extends ShaderMaterial {
  constructor(sunDirection: Vec3) {
    super({
      vertexShader,
      fragmentShader,
      transparent: true,
      uniforms: {
        uSun: { value: new Vector3(...sunDirection) },
        uOpacity: { value: 1 },
        uTextureMix: { value: 0 },
        uMap: { value: null },
      },
    });
  }
}

extend({ JupiterMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    jupiterMaterial: ThreeElement<typeof JupiterMaterial>;
  }
}

/** The rotation that puts the +y axis of a `SphereGeometry` on Jupiter's north pole. */
function poleRotation(north: Vec3): Quaternion {
  const y = normalize(north);
  const helper: Vec3 = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const x = normalize(cross(helper, y));
  const z = cross(x, y);
  const basis = new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z));
  return new Quaternion().setFromRotationMatrix(basis);
}

/**
 * Jupiter with the NASA Cassini map, lit by the Sun and turned so its bands
 * lie along its true equator. It loads the map after the scene drew its first
 * frame, and shows a plain tan globe until then. A parent `FadeGroup` sets
 * the material's `opacity`, and this component passes it to the shader.
 */
export function JupiterSurface({
  position,
  radius,
  sun,
  north,
}: {
  position: Vec3;
  radius: number;
  /** The Sun's scene position. */
  sun: Vec3;
  /** The scene direction of Jupiter's north pole. */
  north: Vec3;
}) {
  const gl = useThree((state) => state.gl);
  const material = useRef<JupiterMaterial>(null);
  const [map, setMap] = useState<Texture>();
  const started = useRef(false);
  const sunDirection = useMemo(() => normalize(sub(sun, position)), [sun, position]);
  const rotation = useMemo(() => poleRotation(north), [north]);

  useFrame((_, delta) => {
    if (!started.current) {
      started.current = true;
      loadJupiterTexture(gl).then(setMap, () => {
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
      <jupiterMaterial ref={material} args={[sunDirection]} />
    </mesh>
  );
}

"use client";

import { useRef, useState } from "react";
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
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { NARROW_SCREEN } from "@/shared/lib/browser-support";
import { earthBasis } from "@/features/sky/lib/earth-orientation";
import { normalize, type Vec3 } from "@/features/sky/lib/vector";

/** The length of the crossfade from the placeholder to the textured Earth, in seconds. */
const TEXTURE_FADE_S = 0.8;

interface EarthTextures {
  day: Texture;
  /** Night lights in the color channels, and the land mask in the alpha channel. */
  night: Texture;
}

let earthTextures: Promise<EarthTextures> | undefined;

/**
 * Loads the NASA maps once for the whole scene. The day map is 4096 px wide
 * on desktop and 2048 px wide on phones, where a 4096 px texture uses too
 * much GPU memory. The textures go to the GPU at once, so the first time the
 * globe shows does not stall a Flight.
 */
export function loadEarthTextures(gl: WebGLRenderer): Promise<EarthTextures> {
  earthTextures ??= (async () => {
    const loader = new TextureLoader();
    const phone = window.matchMedia(`(max-width: ${NARROW_SCREEN - 1}px)`).matches;
    const [day, night] = await Promise.all([
      loader.loadAsync(phone ? "/earth/earth-day-2048.webp" : "/earth/earth-day-4096.webp"),
      loader.loadAsync("/earth/earth-night.webp"),
    ]);
    day.colorSpace = SRGBColorSpace;
    night.colorSpace = SRGBColorSpace;
    day.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    gl.initTexture(day);
    gl.initTexture(night);
    return { day, night };
  })();
  return earthTextures;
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
  uniform float uForceNight;
  uniform sampler2D uDay;
  uniform sampler2D uNight;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vec3 n = normalize(vNormal);
    vec3 view = normalize(cameraPosition - vWorld);
    // The Arrival shows the night side at any hour, as the Home Sky shows the night sky.
    float light = mix(dot(n, uSun), -0.6, uForceNight);
    float daylight = smoothstep(-0.12, 0.3, light);
    float fresnel = pow(1.0 - max(dot(n, view), 0.0), 3.0);
    vec3 rim = vec3(0.25, 0.55, 1.3) * fresnel * (0.35 + 0.65 * smoothstep(-0.3, 0.5, light));
    // Low over the surface, every point is seen edge-on, so the rim would wash the whole globe blue.
    // During the Arrival, it fades as the camera comes down.
    float cameraHeight = length(cameraPosition) / length(vWorld) - 1.0;
    rim *= mix(1.0, smoothstep(0.03, 0.22, cameraHeight), uForceNight);

    // The placeholder until the maps arrive: the plain navy globe.
    vec3 placeholder = mix(vec3(0.010, 0.016, 0.034), vec3(0.045, 0.11, 0.24), smoothstep(-0.2, 0.4, light));

    vec3 color = placeholder;
    if (uTextureMix > 0.0) {
      vec4 night = texture2D(uNight, vUv);
      float water = 1.0 - night.a;
      // Darker and cooler than the true colors, to sit in the dark scene.
      vec3 surface = texture2D(uDay, vUv).rgb * vec3(0.78, 0.88, 1.0) * 0.8;
      surface += vec3(0.004, 0.014, 0.04) * water;
      vec3 day = surface * (0.06 + 0.94 * max(light, 0.0)) * daylight;
      vec3 halfway = normalize(uSun + view);
      float glint = pow(max(dot(n, halfway), 0.0), 400.0) * water * smoothstep(0.0, 0.2, light);
      vec3 sunGlint = vec3(1.0, 0.85, 0.65) * glint * 0.5;
      float lights = max(night.r - 0.04, 0.0) / 0.96;
      vec3 cityLights = vec3(1.0, 0.66, 0.34) * pow(lights, 1.15) * 3.2 * (1.0 - daylight);
      vec3 nightSurface = surface * 0.025 * (1.0 - daylight);
      color = mix(placeholder, day + sunGlint + cityLights + nightSurface, uTextureMix);
    }
    gl_FragColor = vec4(color + rim, uOpacity);
    // Encodes to sRGB when drawing to the screen (no bloom). With bloom, the effect pass does it.
    #include <colorspace_fragment>
  }
`;

/** The material of the textured Earth. */
class EarthMaterial extends ShaderMaterial {
  constructor(sun: Vec3) {
    super({
      vertexShader,
      fragmentShader,
      transparent: true,
      uniforms: {
        uSun: { value: new Vector3(...normalize(sun)) },
        uOpacity: { value: 1 },
        uTextureMix: { value: 0 },
        uForceNight: { value: 0 },
        uDay: { value: null },
        uNight: { value: null },
      },
    });
  }
}

extend({ EarthMaterial });

declare module "@react-three/fiber" {
  interface ThreeElements {
    earthMaterial: ThreeElement<typeof EarthMaterial>;
  }
}

/** The rotation that puts the Earth map on the sphere in its true place: Manila at +y. */
const EARTH_ROTATION = (() => {
  const { x, y, z } = earthBasis();
  const basis = new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z));
  return new Quaternion().setFromRotationMatrix(basis);
})();

/**
 * Earth with the NASA day map, night lights and sun glint on water, in its
 * true orientation for the moment of the visit. It shows a plain navy globe
 * until the maps loaded. The scene starts to load them when the canvas is made.
 */
export function EarthSurface({
  radius,
  sun,
  renderOrder,
  getVisibility,
  getForceNight,
}: {
  radius: number;
  /** The Sun's scene position. */
  sun: Vec3;
  renderOrder?: number;
  /** How visible the Earth is in this frame, from 0 to 1. */
  getVisibility: () => number;
  /** 1 to show the night side everywhere (during the Arrival), 0 for the true sunlight. */
  getForceNight?: () => number;
}) {
  const gl = useThree((state) => state.gl);
  const { sceneReady } = useJourney();
  const material = useRef<EarthMaterial>(null);
  const [textures, setTextures] = useState<EarthTextures>();
  const started = useRef(false);

  useFrame((_, delta) => {
    if (!started.current) {
      started.current = true;
      loadEarthTextures(gl).then(setTextures, () => {
        // Without the maps, the placeholder globe stays.
      });
    }
    const m = material.current;
    if (!m) return;
    const visibility = getVisibility();
    m.uniforms.uOpacity.value = visibility;
    m.uniforms.uForceNight.value = getForceNight?.() ?? 0;
    m.visible = visibility > 0.002;
    if (textures && m.uniforms.uDay.value !== textures.day) {
      m.uniforms.uDay.value = textures.day;
      m.uniforms.uNight.value = textures.night;
    }
    const mix = m.uniforms.uTextureMix;
    // Before the scene shows (the Arrival waits for the maps), there is nothing to crossfade from.
    if (textures && mix.value < 1) mix.value = sceneReady ? Math.min(1, mix.value + delta / TEXTURE_FADE_S) : 1;
  });

  return (
    <mesh quaternion={EARTH_ROTATION} renderOrder={renderOrder}>
      <sphereGeometry args={[radius, 96, 64]} />
      <earthMaterial ref={material} args={[sun]} />
    </mesh>
  );
}

"use client";

import { type RefObject, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  type Camera,
  Color,
  type Group,
  ShaderMaterial,
  Vector3,
} from "three";
import { EARTH_SURFACE_POS } from "@/features/journey/lib/earth-to-sun";
import visibleStars from "@/data/sky/stars.json";
import constellationLines from "@/data/sky/constellation-lines.json";
import { horizonDirection } from "@/features/sky/lib/coordinates";
import { homeSkyMarkers } from "@/features/sky/lib/home-sky-labels";
import { SCALE, type SceneLayout } from "@/features/sky/lib/layout";
import {
  DEFAULT_SKYLINE_SEED,
  generateSkyline,
  resolveSkylineStrips,
  skylineBeacons,
  skylineGlowStrength,
  skylineProfile,
  skylineWindows,
  type SkylineBuilding,
} from "@/features/sky/lib/skyline";
import { starBrightness, starColor, starPixelSize } from "@/features/sky/lib/star-color";
import { twinkleStrength } from "@/features/sky/lib/twinkle";
import { length, scale, type Vec3 } from "@/features/sky/lib/vector";
import { FadeGroup } from "@/features/journey/scene/fade";
import { StarPoints, starPointData, type Twinkle } from "@/features/sky/scene/star-points";
import { applySkyTextMask, SKY_TEXT_MASK_GLSL, skyTextMaskUniforms, type SkyTextMask } from "@/features/sky/scene/star-heading";

/** One row of data/sky/stars.json. See data/sky/README.md. */
type StarRow = [ra: number, dec: number, mag: number, ci: number | null, distance: number | null, name: string];

const R = SCALE.skyRadius;

/**
 * The real sky above Manila at the moment of the visit: the stars the eye can
 * see, the constellation lines, the horizon, and the Sun, the Moon and the
 * bright planets. The sky is drawn as night, also in daytime.
 *
 * The stars are so far away that they look the same from every Waypoint, so
 * the sky sphere moves with the camera.
 */
export function HomeSky({
  layout,
  particleShare,
  textMaskRef,
}: {
  layout: SceneLayout;
  particleShare: number;
  /** Where the Hero title is on the sky, so the constellation lines fade out behind it. */
  textMaskRef: RefObject<SkyTextMask>;
}) {
  const group = useRef<Group>(null);
  useFrame(({ camera }) => group.current?.position.copy(camera.position));

  return (
    <group ref={group}>
      <FadeGroup part="stars">
        <Stars layout={layout} share={particleShare} />
      </FadeGroup>
      <FadeGroup part="horizonHaze">
        <HorizonHaze />
      </FadeGroup>
      <FadeGroup part="homeSky">
        <ConstellationLines layout={layout} textMaskRef={textMaskRef} />
        <SolarSystemMarkers layout={layout} />
      </FadeGroup>
      <FadeGroup part="skyline">
        <Skyline particleShare={particleShare} />
      </FadeGroup>
    </group>
  );
}

/**
 * The stars the eye can see. At a lower quality, only the brightest `share`
 * of them: the file lists the stars brightest first.
 *
 * On the ground at Manila the stars twinkle, most strongly near the horizon.
 * The twinkle stops as the camera climbs out of the air (see `twinkleStrength`).
 * Like the rest of the live scene, it does not stop for the system reduced-motion
 * setting: the accessible mode, offered then, shows the static sky.
 */
function Stars({ layout, share }: { layout: SceneLayout; share: number }) {
  const twinkleState = useRef({ strength: 0, up: new Vector3() });
  const twinkle = (camera: Camera): Twinkle => {
    const state = twinkleState.current;
    const { x, y, z } = camera.position;
    state.strength = twinkleStrength([x, y, z]);
    // The center of the Earth is the scene origin, so "up" points from it to the camera.
    state.up.copy(camera.position).normalize();
    return state;
  };

  const points = useMemo(
    () =>
      starPointData(
        (visibleStars as StarRow[]).slice(0, Math.round(visibleStars.length * share)).map(([ra, dec, mag, ci]) => ({
          position: scale(layout.skyDirection({ ra, dec }), R),
          color: scale(starColor(ci), starBrightness(mag)),
          size: starPixelSize(mag),
        })),
      ),
    [layout, share],
  );

  return <StarPoints points={points} renderOrder={0} twinkle={twinkle} />;
}

const constellationVertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    // The sky group follows the camera, so a local position is a direction from the camera.
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const constellationFragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vDir;
  ${SKY_TEXT_MASK_GLSL}
  void main() {
    gl_FragColor = vec4(uColor, uOpacity * skyTextMask(vDir));
  }
`;

/** The constellation lines. They fade out behind the Hero title, so they do not cut through its letters. */
function ConstellationLines({ layout, textMaskRef }: { layout: SceneLayout; textMaskRef: RefObject<SkyTextMask> }) {
  const positions = useMemo(() => {
    const points: number[] = [];
    for (const { lines } of constellationLines) {
      for (const line of lines) {
        for (let i = 1; i < line.length; i++) {
          const [ra0, dec0] = line[i - 1];
          const [ra1, dec1] = line[i];
          points.push(...scale(layout.skyDirection({ ra: ra0, dec: dec0 }), R * 0.999));
          points.push(...scale(layout.skyDirection({ ra: ra1, dec: dec1 }), R * 0.999));
        }
      }
    }
    return new Float32Array(points);
  }, [layout]);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: constellationVertexShader,
        fragmentShader: constellationFragmentShader,
        uniforms: { uColor: { value: new Vector3(0.35, 0.5, 0.95) }, uOpacity: { value: 0.28 }, ...skyTextMaskUniforms() },
        // `FadeGroup` scales this opacity. It reaches the shader in `onBeforeRender`.
        opacity: 0.28,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);

  return (
    <lineSegments
      renderOrder={1}
      frustumCulled={false}
      material={material}
      onBeforeRender={(_renderer, _scene, _camera, _geometry, drawn) => {
        const lines = drawn as ShaderMaterial;
        lines.uniforms.uOpacity.value = lines.opacity;
        applySkyTextMask(lines, textMaskRef.current);
      }}
    >
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
    </lineSegments>
  );
}

/**
 * The labels of the Home Sky: the Sun, the Moon and the naked-eye planets
 * above the 0° horizon, plus the cardinal points. The camera is at Earth there.
 */
export { buildHomeSkyLabels as homeSkyLabels } from "@/features/sky/lib/home-sky-labels";

/** The Sun, the Moon and the planets the eye can see, at their true places on the sky. */
function SolarSystemMarkers({ layout }: { layout: SceneLayout }) {
  const points = useMemo(
    () =>
      starPointData(
        homeSkyMarkers(layout).map(({ direction, color, size }) => ({
          position: scale(direction, R * 0.98),
          color,
          size,
        })),
      ),
    [layout],
  );

  return <StarPoints points={points} renderOrder={1} />;
}

const hazeFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uHorizonRadius;
  varying vec3 vDir;
  void main() {
    vec3 dir = normalize(vDir);
    // The Earth's center is the scene origin, so "up" at the camera points away from it.
    vec3 up = normalize(cameraPosition);
    float elevation = asin(clamp(dot(dir, up), -1.0, 1.0));
    // High up, the horizon dips below the level. At the Hero pose it is level.
    float dip = acos(clamp(uHorizonRadius / length(cameraPosition), 0.0, 1.0));
    float x = elevation + dip;
    // Wide above the horizon (about 4°), thin below it.
    float glow = x >= 0.0 ? exp(-x / 0.07) : exp(x / 0.015);
    gl_FragColor = vec4(0.32, 0.5, 1.0, glow * uOpacity);
  }
`;

/**
 * A faint blue haze along the horizon: the air seen edge-on. It grows as the
 * Arrival comes down, and stays, faint, at the Hero.
 */
function HorizonHaze() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: constellationVertexShader,
        fragmentShader: hazeFragmentShader,
        uniforms: { uOpacity: { value: 0.22 }, uHorizonRadius: { value: length(EARTH_SURFACE_POS) } },
        // `FadeGroup` scales this opacity. It reaches the shader in `onBeforeRender`.
        opacity: 0.22,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: BackSide,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);

  return (
    <mesh
      renderOrder={2}
      frustumCulled={false}
      material={material}
      onBeforeRender={(_renderer, _scene, _camera, _geometry, drawn) => {
        const haze = drawn as ShaderMaterial;
        haze.uniforms.uOpacity.value = haze.opacity;
      }}
    >
      <sphereGeometry args={[R * 0.88, 64, 48]} />
    </mesh>
  );
}

const NEAR_SILHOUETTE = new Color("#03050a");
const MID_SILHOUETTE = new Color("#0b1222");
const FAR_SILHOUETTE = new Color("#162138");

/**
 * Turns the non-overlapping 2D visible strips of real OSM Metro Manila
 * buildings into one merged BufferGeometry with distance-based atmospheric
 * vertex colors, joined seamlessly to the opaque lower hemisphere below 0°.
 */
function buildSkylineGeometry(buildings: readonly SkylineBuilding[], radius: number): BufferGeometry {
  const strips = resolveSkylineStrips(buildings);
  const positions: number[] = [];
  const colors: number[] = [];
  const tmpColor = new Color();

  const pushVertex = (p: Vec3, c: Color) => {
    positions.push(p[0], p[1], p[2]);
    colors.push(c.r, c.g, c.b);
  };
  const pushTri = (a: Vec3, b: Vec3, c: Vec3, col: Color) => {
    pushVertex(a, col);
    pushVertex(b, col);
    pushVertex(c, col);
  };
  const pushQuad = (bl: Vec3, br: Vec3, tr: Vec3, tl: Vec3, col: Color) => {
    pushTri(bl, br, tr, col);
    pushTri(bl, tr, tl, col);
  };
  const pt = (alt: number, az: number): Vec3 => scale(horizonDirection(alt, az), radius);

  const depthColor = (distanceKm: number): Color => {
    const t = Math.min(Math.max((distanceKm - 1.2) / 8.5, 0), 1);
    if (t < 0.5) return tmpColor.lerpColors(NEAR_SILHOUETTE, MID_SILHOUETTE, t * 2);
    return tmpColor.lerpColors(MID_SILHOUETTE, FAR_SILHOUETTE, (t - 0.5) * 2);
  };

  for (const strip of strips) {
    const col = depthColor(strip.distanceKm);
    pushQuad(
      pt(strip.bottomDeg, strip.startAzDeg),
      pt(strip.bottomDeg, strip.endAzDeg),
      pt(strip.topDeg, strip.endAzDeg),
      pt(strip.topDeg, strip.startAzDeg),
      col,
    );
  }

  // Opaque lower hemisphere below 0° (strictly non-overlapping with the strips above 0°).
  const nadir: Vec3 = [0, -radius, 0];
  const lowerHemisphereRings = [0, -15, -45];
  const azSteps = 180;
  for (let i = 0; i < azSteps; i++) {
    const az0 = (i / azSteps) * 360;
    const az1 = ((i + 1) / azSteps) * 360;
    for (let r = 0; r < lowerHemisphereRings.length - 1; r++) {
      const top = lowerHemisphereRings[r];
      const bot = lowerHemisphereRings[r + 1];
      pushQuad(pt(bot, az0), pt(bot, az1), pt(top, az1), pt(top, az0), NEAR_SILHOUETTE);
    }
    const lowest = lowerHemisphereRings[lowerHemisphereRings.length - 1];
    pushTri(nadir, pt(lowest, az1), pt(lowest, az0), NEAR_SILHOUETTE);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  return geometry;
}

const skylineGlowVertexShader = /* glsl */ `
  attribute float aAlt;
  attribute float aUrban;
  attribute float aRoofAlt;
  varying float vAlt;
  varying float vUrban;
  varying float vRoofAlt;
  void main() {
    vAlt = aAlt;
    vUrban = aUrban;
    vRoofAlt = aRoofAlt;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skylineGlowFragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying float vAlt;
  varying float vUrban;
  varying float vRoofAlt;
  void main() {
    float aboveRoof = max(vAlt - vRoofAlt * 0.65, 0.0);
    // Warm light pollution hugs the rooftops, staying well below the taller blue horizon haze.
    float vertical = exp(-aboveRoof / 1.45) * smoothstep(8.5, 2.5, vAlt);
    float alpha = vertical * vUrban * uOpacity;
    gl_FragColor = vec4(1.0, 0.56, 0.24, alpha);
  }
`;

/** Builds the cylindrical horizon band for warm city light-pollution glow above land rooftops. */
function buildSkylineGlowGeometry(radius: number): BufferGeometry {
  const azSegments = 180;
  const altBands = [0, 0.5, 1.2, 2.2, 3.5, 5.2, 7.0, 9.0];
  const positions: number[] = [];
  const alts: number[] = [];
  const urbans: number[] = [];
  const roofAlts: number[] = [];

  const pushVertex = (alt: number, az: number, urban: number, roofAlt: number) => {
    const p = scale(horizonDirection(alt, az), radius);
    positions.push(p[0], p[1], p[2]);
    alts.push(alt);
    urbans.push(urban);
    roofAlts.push(roofAlt);
  };

  for (let i = 0; i < azSegments; i++) {
    const az0 = (i / azSegments) * 360;
    const az1 = ((i + 1) / azSegments) * 360;
    const u0 = skylineGlowStrength(az0);
    const u1 = skylineGlowStrength(az1);
    const r0 = skylineProfile(az0).maxHeightDeg;
    const r1 = skylineProfile(az1).maxHeightDeg;

    for (let j = 0; j < altBands.length - 1; j++) {
      const a0 = altBands[j];
      const a1 = altBands[j + 1];
      // Inward-facing CCW triangles.
      pushVertex(a0, az0, u0, r0);
      pushVertex(a0, az1, u1, r1);
      pushVertex(a1, az1, u1, r1);

      pushVertex(a0, az0, u0, r0);
      pushVertex(a1, az1, u1, r1);
      pushVertex(a1, az0, u0, r0);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("aAlt", new BufferAttribute(new Float32Array(alts), 1));
  geometry.setAttribute("aUrban", new BufferAttribute(new Float32Array(urbans), 1));
  geometry.setAttribute("aRoofAlt", new BufferAttribute(new Float32Array(roofAlts), 1));
  return geometry;
}

/**
 * The Manila Skyline: a faint warm rooftop glow behind the buildings, the
 * opaque dark city silhouette and lower hemisphere below the horizon, and
 * sparse warm lit windows scaled by `particleShare`.
 */
function Skyline({ particleShare }: { particleShare: number }) {
  const buildings = useMemo(() => generateSkyline(DEFAULT_SKYLINE_SEED), []);
  const silhouetteGeometry = useMemo(() => buildSkylineGeometry(buildings, R * 0.9), [buildings]);
  const glowGeometry = useMemo(() => buildSkylineGlowGeometry(R * 0.885), []);
  useEffect(() => () => silhouetteGeometry.dispose(), [silhouetteGeometry]);
  useEffect(() => () => glowGeometry.dispose(), [glowGeometry]);

  const glowMaterial = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: skylineGlowVertexShader,
        fragmentShader: skylineGlowFragmentShader,
        uniforms: { uOpacity: { value: 0.2 } },
        // `FadeGroup` scales this opacity. It reaches the shader in `onBeforeRender`.
        opacity: 0.2,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  );
  useEffect(() => () => glowMaterial.dispose(), [glowMaterial]);

  const lightPoints = useMemo(() => {
    const windows = skylineWindows(buildings, particleShare, DEFAULT_SKYLINE_SEED);
    const beacons = skylineBeacons(buildings);
    return starPointData([
      ...windows.map(({ azimuthDeg, altitudeDeg, brightness, distanceKm }) => {
        // Warm amber matching the Earth globe city lights, subtly softened with distance.
        const distFade = 1 - 0.25 * Math.min(Math.max((distanceKm - 1.5) / 10, 0), 1);
        const intensity = (0.5 + 0.65 * brightness) * distFade;
        return {
          position: scale(horizonDirection(altitudeDeg, azimuthDeg), R * 0.89),
          color: [1.0 * intensity, 0.67 * intensity, 0.35 * intensity] as Vec3,
          size: (1.8 + 1.0 * brightness) * (0.85 + 0.15 * distFade),
        };
      }),
      ...beacons.map(({ azimuthDeg, altitudeDeg, distanceKm }) => {
        const distFade = 1 - 0.2 * Math.min(Math.max((distanceKm - 1.5) / 10, 0), 1);
        return {
          position: scale(horizonDirection(altitudeDeg, azimuthDeg), R * 0.89),
          color: [1.35 * distFade, 0.24 * distFade, 0.16 * distFade] as Vec3,
          size: 2.5,
        };
      }),
    ]);
  }, [buildings, particleShare]);

  return (
    <>
      <mesh
        renderOrder={2}
        frustumCulled={false}
        geometry={glowGeometry}
        material={glowMaterial}
        onBeforeRender={(_renderer, _scene, _camera, _geometry, drawn) => {
          const glow = drawn as ShaderMaterial;
          glow.uniforms.uOpacity.value = glow.opacity;
        }}
      />
      <mesh renderOrder={3} frustumCulled={false} geometry={silhouetteGeometry}>
        <meshBasicMaterial vertexColors transparent opacity={1} depthWrite={false} />
      </mesh>
      <StarPoints points={lightPoints} renderOrder={3.5} />
    </>
  );
}

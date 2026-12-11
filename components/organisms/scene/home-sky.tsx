"use client";

import { type RefObject, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, type Group, ShaderMaterial, Vector3 } from "three";
import { EARTH_SURFACE_POS } from "@/lib/journey/earth-to-sun";
import visibleStars from "@/data/sky/stars.json";
import constellationLines from "@/data/sky/constellation-lines.json";
import { horizonDirection } from "@/lib/sky/coordinates";
import { buildHomeSkyLabels, homeSkyMarkers } from "@/lib/sky/home-sky-labels";
import { SCALE, type SceneLayout } from "@/lib/sky/layout";
import {
  DEFAULT_SKYLINE_SEED,
  generateSkyline,
  MANILA_BAY_RANGE,
  skylineProfile,
  skylineWindows,
  type SkylineBuilding,
} from "@/lib/sky/skyline";
import { starBrightness, starColor, starPixelSize } from "@/lib/sky/star-color";
import { length, scale, type Vec3 } from "@/lib/sky/vector";
import { FadeGroup } from "./fade";
import type { SceneLabel } from "./labels";
import { StarPoints, starPointData } from "./star-points";
import { applySkyTextMask, SKY_TEXT_MASK_GLSL, skyTextMaskUniforms, type SkyTextMask } from "./star-heading";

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
 */
function Stars({ layout, share }: { layout: SceneLayout; share: number }) {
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

  return <StarPoints points={points} renderOrder={0} />;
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
export function homeSkyLabels(layout: SceneLayout): SceneLabel[] {
  return buildHomeSkyLabels(layout);
}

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

interface AzimuthSpan {
  start: number;
  end: number;
  heightDeg: number;
}

/**
 * Resolves overlapping buildings into a single non-overlapping roofline around
 * `[0°, 360°]`, and merges it with the opaque ground below `0°` into one
 * continuous mesh so fades during the Arrival and Flights show no seams.
 */
function buildSkylineGeometry(buildings: readonly SkylineBuilding[], radius: number): BufferGeometry {
  const spans: AzimuthSpan[] = [];
  const cuts: number[] = [];

  for (let az = 0; az <= 360; az += 5) cuts.push(az);
  cuts.push(MANILA_BAY_RANGE.start, MANILA_BAY_RANGE.end);

  for (const b of buildings) {
    const left = b.azimuthDeg - b.widthDeg / 2;
    const right = b.azimuthDeg + b.widthDeg / 2;
    if (left < 0) {
      spans.push({ start: left + 360, end: 360, heightDeg: b.heightDeg });
      spans.push({ start: 0, end: right, heightDeg: b.heightDeg });
      cuts.push(left + 360, right);
    } else if (right > 360) {
      spans.push({ start: left, end: 360, heightDeg: b.heightDeg });
      spans.push({ start: 0, end: right - 360, heightDeg: b.heightDeg });
      cuts.push(left, right - 360);
    } else {
      spans.push({ start: left, end: right, heightDeg: b.heightDeg });
      cuts.push(left, right);
    }
  }

  cuts.sort((a, b) => a - b);
  const uniqueCuts: number[] = [];
  for (const c of cuts) {
    if (uniqueCuts.length === 0 || c - uniqueCuts[uniqueCuts.length - 1] > 1e-4) {
      uniqueCuts.push(c);
    }
  }

  const positions: number[] = [];
  const pushTri = (a: Vec3, b: Vec3, c: Vec3) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const pushQuad = (bl: Vec3, br: Vec3, tr: Vec3, tl: Vec3) => {
    pushTri(bl, br, tr);
    pushTri(bl, tr, tl);
  };
  const pt = (alt: number, az: number): Vec3 => scale(horizonDirection(alt, az), radius);
  const nadir: Vec3 = [0, -radius, 0];
  const groundRings = [0, -15, -45];

  for (let i = 0; i < uniqueCuts.length - 1; i++) {
    const az0 = uniqueCuts[i];
    const az1 = uniqueCuts[i + 1];
    if (az1 - az0 <= 1e-4) continue;
    const mid = (az0 + az1) * 0.5;

    let roofDeg = 0;
    for (const s of spans) {
      if (mid >= s.start && mid <= s.end && s.heightDeg > roofDeg) {
        roofDeg = s.heightDeg;
      }
    }

    if (roofDeg > 0) {
      pushQuad(pt(0, az0), pt(0, az1), pt(roofDeg, az1), pt(roofDeg, az0));
    }

    for (let r = 0; r < groundRings.length - 1; r++) {
      const top = groundRings[r];
      const bot = groundRings[r + 1];
      pushQuad(pt(bot, az0), pt(bot, az1), pt(top, az1), pt(top, az0));
    }
    const lowest = groundRings[groundRings.length - 1];
    pushTri(nadir, pt(lowest, az1), pt(lowest, az0));
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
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

  const urbanStrength = (az: number) => {
    const profile = skylineProfile(az);
    if (profile.density <= 0) return 0;
    // Smooth ramp near Manila Bay edges so the warm glow tapers cleanly before open water.
    const distStart = Math.abs(az - MANILA_BAY_RANGE.start);
    const distEnd = Math.abs(az - MANILA_BAY_RANGE.end);
    const edgeTaper = Math.min(1, Math.min(distStart, distEnd) / 10);
    return (0.45 + 0.55 * profile.density) * edgeTaper;
  };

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
    const u0 = urbanStrength(az0);
    const u1 = urbanStrength(az1);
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
 * opaque dark city silhouette and ground below the horizon, and sparse warm
 * lit windows scaled by `particleShare`.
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

  const windowPoints = useMemo(() => {
    const windows = skylineWindows(buildings, particleShare, DEFAULT_SKYLINE_SEED);
    return starPointData(
      windows.map(({ azimuthDeg, altitudeDeg, brightness }) => {
        // Warm amber matching the Earth globe city lights: vec3(1.0, 0.66, 0.34).
        const intensity = 0.42 + 0.56 * brightness;
        return {
          position: scale(horizonDirection(altitudeDeg, azimuthDeg), R * 0.89),
          color: [1.0 * intensity, 0.66 * intensity, 0.34 * intensity] as Vec3,
          size: 1.7 + 1.1 * brightness,
        };
      }),
    );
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
        <meshBasicMaterial color="#03050a" transparent opacity={1} depthWrite={false} />
      </mesh>
      <StarPoints points={windowPoints} renderOrder={3.5} />
    </>
  );
}

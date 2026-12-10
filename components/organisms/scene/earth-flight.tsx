"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  BackSide,
  Color,
  Vector3,
  type BufferAttribute,
  type LineSegments,
  type ShaderMaterial,
} from "three";
import { useJourney } from "@/components/organisms/journey-provider";
import {
  EARTH_RADIUS,
  MOON_RADIUS,
  earthToSunVisibility,
  moonPosition,
} from "@/lib/journey/earth-to-sun";
import { sampleTimeline } from "@/lib/journey/timeline";
import { seededRandom } from "@/lib/random";
import type { SceneLayout } from "@/lib/sky/layout";
import { normalize, reject, sub } from "@/lib/sky/vector";

/**
 * The 3D objects of the first long Flight (Earth globe + atmosphere halo,
 * Manila surface marker, Moon in its true direction, and scroll-driven dust
 * streaks).
 */
export function EarthFlightObjects({
  layout,
  particleShare,
}: {
  layout: SceneLayout;
  particleShare: number;
}) {
  return (
    <>
      <EarthGlobe layout={layout} />
      <Moon layout={layout} />
      <DustStreaks particleShare={particleShare} />
    </>
  );
}

const globeVertex = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const globeFragment = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uAxis;
  uniform vec3 uMeridian;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vWorld;
  const float PI = 3.14159265;
  float gridLine(float value, float stepSize) {
    float v = value / stepSize;
    float d = abs(fract(v + 0.5) - 0.5) / max(fwidth(v), 1e-4);
    return 1.0 - min(d, 1.0);
  }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 view = normalize(cameraPosition - vWorld);
    float light = dot(n, uSun);
    vec3 night = vec3(0.010, 0.016, 0.034);
    vec3 day = vec3(0.045, 0.11, 0.24);
    vec3 col = mix(night, day, smoothstep(-0.2, 0.4, light));
    float lat = asin(clamp(dot(n, uAxis), -1.0, 1.0));
    vec3 e2 = cross(uAxis, uMeridian);
    float lon = atan(dot(n, e2), dot(n, uMeridian));
    float grid = max(gridLine(lat, PI / 12.0), gridLine(lon, PI / 12.0));
    col += vec3(0.30, 0.42, 0.85) * grid * 0.35;
    float fresnel = pow(1.0 - max(dot(n, view), 0.0), 3.0);
    col += vec3(0.25, 0.55, 1.3) * fresnel * (0.35 + 0.65 * smoothstep(-0.3, 0.5, light));
    gl_FragColor = vec4(col, uOpacity);
  }
`;

const haloFragment = /* glsl */ `
  uniform float uOpacity;
  uniform float uInner;
  uniform float uOuter;
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vec3 dir = normalize(vWorld - cameraPosition);
    float t = max(dot(-cameraPosition, dir), 0.0);
    float d = length(cameraPosition + dir * t);
    float glow = 1.0 - smoothstep(uInner, uOuter, d);
    glow = glow * glow;
    glow *= 0.35 + 0.65 * smoothstep(uOuter * 0.95, uOuter * 1.1, length(cameraPosition));
    gl_FragColor = vec4(vec3(0.25, 0.52, 1.25) * glow, glow * uOpacity);
  }
`;

function EarthGlobe({ layout }: { layout: SceneLayout }) {
  const { timeline, frame } = useJourney();
  const globe = useRef<ShaderMaterial>(null);
  const halo = useRef<ShaderMaterial>(null);
  const manila = useRef<ShaderMaterial>(null);

  const uniforms = useMemo(() => {
    const axis = normalize(layout.celestialNorth);
    return {
      uSun: { value: new Vector3(...normalize(layout.sun.position)) },
      uAxis: { value: new Vector3(...axis) },
      uMeridian: { value: new Vector3(...normalize(reject([0, 1, 0], axis))) },
      uOpacity: { value: 1 },
    };
  }, [layout]);

  const haloUniforms = useMemo(
    () => ({
      uOpacity: { value: 0 },
      uInner: { value: EARTH_RADIUS },
      uOuter: { value: EARTH_RADIUS * 1.12 },
    }),
    [],
  );

  const manilaUniforms = useMemo(() => ({ uOpacity: { value: 0 } }), []);
  const manilaPosition = useMemo(() => new Float32Array([0, 0, 0]), []);

  useFrame(() => {
    const { inAnchoredStretch, scrollScreens } = frame.current;
    const globeW = inAnchoredStretch ? earthToSunVisibility("earthGlobe", timeline, scrollScreens) : 0;
    const haloW = inAnchoredStretch ? earthToSunVisibility("earthHalo", timeline, scrollScreens) : 0;
    const manilaW = inAnchoredStretch ? earthToSunVisibility("manilaMarker", timeline, scrollScreens) : 0;

    if (globe.current) {
      globe.current.uniforms.uOpacity.value = globeW;
      globe.current.visible = globeW > 0.002;
    }
    if (halo.current) {
      halo.current.uniforms.uOpacity.value = haloW;
      halo.current.visible = haloW > 0.002;
    }
    if (manila.current) {
      manila.current.uniforms.uOpacity.value = manilaW;
      manila.current.visible = manilaW > 0.002;
    }
  });

  return (
    <group>
      <mesh renderOrder={4}>
        <sphereGeometry args={[EARTH_RADIUS * 1.005, 96, 64]} />
        <shaderMaterial
          ref={globe}
          vertexShader={globeVertex}
          fragmentShader={globeFragment}
          uniforms={uniforms}
          transparent
        />
      </mesh>
      <mesh renderOrder={5}>
        <sphereGeometry args={[EARTH_RADIUS * 1.12, 64, 48]} />
        <shaderMaterial
          ref={halo}
          vertexShader={globeVertex}
          fragmentShader={haloFragment}
          uniforms={haloUniforms}
          side={BackSide}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </mesh>
      <points position={[0, EARTH_RADIUS * 1.006, 0]} frustumCulled={false} renderOrder={6}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[manilaPosition, 3]} />
        </bufferGeometry>
        <shaderMaterial
          ref={manila}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
          uniforms={manilaUniforms}
          vertexShader={`void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_PointSize = 9.0; }`}
          fragmentShader={`uniform float uOpacity; void main(){ float d = length(gl_PointCoord-0.5)*2.0; if(d>1.0) discard; gl_FragColor = vec4(vec3(2.2,1.4,0.5), (1.0-d)*uOpacity); }`}
        />
      </points>
    </group>
  );
}

const moonFragment = /* glsl */ `
  uniform vec3 uSun;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vWorld;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 view = normalize(cameraPosition - vWorld);
    vec3 toEarth = normalize(-vWorld);
    float light = max(dot(n, uSun), 0.0);
    float earthshine = max(dot(n, toEarth), 0.0);
    float rim = pow(1.0 - max(dot(n, view), 0.0), 2.4);
    float maria = noise(n * 2.5) * 0.55 + noise(n * 7.0) * 0.3 + noise(n * 24.0) * 0.15;
    vec3 base = mix(vec3(0.42, 0.42, 0.44), vec3(0.88, 0.86, 0.83), smoothstep(0.3, 0.75, maria));
    vec3 sunlit = base * (1.02 * light);
    // Cool reflected Earthlight on the near side keeps the Moon's disk and maria clearly legible
    // from Earth orbit even near New Moon, while preserving crisp sunlit maria on close flyby.
    float darkMask = 1.0 - smoothstep(0.05, 0.55, light);
    vec3 glow = base * vec3(0.24, 0.30, 0.42) * (0.12 + 0.60 * earthshine) * darkMask;
    vec3 crescentRim = vec3(0.92, 0.89, 0.82) * rim * (0.24 + 0.62 * smoothstep(-0.35, 0.35, dot(n, uSun))) * darkMask;
    vec3 col = sunlit + glow + crescentRim;
    gl_FragColor = vec4(col, uOpacity);
  }
`;

function Moon({ layout }: { layout: SceneLayout }) {
  const { timeline, frame } = useJourney();
  const material = useRef<ShaderMaterial>(null);
  const position = useMemo(() => moonPosition(layout), [layout]);
  const uniforms = useMemo(
    () => ({
      uSun: { value: new Vector3(...normalize(sub(layout.sun.position, position))) },
      uOpacity: { value: 0 },
    }),
    [layout, position],
  );

  useFrame(() => {
    if (!material.current) return;
    const { inAnchoredStretch, scrollScreens } = frame.current;
    const w = inAnchoredStretch ? earthToSunVisibility("moon", timeline, scrollScreens) : 0;
    material.current.uniforms.uOpacity.value = w;
    material.current.visible = w > 0.002;
  });

  return (
    <mesh position={position} renderOrder={4}>
      <sphereGeometry args={[MOON_RADIUS, 64, 48]} />
      <shaderMaterial
        ref={material}
        vertexShader={globeVertex}
        fragmentShader={moonFragment}
        uniforms={uniforms}
        transparent
      />
    </mesh>
  );
}

const MAX_STREAKS = 480;
const BOX = { x: 2.4, y: 1.6, near: 0.06, far: 4 };

function createParticles(count: number) {
  const rand = seededRandom(70_107);
  const p = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    p[i * 3] = (rand() * 2 - 1) * BOX.x;
    p[i * 3 + 1] = (rand() * 2 - 1) * BOX.y;
    p[i * 3 + 2] = -BOX.near - rand() * (BOX.far - BOX.near);
  }
  return p;
}

/**
 * Faint dust streaks in camera space that move only while the visitor scrolls
 * during a Flight, stopping cleanly when scrolling stops.
 */
function DustStreaks({ particleShare }: { particleShare: number }) {
  const { timeline, frame } = useJourney();
  const count = Math.max(60, Math.round(MAX_STREAKS * particleShare));
  const lines = useRef<LineSegments>(null);
  const lastPos = useRef<Vector3 | null>(null);
  const motion = useRef(new Vector3(0, 0, -1));
  const tmp = useRef(new Vector3());
  const displacement = useRef(new Vector3());
  const speedSmooth = useRef(0);
  const particlesRef = useRef<{ count: number; data: Float32Array } | null>(null);

  const { initialPositions, initialColors } = useMemo(
    () => ({
      initialPositions: new Float32Array(count * 6),
      initialColors: new Float32Array(count * 6),
    }),
    [count],
  );

  useFrame(({ camera }, delta) => {
    const group = lines.current;
    if (!group) return;
    if (!particlesRef.current || particlesRef.current.count !== count) {
      particlesRef.current = { count, data: createParticles(count) };
    }
    const particles = particlesRef.current.data;
    const { inAnchoredStretch, scrollScreens, speedScreensPerSec } = frame.current;
    const sample = sampleTimeline(timeline, scrollScreens);
    const inFlight = inAnchoredStretch && sample.span.kind === "flight";

    const now = tmp.current.copy(camera.position);
    if (lastPos.current && inFlight) {
      const moved = displacement.current.copy(now).sub(lastPos.current);
      if (moved.lengthSq() > 1e-14) {
        moved.applyQuaternion(camera.quaternion.clone().invert()).normalize();
        motion.current.lerp(moved, 0.2).normalize();
      }
    }
    if (!lastPos.current) lastPos.current = now.clone();
    else lastPos.current.copy(now);

    const dt = Math.min(delta, 0.05);
    const wanted = inFlight ? Math.min(Math.abs(speedScreensPerSec) * 4.5, 13) : 0;
    const smoothRate = inFlight ? 8 : 16;
    speedSmooth.current += (wanted - speedSmooth.current) * Math.min(dt * smoothRate, 1);
    const speed = speedSmooth.current;

    if (!inFlight && speed <= 0.04) {
      speedSmooth.current = 0;
      group.visible = false;
      return;
    }
    if (speed <= 0.04) {
      group.visible = false;
      return;
    }

    const posAttr = group.geometry.getAttribute("position") as BufferAttribute;
    const colAttr = group.geometry.getAttribute("color") as BufferAttribute;
    const positions = posAttr.array as Float32Array;
    const colors = colAttr.array as Float32Array;

    const direction = motion.current;
    const streak = Math.min(speed * 0.045, 0.85);
    const depth = BOX.far - BOX.near;

    for (let i = 0; i < count; i++) {
      let x = particles[i * 3] - direction.x * speed * dt;
      let y = particles[i * 3 + 1] - direction.y * speed * dt;
      let z = particles[i * 3 + 2] - direction.z * speed * dt;
      if (z > -BOX.near) z -= depth;
      if (z < -BOX.far) z += depth;
      if (x > BOX.x) x -= 2 * BOX.x;
      if (x < -BOX.x) x += 2 * BOX.x;
      if (y > BOX.y) y -= 2 * BOX.y;
      if (y < -BOX.y) y += 2 * BOX.y;
      particles[i * 3] = x;
      particles[i * 3 + 1] = y;
      particles[i * 3 + 2] = z;
      positions.set(
        [x, y, z, x + direction.x * streak, y + direction.y * streak, z + direction.z * streak],
        i * 6,
      );
      const fade = Math.min(1, (BOX.far + z) / 1.2) * Math.min(1, speed / 2.5);
      const c = 0.85 * fade;
      colors.set([c * 0.85, c * 0.92, c * 1.15, 0, 0, 0], i * 6);
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    group.position.copy(camera.position);
    group.quaternion.copy(camera.quaternion);
    group.visible = true;
  });

  return (
    <lineSegments ref={lines} frustumCulled={false} renderOrder={10}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[initialPositions, 3]} />
        <bufferAttribute attach="attributes-color" args={[initialColors, 3]} />
      </bufferGeometry>
      <lineBasicMaterial
        vertexColors
        transparent
        depthWrite={false}
        depthTest={false}
        blending={AdditiveBlending}
        color={new Color(1, 1, 1)}
      />
    </lineSegments>
  );
}

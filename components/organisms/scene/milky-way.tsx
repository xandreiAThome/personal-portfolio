"use client";

import { useMemo } from "react";
import { Matrix4, Vector3 } from "three";
import { seededRandom } from "@/lib/random";
import { SCALE, type SceneLayout } from "@/lib/sky/layout";
import { cross } from "@/lib/sky/vector";
import { FadeGroup } from "./fade";
import type { SceneLabel } from "./labels";
import { StarPoints, starPointData, type StarPoint } from "./star-points";

const LY = SCALE.galaxyPerLightYear;
const DISK_RADIUS = 50_000 * LY;
const POINTS = 45_000;
/** The pitch angle of the spiral arms. */
const PITCH = (13 * Math.PI) / 180;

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

/**
 * The label of the Sun in the Milky Way. The Sun is at the scene origin. The
 * label sits right of the Sun: the contact card is on its left, and a label
 * that touched the card would hide.
 */
export const MILKY_WAY_LABELS: SceneLabel[] = [
  { id: "you-are-here", position: [0, 0, 0], text: "You are here", side: "right", strong: true },
];

/**
 * A procedural spiral galaxy, seen from outside, with no image texture. The
 * disk lies in the true galactic plane, and its center is in the true
 * direction of the galactic center (Sagittarius A*), about 26,000
 * light-years from the Sun. A marker shows where the Sun is.
 */
export function MilkyWay({ layout, particleShare }: { layout: SceneLayout; particleShare: number }) {
  const points = useMemo(() => galaxyPoints(particleShare), [particleShare]);

  // Local frame: +x from the Sun toward the center, +y toward the north
  // galactic pole. The center is at the local origin, so the Sun is at
  // -x, GALACTIC_CENTER_LIGHT_YEARS away: at the scene origin.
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
        <StarPoints points={points} worldSized />
      </group>
      <YouAreHere />
    </FadeGroup>
  );
}

/** The Sun, in the galaxy. */
function YouAreHere() {
  const marker = useMemo(
    () => starPointData([{ position: [0, 0, 0], color: [3, 2.4, 1.2], size: 16 }]),
    [],
  );
  return <StarPoints points={marker} />;
}

/** A normal random number, by the Box-Muller method. */
function gaussian(random: () => number) {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

/**
 * The particles of the galaxy. At a lower quality, `share` of them, each one
 * brighter, so the galaxy keeps its brightness.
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

    if (kind < 0.1) {
      // The bulge and the bar, warm and old.
      const barAngle = (27 * Math.PI) / 180;
      const along = gaussian(random) * 1100;
      const across = gaussian(random) * 450;
      x = along * Math.cos(barAngle) - across * Math.sin(barAngle);
      z = along * Math.sin(barAngle) + across * Math.cos(barAngle);
      y = gaussian(random) * 320;
      color = [0.2, 0.15, 0.09];
      size = 80 + random() * 100;
    } else if (kind < 0.85) {
      // A spiral arm: young blue stars, with some pink star-forming regions.
      const arm = ARMS[random() < 0.67 ? Math.floor(random() * 2) : 2 + Math.floor(random() * 2)];
      const r = 900 + Math.pow(random(), 0.8) * (DISK_RADIUS - 900);
      const angle = arm.phase - Math.log(r / 900) / Math.tan(PITCH);
      const spread = 60 + r * 0.04;
      x = r * Math.cos(angle) + gaussian(random) * spread;
      z = r * Math.sin(angle) + gaussian(random) * spread;
      y = gaussian(random) * 50;
      const pink = random() < 0.05;
      const fade = arm.weight * (1 - (0.5 * r) / DISK_RADIUS);
      color = pink ? [0.5, 0.15, 0.3] : [0.2 * fade, 0.24 * fade, 0.36 * fade];
      size = pink ? 70 : 60 + random() * 70;
    } else {
      // The disk between the arms.
      const r = -Math.log(1 - random() * 0.95) * 3400;
      const angle = random() * Math.PI * 2;
      x = r * Math.cos(angle);
      z = r * Math.sin(angle);
      y = gaussian(random) * 80;
      color = [0.08, 0.075, 0.085];
      size = 70 + random() * 60;
    }

    points.push({ position: [x, y, z], color: [color[0] * gain, color[1] * gain, color[2] * gain], size });
  }
  return starPointData(points);
}

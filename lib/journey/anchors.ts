import { Matrix4, Quaternion, Vector3 } from "three";
import {
  applyAboutViewportFraming,
  EARTH_SURFACE_POS,
  earthToSunPath,
} from "./earth-to-sun";
import { horizonAngles, horizonDirection } from "@/lib/sky/coordinates";
import type { SceneLayout } from "@/lib/sky/layout";
import { add, cross, length, normalize, scale, sub, type Vec3 } from "@/lib/sky/vector";

/** Builds a quaternion whose local +Z faces `toward` and local +Y aligns with `up`. */
function facingQuaternion(from: Vec3, toward: Vec3, up: Vec3): Quaternion {
  const m = new Matrix4().lookAt(
    new Vector3(...toward),
    new Vector3(...from),
    new Vector3(...up),
  );
  return new Quaternion().setFromRotationMatrix(m);
}

export interface AnchoredContentLayout {
  hero: {
    headingPosition: Vec3;
    headingQuaternion: Quaternion;
    plateAnchor: Vec3;
    plateRestQuaternion: Quaternion;
    plateHoldDistance: number;
    mobileLeaderAnchor: Vec3;
  };
  about: {
    headingDesktopPosition: Vec3;
    headingMobilePosition: Vec3;
    plateAnchor: Vec3;
    plateRestQuaternion: Quaternion;
    plateHoldDistance: number;
    mobileLeaderAnchor: Vec3;
  };
  skills: {
    headingPosition: Vec3;
  };
}

/**
 * Computes the shared 3D anchors and resting orientations for the Hero,
 * Earth-orbit About, and Solar System Skill Constellation headings, Plates,
 * and mobile leader lines so the WebGL scene and CSS3D Plates stay in exact
 * geometric sync.
 */
export function anchoredContentLayout(layout: SceneLayout): AnchoredContentLayout {
  const surface = EARTH_SURFACE_POS;
  const az = horizonAngles(layout.poses.home.target).azimuth;
  const heroDist = 10;

  // Hero sits in the Home Sky, just above the Manila horizon.
  const heroHeadingPos = add(surface, scale(horizonDirection(21.5, az), heroDist));
  const heroPlatePos = add(surface, scale(horizonDirection(7.8, az), heroDist));
  const heroMobileLeader = add(surface, scale(horizonDirection(5.0, az), heroDist));

  // Tilt the resting Hero Plate slightly in space so it visibly tilts as the camera climbs off Manila.
  const heroHeadingQuat = facingQuaternion(heroHeadingPos, surface, [0, 1, 0]);
  const heroRestTarget = add(surface, scale(horizonDirection(26, az + 24), 4));
  const heroPlateRestQuat = facingQuaternion(heroPlatePos, heroRestTarget, [0, 1, 0]);

  // About sits in Earth orbit: desktop places heading + Plate in the calm starfield on the
  // left while curved Earth + sunlit Moon shine on the right; mobile centers heading above Earth.
  const path = earthToSunPath(layout);
  const aboutBase = path.aboutHoldPose(0);
  const aboutDesktop = applyAboutViewportFraming(aboutBase, 1, false);
  const aboutMobile = applyAboutViewportFraming(aboutBase, 1, true);

  const dForward = normalize(sub(aboutDesktop.target, aboutDesktop.position));
  const dRight = normalize(cross(dForward, aboutDesktop.up));
  const dUp = normalize(cross(dRight, dForward));
  const orbitDepth = length(aboutDesktop.position);

  const aboutHeadingDesktop = add(
    add(
      add(aboutDesktop.position, scale(dForward, orbitDepth)),
      scale(dRight, -orbitDepth * 0.48),
    ),
    scale(dUp, orbitDepth * 0.34),
  );
  const aboutPlatePos = add(
    add(
      add(aboutDesktop.position, scale(dForward, orbitDepth)),
      scale(dRight, -orbitDepth * 0.48),
    ),
    scale(dUp, -orbitDepth * 0.08),
  );
  const aboutPlateHoldDistance = length(sub(aboutPlatePos, aboutDesktop.position));

  // Resting orientation tilted ~30 deg off camera axis so the Plate turns to face the visitor at arrival.
  const aboutRestTarget = add(aboutDesktop.position, scale(dRight, orbitDepth * 0.55));
  const aboutPlateRestQuat = facingQuaternion(aboutPlatePos, aboutRestTarget, dUp);

  const mForward = normalize(sub(aboutMobile.target, aboutMobile.position));
  const mRight = normalize(cross(mForward, aboutMobile.up));
  const mUp = normalize(cross(mRight, mForward));
  const aboutHeadingMobile = add(
    add(
      add(aboutMobile.position, scale(mForward, orbitDepth)),
      scale(mRight, -orbitDepth * 0.04),
    ),
    scale(mUp, orbitDepth * 0.315),
  );

  // Skill Constellation 3D heading floats cleanly above the Skill Constellation stars.
  const skillsHeadingPos = add(layout.skillPlane.center, scale(layout.skillPlane.up, 38));

  return {
    hero: {
      headingPosition: heroHeadingPos,
      headingQuaternion: heroHeadingQuat,
      plateAnchor: heroPlatePos,
      plateRestQuaternion: heroPlateRestQuat,
      plateHoldDistance: heroDist,
      mobileLeaderAnchor: heroMobileLeader,
    },
    about: {
      headingDesktopPosition: aboutHeadingDesktop,
      headingMobilePosition: aboutHeadingMobile,
      plateAnchor: aboutPlatePos,
      plateRestQuaternion: aboutPlateRestQuat,
      plateHoldDistance: aboutPlateHoldDistance,
      mobileLeaderAnchor: [0, 0, 0],
    },
    skills: {
      headingPosition: skillsHeadingPos,
    },
  };
}

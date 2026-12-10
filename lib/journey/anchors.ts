import { Matrix4, Quaternion, Vector3 } from "three";
import { EARTH_RADIUS, earthToSunPath } from "./earth-to-sun";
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
}

/**
 * Computes the shared 3D anchors and resting orientations for the Hero and
 * About headings, Plates, and mobile leader lines so the WebGL scene and
 * CSS3D Plates stay in exact geometric sync.
 */
export function anchoredContentLayout(layout: SceneLayout): AnchoredContentLayout {
  const surface: Vec3 = [0, EARTH_RADIUS * 1.005 + 0.006, 0];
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

  // About sits beside the Sun, framed cleanly from the start of the About Hold.
  const path = earthToSunPath(layout);
  const aboutStart = path.aboutHoldPose(0);
  const sun = layout.sun.position;
  const ecl = normalize(layout.poses.about.up);
  const camForward = normalize(sub(aboutStart.target, aboutStart.position));
  const camRight = normalize(cross(camForward, ecl));
  const camUp = normalize(cross(camRight, camForward));

  const aboutHeadingDesktop = add(sub(sun, scale(camRight, 34)), scale(camUp, 31));
  // Center horizontally along the About Hold mobile camera axis, directly above the glowing Sun.
  const aboutHeadingMobile = add(sub(sun, scale(camRight, 7)), scale(camUp, 24));
  const aboutPlatePos = add(sub(sun, scale(camRight, 34)), scale(camUp, -11));
  const aboutPlateHoldDistance = length(sub(aboutPlatePos, aboutStart.position));

  // Resting orientation tilted ~30 deg off camera axis so the Plate turns to face the visitor at arrival.
  const aboutRestTarget = add(aboutStart.position, scale(camRight, 65));
  const aboutPlateRestQuat = facingQuaternion(aboutPlatePos, aboutRestTarget, camUp);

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
      mobileLeaderAnchor: sun,
    },
  };
}

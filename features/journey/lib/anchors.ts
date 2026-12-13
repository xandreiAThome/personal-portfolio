// Math classes from three's source modules, not from "three": this module
// loads with the page, before the scene, and "three" would bring the whole
// renderer into the first-load bundle.
import { Matrix4 } from "three/src/math/Matrix4.js";
import { Quaternion } from "three/src/math/Quaternion.js";
import { Vector3 } from "three/src/math/Vector3.js";
import {
  applyAboutViewportFraming,
  EARTH_SURFACE_POS,
  MANILA_ON_GLOBE,
  earthToSunPath,
} from "./earth-to-sun";
import { CAMERA_FOV_DEG, pointInFrame, type HoldFrame } from "./hold-frame";
import { projectsIntroFrame, starHoldFrame, type ProjectStarPosition } from "./star-flight";
import {
  astrophotosIntroFrame,
  deepSkyHoldFrame,
  galaxyHoldFrame,
  type DeepSkyObjectPosition,
} from "./deep-sky-flight";
import { horizonAngles, horizonDirection } from "@/features/sky/lib/coordinates";
import type { SceneLayout } from "@/features/sky/lib/layout";
import { add, cross, length, normalize, scale, sub, type Vec3 } from "@/features/sky/lib/vector";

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
    /**
     * The direction of the Hero title from the camera on phones. The title sits on the sky, so it moves with the stars.
     */
    headingMobileDirection: Vec3;
    /** The resting orientation of the Hero title on phones: it faces the camera, upright. */
    headingMobileQuaternion: Quaternion;
    /** The direction of the Hero title on desktop: higher, because the title is larger there. */
    headingDesktopDirection: Vec3;
    /** The resting orientation of the Hero title on desktop. */
    headingDesktopQuaternion: Quaternion;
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
    /** Manila on the Earth, where the About leader line points: from the phone caption and from the desktop Plate. */
    leaderAnchor: Vec3;
  };
  skills: {
    headingDesktopPosition: Vec3;
    headingMobilePosition: Vec3;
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

  // Hero sits in the Home Sky, just above the Manila horizon. The title is on the sky itself.
  const heroHeadingDir = horizonDirection(22.5, az);
  const heroHeadingPos = add(surface, scale(heroHeadingDir, heroDist));
  // The desktop title is larger, so it sits higher to keep a gap above the Hero Plate.
  const heroHeadingDesktopDir = horizonDirection(27, az);
  const heroHeadingDesktopPos = add(surface, scale(heroHeadingDesktopDir, heroDist));
  // High enough that the desktop Hero Plate clears the 3° Skyline at any azimuth and on shorter desktop screens.
  const heroPlatePos = add(surface, scale(horizonDirection(9.5, az), heroDist));
  const heroMobileLeader = add(surface, scale(horizonDirection(5.0, az), heroDist));

  // Tilt the resting Hero Plate slightly in space so it visibly tilts as the camera climbs off Manila.
  const heroHeadingQuat = facingQuaternion(heroHeadingPos, surface, [0, 1, 0]);
  const heroHeadingDesktopQuat = facingQuaternion(heroHeadingDesktopPos, surface, [0, 1, 0]);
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
    // The Plate hangs from this point by its top edge, just under the heading.
    scale(dUp, orbitDepth * 0.25),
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

  // Skill Constellation 3D heading floats cleanly above the Skill Constellation logo stars.
  // Mobile sits slightly lower so it clears the top-right DistanceReadout box with room to spare.
  const skillsHeadingDesktop = add(layout.skillPlane.center, scale(layout.skillPlane.up, 52));
  const skillsHeadingMobile = add(layout.skillPlane.center, scale(layout.skillPlane.up, 39));

  return {
    hero: {
      headingMobileDirection: heroHeadingDir,
      headingMobileQuaternion: heroHeadingQuat,
      headingDesktopDirection: heroHeadingDesktopDir,
      headingDesktopQuaternion: heroHeadingDesktopQuat,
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
      leaderAnchor: MANILA_ON_GLOBE,
    },
    skills: {
      headingDesktopPosition: skillsHeadingDesktop,
      headingMobilePosition: skillsHeadingMobile,
    },
  };
}

/** The 3D anchors of one Section Intro, one Project at its star, or one Astrophoto at its object. */
export interface ItemAnchors {
  /** The 3D title or section heading on a wide screen: above the Plate. */
  headingDesktopPosition: Vec3;
  /** The 3D title or section heading on a phone: above the star, object, or overview center. */
  headingMobilePosition: Vec3;
  /** Cap height of the 3D heading in scene units, on a wide screen and on a phone. */
  headingDesktopSize: number;
  headingMobileSize: number;
  /** The middle of the Plate's top edge on a wide screen: the Plate hangs down from it (`align: "top"`). */
  plateAnchor: Vec3;
  plateRestQuaternion: Quaternion;
  plateHoldDistance: number;
  /** The star, object, or focal point where the phone caption's leader line points. */
  mobileLeaderAnchor: Vec3;
}

/**
 * The screen height in CSS pixels below which a Section Intro, Project or
 * Astrophoto Plate shrinks with the screen, so it fits under its 3D heading.
 */
export const ITEM_PLATE_FIT_HEIGHT = 800;

/** Where content sits at its Hold, as tangent offsets (x right, y up) per unit of depth. */
interface ItemPlacement {
  /**
   * The middle of the Plate's top edge on a wide screen, just under the 3D
   * heading. The Plate hangs down from it, so a taller Plate never covers the heading.
   */
  plate: { x: number; y: number };
  /** The 3D heading on a wide screen and on a phone. */
  heading: { wide: { x: number; y: number }; narrow: { x: number; y: number } };
  /** The 3D heading's cap height, per unit of depth, on a wide screen and on a phone. */
  headingSize: { wide: number; narrow: number };
}

/**
 * The anchors of one Hold, placed in the camera frames on a wide screen and on
 * a phone, so its content reads cleanly when the camera arrives.
 */
function itemAnchors(wide: HoldFrame, narrow: HoldFrame, placement: ItemPlacement): ItemAnchors {
  const { plate } = placement;
  const plateAnchor = pointInFrame(wide, plate.x, plate.y);
  // Resting orientation turned away from the camera, so the Plate turns to face the visitor on arrival.
  const restTarget = add(wide.position, scale(wide.right, wide.depth * 0.55));
  return {
    headingDesktopPosition: pointInFrame(wide, placement.heading.wide.x, placement.heading.wide.y),
    headingMobilePosition: pointInFrame(narrow, placement.heading.narrow.x, placement.heading.narrow.y),
    headingDesktopSize: wide.depth * placement.headingSize.wide,
    headingMobileSize: narrow.depth * placement.headingSize.narrow,
    plateAnchor,
    plateRestQuaternion: facingQuaternion(plateAnchor, restTarget, wide.up),
    plateHoldDistance: wide.depth,
    mobileLeaderAnchor: wide.object,
  };
}

/** A Section Intro Plate sits left of the regional sky overview on desktop, with its 3D heading above. */
const SECTION_INTRO_PLACEMENT: ItemPlacement = {
  plate: { x: -0.44, y: 0.26 },
  heading: { wide: { x: -0.44, y: 0.34 }, narrow: { x: 0, y: 0.31 } },
  headingSize: { wide: 0.062, narrow: 0.048 },
};

/** A Project's Plate sits left of its star on a wide screen, with the 3D title above it. */
const PROJECT_PLACEMENT: ItemPlacement = {
  plate: { x: -0.4, y: 0.225 },
  heading: { wide: { x: -0.4, y: 0.3 }, narrow: { x: 0, y: 0.3 } },
  headingSize: { wide: 0.06, narrow: 0.045 },
};

/**
 * An Astrophoto's framed Plate hangs over its glowing object (which sits on the
 * screen's vertical center line), with the 3D object name above it.
 */
const ASTROPHOTO_PLACEMENT: ItemPlacement = {
  plate: { x: 0, y: 0.23 },
  heading: { wide: { x: 0, y: 0.3 }, narrow: { x: 0, y: 0.32 } },
  headingSize: { wide: 0.055, narrow: 0.042 },
};

/** The 3D anchors for the Projects Intro Hold (heading + Intro Plate beside the nearby-stars shell). */
export function projectsIntroAnchors(layout: SceneLayout): ItemAnchors {
  return itemAnchors(
    projectsIntroFrame(layout, false),
    projectsIntroFrame(layout, true),
    SECTION_INTRO_PLACEMENT,
  );
}

/** The 3D anchors for the Astrophotos Intro Hold (heading + Intro Plate beside the Pillars of Creation). */
export function astrophotosIntroAnchors(layout: SceneLayout): ItemAnchors {
  return itemAnchors(
    astrophotosIntroFrame(layout, false),
    astrophotosIntroFrame(layout, true),
    SECTION_INTRO_PLACEMENT,
  );
}

/** The 3D anchors of each Project, in `order`: its title and its Plate beside its star. */
export function projectContentLayout(layout: SceneLayout, stars: readonly ProjectStarPosition[]): ItemAnchors[] {
  return stars.map((star) =>
    itemAnchors(starHoldFrame(layout, star, false), starHoldFrame(layout, star, true), PROJECT_PLACEMENT),
  );
}

/**
 * The 3D anchors of each Astrophoto, in `order`: the framed Plate over its
 * object, in the object's true direction from Earth, and the object name above it.
 */
export function astrophotoContentLayout(
  layout: SceneLayout,
  targets: readonly DeepSkyObjectPosition[],
): ItemAnchors[] {
  return targets.map((target) =>
    itemAnchors(
      deepSkyHoldFrame(layout, target, false),
      deepSkyHoldFrame(layout, target, true),
      ASTROPHOTO_PLACEMENT,
    ),
  );
}

/** Where one Plate sits in the scene: its anchor, its resting orientation, and its depth at its Hold. */
export interface PlateAnchor {
  anchor: Vec3;
  restQuaternion: Quaternion;
  holdDistance: number;
}

/** The 3D anchors of the Contact Hold at the Milky Way. */
export interface ContactAnchors {
  /**
   * The 3D Contact heading, above the contact card, on a wide screen only.
   * On a phone the heading is the first line of the bottom caption, which
   * takes about half of the screen.
   */
  headingDesktopPosition: Vec3;
  headingDesktopSize: number;
  /**
   * The framed card with the Section intro, the contact form and the social
   * links, left of the "you are here" marker. The anchor is the middle of the
   * card's top edge: the card hangs down from it.
   */
  card: PlateAnchor;
  /** The small mono credits caption under the galaxy, like the caption on an atlas plate. */
  credits: PlateAnchor;
  /**
   * Where the leader lines point: the true Sun on phones (the phone caption),
   * and on wide screens the Sun marker as shifted with the galaxy (the
   * desktop card), so the line always ends at the marker.
   */
  leaderAnchor: Vec3;
}

/**
 * How far right the Milky Way sits at the Contact Hold on wide screens, as
 * tangent offsets per unit of the wide galaxy frame's depth, so the disk
 * clears the contact card hanging on the left. The "you are here" Sun
 * marker, its label, and the desktop card's leader line move with the
 * galaxy by this shift (see `milkyWayContactShift`); on phones there is no
 * shift and everything stays at the true Sun. The scene ramps the shift in
 * only as the camera climbs out of the disk toward Contact, so inside the
 * disk at Astrophotos the galaxy keeps its true position.
 */
export const MILKY_WAY_CONTACT_RIGHT_SHIFT = 0.18;

/** The world-space vector of the Milky Way's desktop Contact Hold shift (zero on narrow screens). */
export function milkyWayContactShift(layout: SceneLayout, narrow: boolean): Vec3 {
  if (narrow) return [0, 0, 0];
  const wide = galaxyHoldFrame(layout, false);
  return scale(wide.right, MILKY_WAY_CONTACT_RIGHT_SHIFT * wide.depth);
}

/** Where the Contact content sits in the galaxy view, as tangent offsets (x right, y up) per unit of depth. */
const CONTACT_PLACEMENT = {
  card: { x: -0.56, y: 0.35 },
  credits: { x: 0.1, y: -0.47 },
  heading: { x: -0.56, y: 0.42 },
  headingSize: 0.05,
} as const;

/** Where a point at tangent offset `y` shows on the screen, as a share of the screen height from the top. */
const screenFractionFromTop = (y: number) => (1 - y / Math.tan(((CAMERA_FOV_DEG / 2) * Math.PI) / 180)) / 2;

/** Where the contact card's top edge sits on a wide screen at the Contact Hold, as a share of the screen height from the top. */
export const contactCardTop = screenFractionFromTop(CONTACT_PLACEMENT.card.y);

/** Where the center of the credits caption sits on a wide screen at the Contact Hold, as a share of the screen height from the top. */
export const contactCaptionCenter = screenFractionFromTop(CONTACT_PLACEMENT.credits.y);

/**
 * The pixels that the contact card leaves out between its top edge and the
 * caption's center: half the two-line caption (19), the gap above the
 * caption (16), and the card's padding and border (42).
 */
const CARD_RESERVED_PX = 77;

/**
 * The most height, in CSS pixels, that the contact card's content takes on a
 * wide screen `viewportHeight` pixels tall, so the card stops above the
 * credits caption. A taller content scrolls inside the card.
 */
export function contactCardContentMaxHeight(viewportHeight: number): number {
  return (contactCaptionCenter - contactCardTop) * viewportHeight - CARD_RESERVED_PX;
}

/** `contactCardContentMaxHeight` as a CSS length, for any screen height. */
export const CONTACT_CARD_CONTENT_MAX_HEIGHT_CSS = `calc(${((contactCaptionCenter - contactCardTop) * 100).toFixed(2)}dvh - ${CARD_RESERVED_PX}px)`;

/**
 * The 3D anchors of the Contact Hold: the 3D heading, the contact card in a
 * column left of the "you are here" marker, and the credits
 * caption under the galaxy, placed in the galaxy camera frames on a wide screen and on a phone.
 */
export function contactAnchors(layout: SceneLayout, narrow = false): ContactAnchors {
  const wide = galaxyHoldFrame(layout, false);
  // Resting orientation turned away from the camera, so the Plates turn to face the visitor on arrival.
  const restTarget = add(wide.position, scale(wide.right, wide.depth * 0.55));
  const plate = ({ x, y }: { x: number; y: number }): PlateAnchor => {
    const anchor = pointInFrame(wide, x, y);
    return {
      anchor,
      restQuaternion: facingQuaternion(anchor, restTarget, wide.up),
      holdDistance: wide.depth,
    };
  };
  const { heading, headingSize } = CONTACT_PLACEMENT;
  return {
    headingDesktopPosition: pointInFrame(wide, heading.x, heading.y),
    headingDesktopSize: wide.depth * headingSize,
    card: plate(CONTACT_PLACEMENT.card),
    credits: plate(CONTACT_PLACEMENT.credits),
    leaderAnchor: add(wide.object, milkyWayContactShift(layout, narrow)),
  };
}

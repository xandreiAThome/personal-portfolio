import { CONTACT_CAMERA_LIGHT_YEARS } from "@/features/sky/lib/layout";
import { deepSkyLightYears } from "@/features/sky/lib/readout";

/** The Waypoints, by the id of their Section's HTML element. */
export type WaypointId = "home" | "about" | "projects" | "astrophotos" | "contact";

/**
 * The place in space where the Journey stops to show one Section. The camera
 * pose of each Waypoint depends on the sky at the moment of the visit, so it
 * comes from `sceneLayout` in `features/sky/lib/layout.ts`.
 */
export interface Waypoint {
  /** The id of the Section's HTML element. */
  sectionId: WaypointId;
  /** The Section name, for the side rail. */
  label: string;
  /** The real distance from Earth, shown in the distance readout. */
  readout: string;
}

/**
 * The Waypoints in Journey order. The Journey zooms outward from the sky above
 * Manila to the whole Milky Way.
 */
export const WAYPOINTS: readonly Waypoint[] = [
  { sectionId: "home", label: "Home", readout: "0 km" },
  { sectionId: "about", label: "About", readout: "8.3 light-minutes to the Sun" },
  // The page sets the real range of the Project stars. See `lightYearRange` in app/page.tsx.
  { sectionId: "projects", label: "Projects", readout: "4.2 light-years" },
  // The page sets the object and distance of the Astrophoto in view. See `DistanceReadout`.
  { sectionId: "astrophotos", label: "Astrophotos", readout: "Deep sky" },
  // The Contact camera's canonical distance from Earth, outside the Milky Way.
  { sectionId: "contact", label: "Contact", readout: `~${deepSkyLightYears(CONTACT_CAMERA_LIGHT_YEARS)}` },
];

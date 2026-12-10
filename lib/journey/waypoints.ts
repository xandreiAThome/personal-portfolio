import type { CameraPose } from "./progress";

/** The place in space where the Journey stops to show one Section. */
export interface Waypoint extends CameraPose {
  /** The id of the Section's HTML element. */
  sectionId: string;
  /** The Section name, for the side rail. */
  label: string;
  /** The real distance from Earth, shown in the distance readout. */
  readout: string;
}

/**
 * The Waypoints in Journey order. The Journey zooms outward from the sky above
 * Manila to the whole Milky Way.
 *
 * The positions and the readout text are placeholders. Ticket 04 replaces them
 * with the real sky.
 */
export const WAYPOINTS: readonly Waypoint[] = [
  {
    sectionId: "home",
    label: "Home",
    readout: "0 km",
    position: [0, 0, 0],
    target: [0, 8, -30],
  },
  {
    sectionId: "about",
    label: "About",
    readout: "1.3 light-seconds",
    position: [175, 12, -150],
    target: [95, 0, -215],
  },
  {
    sectionId: "projects",
    label: "Projects",
    readout: "4.2 light-years",
    position: [-170, 100, -440],
    target: [-200, 60, -600],
  },
  {
    sectionId: "astrophotos",
    label: "Astrophotos",
    readout: "1,344 light-years",
    position: [380, -20, -1000],
    target: [300, -100, -1400],
  },
  {
    sectionId: "contact",
    label: "Contact",
    readout: "26,000 light-years",
    position: [600, 3000, -1500],
    target: [-200, -400, -4200],
  },
];

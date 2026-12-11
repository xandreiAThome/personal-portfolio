import {
  flightTargetOf,
  parseItemHoldId,
  type ControlledStop,
  type ControlledStopId,
  type JourneyStopId,
} from "./step-scroll";

export interface FocusFlightInput {
  /** The Journey stop of the Plate that got keyboard focus, such as `contact` or `projects-2`. */
  plateStop: JourneyStopId;
  /** Where the camera holds now, or the stop of the Flight under way. */
  cameraStop: JourneyStopId;
  stops: readonly ControlledStop[];
}

export interface FocusFlight {
  /** The stop to fly to: the Plate's own stop. */
  stopId: JourneyStopId;
  /**
   * The scroll position, in CSS pixels, of the Plate's Hold. An entry Plate
   * (`projects-2`) gives its Section's Intro Hold: the camera enters the
   * entry from there.
   */
  targetPx: number;
}

/**
 * Where the camera flies when keyboard focus lands on a Plate, so the
 * focused control is on screen. `null` when the camera already holds at (or
 * flies to) that Plate's Hold, or when its Section is not on the page.
 */
export function focusFlight({ plateStop, cameraStop, stops }: FocusFlightInput): FocusFlight | null {
  if (plateStop === cameraStop) return null;
  const hold = stops.find((stop) => stop.id === flightTargetOf(plateStop));
  return hold ? { stopId: plateStop, targetPx: hold.targetPx } : null;
}

const SECTION_RANK: Record<ControlledStopId, number> = {
  home: 0,
  about: 1,
  skills: 2,
  projects: 3,
  astrophotos: 4,
  contact: 5,
};

/** Where a stop sits along the Journey: each entry right after its Section's Intro. */
function journeyRank(stop: JourneyStopId): number {
  const item = parseItemHoldId(stop);
  return item ? SECTION_RANK[item.waypoint] + (item.index + 1) / 1000 : SECTION_RANK[stop as ControlledStopId];
}

export interface TabRedirectInput {
  /** The Journey stop of each Plate control that Tab can reach, in reading (DOM) order. */
  controls: readonly JourneyStopId[];
  /** The stop of the Plate control that Tab is moving focus to. */
  targetStop: JourneyStopId;
  /** The stop of the Plate control that had focus, or `null` for anything outside the Plates (the navigation, the page itself). */
  fromStop: JourneyStopId | null;
  /** Where the camera holds now, or the stop of the Flight under way. */
  cameraStop: JourneyStopId;
  /** True for Shift+Tab. */
  backward: boolean;
}

/**
 * Keeps Tab in reading order from where the visitor is. When Tab moves focus
 * onto a Plate of another Hold, focus goes to the first control of the
 * current Hold instead (the last one for Shift+Tab) if the focus was left
 * behind at a Hold the visitor has since scrolled away from, or if it comes
 * from outside the Plates (the navigation, outside the page) and would run
 * back past the current Hold, such as Tab from the navigation at Contact. At a Hold
 * with no controls, it goes to the next control in reading order (the one
 * before, for Shift+Tab). Returns the index in `controls` to focus, or `null`
 * to leave the focus where Tab put it.
 */
export function tabRedirect({
  controls,
  targetStop,
  fromStop,
  cameraStop,
  backward,
}: TabRedirectInput): number | null {
  if (targetStop === cameraStop || fromStop === cameraStop) return null;
  const camera = journeyRank(cameraStop);
  // Focus left behind at a Hold the visitor scrolled away from always comes
  // back. From outside the Plates, only Tab that would run back past the
  // current Hold does: onward Tab is reading order.
  const target = journeyRank(targetStop);
  const runsBack = backward ? target > camera : target < camera;
  if (fromStop === null && !runsBack) return null;
  const ranks = controls.map(journeyRank);
  const atHold = ranks.flatMap((rank, index) => (rank === camera ? [index] : []));
  if (atHold.length > 0) return backward ? atHold[atHold.length - 1] : atHold[0];
  if (backward) {
    const before = ranks.findLastIndex((rank) => rank < camera);
    return before >= 0 ? before : null;
  }
  const after = ranks.findIndex((rank) => rank > camera);
  return after >= 0 ? after : null;
}

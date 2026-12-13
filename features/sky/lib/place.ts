/**
 * Where the Home Sky is seen from. This file loads no astronomy code, so the
 * Hero and the share image can import it.
 */

/** A place on Earth, in degrees: north and east are positive. */
export interface Place {
  latitude: number;
  longitude: number;
}

/** Where the Home Sky is seen from. */
export const MANILA = { latitude: 14.5995, longitude: 120.9842 } as const satisfies Place;

/** The coordinates of a place, such as "14.5995° N · 120.9842° E". */
export function formatCoordinates({ latitude, longitude }: Place): string {
  const ns = latitude < 0 ? "S" : "N";
  const ew = longitude < 0 ? "W" : "E";
  return `${Math.abs(latitude)}° ${ns} · ${Math.abs(longitude)}° ${ew}`;
}

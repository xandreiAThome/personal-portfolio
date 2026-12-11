/** Text for the distance readout and the Home Sky clock. */

import type { DeepSkyDistance, DeepSkyObject } from "./deep-sky";

const oneDecimal = (value: number) => value.toFixed(1);

/** A distance such as "8.6 light-years". */
export function lightYears(distance: number): string {
  return `${oneDecimal(distance)} light-years`;
}

/** The range of distances to a group of stars, such as "4.2 – 9.7 light-years". */
export function lightYearRange(distances: readonly number[]): string {
  const nearest = oneDecimal(Math.min(...distances));
  const farthest = oneDecimal(Math.max(...distances));
  return nearest === farthest
    ? `${nearest} light-years`
    : `${nearest} – ${farthest} light-years`;
}

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const MILLIONS = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/**
 * The readout for an Astrophoto's object, such as "M42 · 1,350 light-years"
 * or "M31 · 2.56 million light-years". Only the name if the distance is unknown.
 */
export function deepSkyReadout({
  label,
  distance,
}: {
  label: string;
  distance?: Pick<DeepSkyDistance, "lightYears">;
}): string {
  if (distance === undefined) return label;
  return `${label} · ${deepSkyLightYears(distance.lightYears)}`;
}

/**
 * The readout under an Astrophoto's name, such as "M42 · 1,350 light-years".
 * When the photo has its own distance, it names what that distance is
 * measured to, such as "Sgr A* · 26,700 light-years".
 */
export function astrophotoReadout({
  distance,
  target,
}: {
  distance?: { label: string };
  target: { label: string; distance?: Pick<DeepSkyDistance, "lightYears"> };
}): string {
  return deepSkyReadout({ label: distance?.label ?? target.label, distance: target.distance });
}

/** A deep-sky distance, such as "1,350 light-years" or "2.56 million light-years". */
export function deepSkyLightYears(lightYears: number): string {
  return lightYears >= 1_000_000
    ? `${MILLIONS.format(lightYears / 1_000_000)} million light-years`
    : `${WHOLE.format(lightYears)} light-years`;
}

/**
 * The names of a deep-sky object: the Messier name, then the catalog name,
 * such as ["M42", "NGC 1976"]. Only one name if the object has no Messier name.
 */
export function catalogNames({
  label,
  name,
}: Pick<DeepSkyObject, "label" | "name">): [string] | [string, string] {
  return label === name ? [label] : [label, name];
}

const MANILA_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  hour: "numeric",
  minute: "2-digit",
});

/** The local time in Manila, such as "10:05 PM". */
export function formatManilaTime(date: Date): string {
  return MANILA_TIME.format(date);
}

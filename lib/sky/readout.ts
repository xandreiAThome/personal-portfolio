/** Text for the distance readout and the Home Sky clock. */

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
export function deepSkyReadout(name: string, distance: number | undefined): string {
  if (distance === undefined) return name;
  const text =
    distance >= 1_000_000
      ? `${MILLIONS.format(distance / 1_000_000)} million light-years`
      : `${WHOLE.format(distance)} light-years`;
  return `${name} · ${text}`;
}

const MANILA_TIME =new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  hour: "numeric",
  minute: "2-digit",
});

/** The local time in Manila, such as "10:05 PM". */
export function formatManilaTime(date: Date): string {
  return MANILA_TIME.format(date);
}

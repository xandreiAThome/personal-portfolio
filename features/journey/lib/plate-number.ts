/**
 * The number on the label strip of a frame, as in a star atlas: "Pl. 01" for
 * the first Project card, "Fig. 01" for the first Astrophoto.
 *
 * @param index The place of the item in its list, from 0.
 */
export function plateNumber(prefix: string, index: number): string {
  return `${prefix} ${String(index + 1).padStart(2, "0")}`;
}

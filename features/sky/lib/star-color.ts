/** The color index to use when the catalog does not know it: a white-yellow star. */
const DEFAULT_COLOR_INDEX = 0.6;

/**
 * The color of a star from its B-V color index, as RGB from 0 to 1. Uses
 * Ballesteros' formula for the temperature, then Tanner Helland's fit of the
 * black body color.
 */
export function starColor(colorIndex: number | null): [number, number, number] {
  const bv = Math.min(2, Math.max(-0.4, colorIndex ?? DEFAULT_COLOR_INDEX));
  const kelvin = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
  const t = kelvin / 100;

  const red = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const green =
    t <= 66
      ? 99.4708025861 * Math.log(t) - 161.1195681661
      : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const blue = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;

  const channel = (value: number) => Math.min(255, Math.max(0, value)) / 255;
  return [channel(red), channel(green), channel(blue)];
}

/** How large a star looks, in CSS pixels, for its apparent magnitude. */
export function starPixelSize(mag: number): number {
  return 3 + 13 * Math.pow(10, -0.22 * (mag + 1.5));
}

/**
 * How bright a star is drawn, for its apparent magnitude. About 2.2 for the
 * brightest stars, so the bloom catches them, and about 0.65 at the limit of
 * the eye.
 */
export function starBrightness(mag: number): number {
  return 0.6 + 1.7 * Math.pow(10, -0.4 * Math.max(0, mag + 0.5) * 0.45);
}

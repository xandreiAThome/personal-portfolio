/** The ease-out curve that every Section uses for its entrance animations. */
export const EASE_OUT = [0.25, 1, 0.5, 1] as const;

/**
 * The standard entrance transition for Section content. Spread it and add a
 * `delay` to stagger items: `{ ...REVEAL_TRANSITION, delay: 0.2 }`.
 */
export const REVEAL_TRANSITION = { duration: 0.8, ease: EASE_OUT } as const;

/** The Lenis options for a scroll that a click starts, for example on a navigation link. */
export const CLICK_SCROLL = {
  duration: 1.2,
  // easeOutExpo
  easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
} as const;

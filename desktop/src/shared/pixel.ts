// The whole look is made of squares ("pixels" of 2, 3 or 4 px). On a screen at 125% or 150% those
// would take 3.75 or 4.5 real pixels and come out uneven, so each size is rounded to whole ones.

/** Size in CSS px of a square of `n` px that takes a whole number of screen pixels. */
export function wholePixels(n: number, ratio: number): number {
  return Math.max(1, Math.round(n * ratio)) / ratio;
}

/** Gives the stylesheet its sizes, and again when the window moves to a screen with another scale. */
export function fitPixels(): void {
  const ratio = window.devicePixelRatio || 1;
  const { style } = document.documentElement;
  for (const n of [1, 2, 3, 4]) style.setProperty(`--p${n}`, `${wholePixels(n, ratio)}px`);
  window.matchMedia(`(resolution: ${ratio}dppx)`).addEventListener('change', fitPixels, { once: true });
}

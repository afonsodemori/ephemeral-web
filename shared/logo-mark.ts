/**
 * The "dissolving clock" mark (docs/specs/branding.md, "The mark"): the single source of its geometry.
 * AppLogo renders it inline and the icon generator rasterizes it, so this file must stay pure:
 * no imports, because plain Node loads it too. It sits outside shared/utils/ so Nuxt doesn't auto-import it.
 */

/** The SVG's coordinate system: a 64×64 square. */
export const viewBox = '0 0 64 64';

/** The disc, cut by a vertical line: only the part left of `cut` is drawn. */
export const face = { cx: 32, cy: 32, r: 22, cut: 38 } as const;

/** The "L" hand, cut out of the face: a stroke through these points, with round caps and joins. */
export const hand = {
  points: [
    [28, 20],
    [28, 32],
    [36, 32],
  ],
  width: 4,
} as const;

/**
 * Face and hand outline in one path, drawn with fill-rule="evenodd" so the hand is a hole
 * (no mask, so no element IDs). The second subpath is the outline of the `hand` stroke above.
 */
export const path = 'M38 10.83A22 22 0 1 0 38 53.17Z M26 20a2 2 0 0 1 4 0v10h6a2 2 0 0 1 0 4h-8a2 2 0 0 1-2-2Z';

export interface Pixel {
  x: number;
  y: number;
  size: number;
  opacity: number;
}

/** The squares right of the cut, in three columns that get smaller and fainter. */
export const pixels: readonly Pixel[] = [
  { x: 40, y: 14, size: 4, opacity: 0.85 },
  { x: 40, y: 20, size: 4, opacity: 0.85 },
  { x: 40, y: 32, size: 4, opacity: 0.85 },
  { x: 40, y: 38, size: 4, opacity: 0.85 },
  { x: 40, y: 44, size: 4, opacity: 0.85 },
  { x: 46, y: 19, size: 3, opacity: 0.55 },
  { x: 46, y: 31, size: 3, opacity: 0.55 },
  { x: 46, y: 37, size: 3, opacity: 0.55 },
  { x: 51, y: 27, size: 2.4, opacity: 0.3 },
  { x: 51, y: 35, size: 2.4, opacity: 0.3 },
];

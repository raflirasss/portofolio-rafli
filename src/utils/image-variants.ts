/**
 * Smaller copies of project images, so phones don't download the full-size file.
 *
 * Every image uploaded from /dashboard is stored with resized siblings:
 *   /images/projects/arenesia/cover-abc.webp        ← original (max 1600px wide)
 *   /images/projects/arenesia/cover-abc.w480.webp   ← 480px wide
 *   /images/projects/arenesia/cover-abc.w960.webp   ← 960px wide
 *
 * This file has no Node imports so the dashboard and the API can share it.
 */

/** Widths generated next to every uploaded image (GIFs are kept as-is). */
export const VARIANT_WIDTHS = [480, 960] as const;

export const variantPath = (src: string, width: number) => src.replace(/(\.[a-z0-9]+)$/i, `.w${width}$1`);

/** An image path plus all its resized siblings. */
export const withVariants = (src: string) =>
  /\.gif$/i.test(src) ? [src] : [src, ...VARIANT_WIDTHS.map((width) => variantPath(src, width))];

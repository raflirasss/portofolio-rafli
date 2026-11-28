/**
 * Build-time `srcset` for images in /public that have resized siblings
 * (see image-variants.ts). Returns undefined when there is nothing to choose
 * from, so the plain <img src> is used.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { VARIANT_WIDTHS, variantPath } from './image-variants';

const cache = new Map<string, string | undefined>();

export async function publicSrcset(src: string): Promise<string | undefined> {
  if (!src.startsWith('/') || src.startsWith('//')) return undefined;
  if (cache.has(src)) return cache.get(src);

  const candidates = [...VARIANT_WIDTHS.map((width) => variantPath(src, width)), src];
  const byWidth = new Map<number, string>();
  for (const path of candidates) {
    const file = join(process.cwd(), 'public', path);
    if (!existsSync(file)) continue;
    try {
      const { width } = await sharp(file).metadata();
      if (width && !byWidth.has(width)) byWidth.set(width, path);
    } catch {
      /* unreadable file: skip it */
    }
  }

  const srcset =
    byWidth.size > 1
      ? [...byWidth]
          .sort(([a], [b]) => a - b)
          .map(([width, path]) => `${encodeURI(path)} ${width}w`)
          .join(', ')
      : undefined;
  cache.set(src, srcset);
  return srcset;
}

/**
 * Helpers shared by the /dashboard scripts (projects and certificates).
 */
import { VARIANT_WIDTHS } from '../utils/image-variants';

/** An image in the form: an existing path or a freshly compressed data URL. */
export interface FormImage {
  src: string;
  /** Resized copies of a new upload, keyed by width. Existing images have none. */
  variants?: Record<string, string>;
  alt?: string;
  caption?: string;
}

const MAX_WIDTH = 1600;
const MAX_HEIGHT = 6000;

export const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export const $ = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) =>
  root.querySelector(selector) as T;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { class?: string; dataset?: Record<string, string>; [key: string]: unknown } = {},
  ...children: (Node | string | false | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const { class: className, dataset, ...rest } = props;
  const element: HTMLElementTagNameMap[K] = document.createElement(tag);
  Object.assign(element, rest);
  if (className) element.className = className;
  if (dataset) Object.assign(element.dataset, dataset);
  for (const child of children) if (child) element.append(child);
  return element;
}

export const slugify = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(' — ')[0]
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');

export const splitList = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

/** Shrinks an image to WebP (or JPEG where WebP encoding is unsupported), plus
 * smaller copies for phones (see utils/image-variants.ts). GIFs are kept as-is. */
export async function compressImage(file: File): Promise<FormImage> {
  if (file.type === 'image/gif') {
    const src = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    return { src };
  }
  const bitmap = await createImageBitmap(file);
  const encode = (width: number, height: number, type?: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width);
    canvas.height = Math.round(height);
    const context = canvas.getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (type) return canvas.toDataURL(type, type === 'image/webp' ? 0.82 : 0.85);
    const webp = canvas.toDataURL('image/webp', 0.82);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85);
  };
  const scale = Math.min(1, MAX_WIDTH / bitmap.width, MAX_HEIGHT / bitmap.height);
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  const src = encode(width, height);
  const type = src.slice(5, src.indexOf(';'));
  const variants: Record<string, string> = {};
  for (const target of VARIANT_WIDTHS) {
    const ratio = Math.min(1, target / width);
    variants[target] = encode(width * ratio, height * ratio, type);
  }
  bitmap.close();
  return { src, variants };
}

export function autogrow(textarea: HTMLTextAreaElement) {
  textarea.style.height = 'auto';
  textarea.style.height = `${textarea.scrollHeight + 4}px`;
}

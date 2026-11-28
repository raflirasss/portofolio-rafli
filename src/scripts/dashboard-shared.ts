/**
 * Helpers shared by the /dashboard scripts (projects and certificates).
 */
import { VARIANT_WIDTHS, variantPath } from '../utils/image-variants';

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

/** Moves one item up (-1) or down (+1) and returns a new array. */
export function moveItem<T>(items: T[], index: number, delta: -1 | 1): T[] {
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(index + delta, 0, item);
  return next;
}

/** ↑ ↓ buttons laid over a card cover, for changing the order shown on the site. */
export function moveButtons(index: number, total: number, label: string, move: (delta: -1 | 1) => void) {
  const button = (delta: -1 | 1, text: string, title: string) => {
    const element = h('button', { type: 'button', class: 'db-icon-btn', ariaLabel: `${title}: ${label}`, title }, text);
    element.disabled = delta === -1 ? index === 0 : index === total - 1;
    element.addEventListener('click', () => move(delta));
    return element;
  };
  return h('div', { class: 'db-move' }, button(-1, '↑', 'Pindah ke atas'), button(1, '↓', 'Pindah ke bawah'));
}

/** Remembers a saved order across the dev-server reload that follows it. */
export const orderSavedNote = {
  set(tab: string) {
    try {
      sessionStorage.setItem('dashboard-order-saved', JSON.stringify({ tab, at: Date.now() }));
    } catch {
      /* storage unavailable */
    }
  },
  take(): string | undefined {
    try {
      const note = JSON.parse(sessionStorage.getItem('dashboard-order-saved') ?? 'null') as { tab: string; at: number } | null;
      sessionStorage.removeItem('dashboard-order-saved');
      return note && Date.now() - note.at < 30_000 ? note.tab : undefined;
    } catch {
      return undefined;
    }
  },
};

/** Small thumbnail for dashboard cards: the 480px copy, falling back to the original. */
export function thumbnail(src: string) {
  const small = src.startsWith('/') && /\.(webp|jpe?g|png)$/i.test(src) ? variantPath(src, 480) : src;
  const img = h('img', { src: small, alt: '', decoding: 'async' });
  if (small !== src) img.addEventListener('error', () => (img.src = src), { once: true });
  return img;
}

/** Selects Public/Private in a form's visibility radios. */
export function setVisibility(form: HTMLFormElement, isPrivate: boolean) {
  const radio = form.querySelector<HTMLInputElement>(`input[name="visibility"][value="${isPrivate ? 'private' : 'public'}"]`);
  if (radio) radio.checked = true;
}

/** Clickable Public/Private pill on a dashboard card. */
export function visibilityPill(isPrivate: boolean | undefined, toggle: () => void) {
  const pill = h(
    'button',
    {
      type: 'button',
      class: `db-vis ml-auto${isPrivate ? ' is-private' : ''}`,
      title: isPrivate ? 'Private: tidak tampil di situs. Klik untuk jadikan Public.' : 'Public: tampil di situs. Klik untuk jadikan Private.',
    },
    isPrivate ? '🔒 Private' : '🌐 Public',
  );
  pill.addEventListener('click', toggle);
  return pill;
}

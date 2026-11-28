/**
 * Validation for projects submitted from /dashboard.
 *
 * The dashboard sends a Project-shaped object. Images are either a path that
 * already exists ("/images/projects/<slug>/…") or a new upload as a data URL
 * ("data:image/webp;base64,…"). Everything is checked here before it is saved.
 */
import { VARIANT_WIDTHS, variantPath, withVariants } from './image-variants';
import type { GalleryImage, ImageAsset, Project, ProjectDetailBlock, ProjectLink, ProjectStatus, SocialPlatform } from '../types/portfolio';

export const HOBBY_CATEGORY = 'Hobby Projects';
export const IMAGE_DIR = '/images/projects';
export const MAX_GALLERY = 8;
const MAX_IMAGE_BYTES = 2.5 * 1024 * 1024;

const STATUSES: ProjectStatus[] = ['Live', 'Completed', 'In progress', 'Planning', 'Ongoing', 'Research'];
const PLATFORMS: SocialPlatform[] = [
  'github', 'linkedin', 'instagram', 'facebook', 'shop', 'tiktok', 'youtube', 'x', 'dribbble', 'website', 'email', 'whatsapp',
];
const IMAGE_TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif' };

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class ValidationError extends Error {}

/** A new image file to write, relative to /public. */
export interface PendingFile {
  path: string;
  base64: string;
}

type Raw = Record<string, unknown>;

export const fail = (message: string): never => {
  throw new ValidationError(message);
};

export function text(value: unknown, field: string, max: number, required = false): string | undefined {
  if (value === undefined || value === null || value === '') {
    if (required) fail(`${field} wajib diisi.`);
    return undefined;
  }
  if (typeof value !== 'string') return fail(`${field} harus berupa teks.`);
  const trimmed = value.trim();
  if (!trimmed) return required ? fail(`${field} wajib diisi.`) : undefined;
  if (trimmed.length > max) fail(`${field} maksimal ${max} karakter.`);
  return trimmed;
}

export function list(value: unknown, field: string, maxItems: number, maxLength: number): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return fail(`${field} harus berupa daftar.`);
  const items = value.map((item) => text(item, field, maxLength)).filter((item): item is string => !!item);
  if (items.length > maxItems) fail(`${field} maksimal ${maxItems} item.`);
  return [...new Set(items)];
}

export function url(value: unknown, field: string): string | undefined {
  const raw = text(value, field, 500);
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error();
    return parsed.href;
  } catch {
    return fail(`${field} bukan URL yang valid (harus diawali https://).`);
  }
}

function color(value: unknown, field: string): string {
  const raw = text(value, field, 9, true)!;
  if (!/^#[0-9a-fA-F]{6}$/.test(raw)) fail(`${field} harus warna hex, mis. #0ea5e9.`);
  return raw.toLowerCase();
}

/**
 * Resolves one image: keeps an existing path, or queues a new upload and
 * returns the path it will live at.
 */
export function parseImage(
  raw: unknown,
  field: string,
  ctx: { dir: string; allowedPaths: Set<string>; files: PendingFile[]; name: string },
): ImageAsset | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object') return fail(`${field} tidak valid.`);
  const data = raw as Raw;
  const src = text(data.src, `${field}`, 4_000_000);
  if (!src) return undefined;
  const alt = text(data.alt, `Alt text ${field}`, 300, true)!;
  const position = text(data.position, `Posisi ${field}`, 20);
  if (position && !/^\d{1,3}% \d{1,3}%$/.test(position)) fail(`Posisi ${field} harus seperti "50% 0%".`);

  let path: string;
  if (src.startsWith('data:')) {
    const match = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(src);
    const ext = match && IMAGE_TYPES[match[1]];
    if (!match || !ext) return fail(`${field}: format gambar harus WebP, JPG, PNG atau GIF.`);
    const bytes = Math.floor((match[2].length * 3) / 4);
    if (bytes > MAX_IMAGE_BYTES) fail(`${field} terlalu besar (maks 2,5 MB).`);
    path = `${ctx.dir}/${ctx.name}-${Date.now().toString(36)}.${ext}`;
    ctx.files.push({ path, base64: match[2] });
    // Resized copies made in the browser (not for GIFs). Same format as the original.
    const variants = (data.variants && typeof data.variants === 'object' ? data.variants : {}) as Raw;
    if (ext !== 'gif') {
      for (const width of VARIANT_WIDTHS) {
        const variant = variants[String(width)];
        if (variant === undefined) continue;
        const parts = typeof variant === 'string' ? /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(variant) : null;
        if (!parts || parts[1] !== match[1]) fail(`${field}: versi kecil gambar tidak valid.`);
        if ((parts![2].length * 3) / 4 > MAX_IMAGE_BYTES) fail(`${field} terlalu besar.`);
        ctx.files.push({ path: variantPath(path, width), base64: parts![2] });
      }
    }
  } else {
    if (!ctx.allowedPaths.has(src)) fail(`${field}: path gambar tidak dikenal.`);
    path = src;
  }
  return { src: path, alt, ...(position && { position }) };
}

/** Every file a list of image paths owns, including resized copies. */
export const filesOf = (paths: string[]) => paths.flatMap(withVariants);

/** All image paths a project references. */
export function imagePaths(project: Project | undefined): string[] {
  if (!project) return [];
  return [project.cover?.src, ...(project.gallery ?? []).map((item) => item.src)].filter(
    (src): src is string => typeof src === 'string',
  );
}

/**
 * Validates a submitted project. `previous` is the stored version when editing,
 * so its existing images may be kept.
 */
export function parseProject(input: unknown, previous?: Project): { project: Project; files: PendingFile[] } {
  if (!input || typeof input !== 'object') fail('Data proyek tidak valid.');
  const raw = input as Raw;

  const slug = text(raw.slug, 'Slug', 80, true)!;
  if (!SLUG_PATTERN.test(slug)) fail('Slug hanya boleh huruf kecil, angka dan tanda hubung, mis. "toko-online-saya".');

  const files: PendingFile[] = [];
  const allowedPaths = new Set(imagePaths(previous));

  let isHobbyProject = raw.isHobbyProject === true;
  let category = text(raw.category, 'Kategori', 60, !isHobbyProject) ?? HOBBY_CATEGORY;
  if (isHobbyProject) category = HOBBY_CATEGORY;
  if (category === HOBBY_CATEGORY) isHobbyProject = true;

  const status = text(raw.status, 'Status', 20) as ProjectStatus | undefined;
  if (status && !STATUSES.includes(status)) fail('Status tidak dikenal.');

  const palette = Array.isArray(raw.palette) ? raw.palette : [];
  const linksRaw = (raw.links && typeof raw.links === 'object' ? raw.links : {}) as Raw;

  const more: ProjectLink[] = (Array.isArray(linksRaw.more) ? linksRaw.more : []).map((item, index) => {
    const link = (item ?? {}) as Raw;
    const platform = text(link.platform, `Platform link ${index + 1}`, 20, true) as SocialPlatform;
    if (!PLATFORMS.includes(platform)) fail(`Platform link ${index + 1} tidak dikenal.`);
    return {
      label: text(link.label, `Label link ${index + 1}`, 60, true)!,
      url: url(link.url, `URL link ${index + 1}`) ?? fail(`URL link ${index + 1} wajib diisi.`),
      platform,
    };
  });
  if (more.length > 10) fail('Maksimal 10 link tambahan.');

  const details: ProjectDetailBlock[] = (Array.isArray(raw.details) ? raw.details : []).map((item, index) => {
    const block = (item ?? {}) as Raw;
    const heading = text(block.heading, `Judul detail ${index + 1}`, 120, true)!;
    const body = Array.isArray(block.body)
      ? list(block.body, `Isi detail ${index + 1}`, 30, 600)
      : text(block.body, `Isi detail ${index + 1}`, 4000, true)!;
    if (Array.isArray(body) && body.length === 0) fail(`Isi detail ${index + 1} wajib diisi.`);
    return { heading, body };
  });
  if (details.length > 12) fail('Maksimal 12 blok detail.');

  const ctx = { dir: `${IMAGE_DIR}/${slug}`, allowedPaths, files };
  const cover = parseImage(raw.cover, 'Cover', { ...ctx, name: 'cover' });

  const galleryRaw = Array.isArray(raw.gallery) ? raw.gallery : [];
  if (galleryRaw.length > MAX_GALLERY) fail(`Galeri maksimal ${MAX_GALLERY} gambar.`);
  const gallery: GalleryImage[] = galleryRaw
    .map((item, index) => {
      const asset = parseImage(item, `Galeri ${index + 1}`, { ...ctx, name: `gallery-${index + 1}` });
      if (!asset) return undefined;
      const caption = text((item as Raw)?.caption, `Caption galeri ${index + 1}`, 300);
      return { ...asset, ...(caption && { caption }) };
    })
    .filter((item): item is GalleryImage => !!item);

  const live = url(linksRaw.live, 'Link live');
  const repo = url(linksRaw.repo, 'Link repository');

  const project: Project = {
    slug,
    title: text(raw.title, 'Judul', 160, true)!,
    summary: text(raw.summary, 'Ringkasan', 400, true)!,
    ...(text(raw.description, 'Deskripsi', 4000) && { description: text(raw.description, 'Deskripsi', 4000) }),
    category,
    tags: list(raw.tags, 'Tags', 20, 40),
    tech: list(raw.tech, 'Tech', 30, 40),
    ...(status && { status }),
    ...(text(raw.year, 'Tahun', 40) && { year: text(raw.year, 'Tahun', 40) }),
    ...(text(raw.role, 'Peran', 80) && { role: text(raw.role, 'Peran', 80) }),
    ...(text(raw.company, 'Perusahaan', 80) && { company: text(raw.company, 'Perusahaan', 80) }),
    ...(cover && { cover }),
    palette: [color(palette[0], 'Warna 1'), color(palette[1], 'Warna 2')],
    ...((live || repo || more.length > 0) && {
      links: { ...(live && { live }), ...(repo && { repo }), ...(more.length > 0 && { more }) },
    }),
    ...(details.length > 0 && { details }),
    ...(gallery.length > 0 && { gallery }),
    ...(raw.featured === true && { featured: true }),
    ...(isHobbyProject && { isHobbyProject: true }),
    ...(raw.private === true && { private: true }),
  };

  return { project, files };
}

/**
 * Applies a manual order from /dashboard. `order` must list exactly the
 * current keys; otherwise the list changed elsewhere and the dashboard should reload.
 */
export function reorder<T>(items: T[], order: unknown, key: (item: T) => string): T[] {
  if (!Array.isArray(order) || !order.every((value) => typeof value === 'string')) fail('Urutan tidak valid.');
  const byKey = new Map(items.map((item) => [key(item), item]));
  const keys = order as string[];
  if (keys.length !== items.length || new Set(keys).size !== keys.length || !keys.every((value) => byKey.has(value))) {
    fail('Daftar sudah berubah. Muat ulang dashboard lalu atur urutannya lagi.');
  }
  return keys.map((value) => byKey.get(value)!);
}

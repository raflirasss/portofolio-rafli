/**
 * Validation for certificates submitted from /dashboard.
 *
 * Like projects, the preview image is an existing path or a new data URL, and
 * the PDF is an existing path or a new "data:application/pdf;base64,…" upload.
 */
import type { Certificate } from '../types/portfolio';
import { fail, list, parseImage, SLUG_PATTERN, text, url, type PendingFile } from './admin-project';
import { withVariants } from './image-variants';

export const CERT_IMAGE_DIR = '/images/certificates';
export const CERT_FILE_DIR = '/documents/certificates';
/** The preview image travels in the same request, so the PDF stays under Vercel's ~4.5 MB limit. */
export const MAX_CERT_PDF_BYTES = 2.5 * 1024 * 1024;

type Raw = Record<string, unknown>;

/** Files a certificate owns: preview image (with resized copies) and its PDF. */
export function certificateFiles(certificate: Certificate | undefined): string[] {
  if (!certificate) return [];
  const files: string[] = [];
  if (typeof certificate.image?.src === 'string') files.push(...withVariants(certificate.image.src));
  if (certificate.file?.startsWith(`${CERT_FILE_DIR}/`)) files.push(certificate.file);
  return files;
}

/** Newest first; dates that can't be read go last in their original order. */
export function sortCertificates(items: Certificate[]): Certificate[] {
  const time = (certificate: Certificate) => {
    const value = Date.parse(certificate.date);
    return Number.isNaN(value) ? -Infinity : value;
  };
  return items
    .map((certificate, index) => ({ certificate, index }))
    .sort((a, b) => time(b.certificate) - time(a.certificate) || a.index - b.index)
    .map(({ certificate }) => certificate);
}

export function parseCertificate(input: unknown, previous?: Certificate): { certificate: Certificate; files: PendingFile[] } {
  if (!input || typeof input !== 'object') fail('Data sertifikat tidak valid.');
  const raw = input as Raw;

  const id = text(raw.id, 'ID', 80, true)!;
  if (!SLUG_PATTERN.test(id)) fail('ID hanya boleh huruf kecil, angka dan tanda hubung.');

  const files: PendingFile[] = [];
  const allowedPaths = new Set(typeof previous?.image?.src === 'string' ? [previous.image.src] : []);
  const image = parseImage(raw.image, 'Gambar sertifikat', { dir: `${CERT_IMAGE_DIR}/${id}`, allowedPaths, files, name: 'preview' });

  let file: string | undefined;
  const fileInput = text(raw.file, 'File PDF', 4_500_000);
  if (fileInput?.startsWith('data:')) {
    const match = /^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/.exec(fileInput);
    if (!match) fail('File sertifikat harus berupa PDF.');
    const bytes = Buffer.from(match![1], 'base64');
    if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') fail('File sertifikat bukan PDF yang valid.');
    if (bytes.length > MAX_CERT_PDF_BYTES) fail('PDF sertifikat terlalu besar (maks 2,5 MB). Kompres dulu.');
    file = `${CERT_FILE_DIR}/${id}-${Date.now().toString(36)}.pdf`;
    files.push({ path: file, base64: match![1] });
  } else if (fileInput) {
    if (fileInput !== previous?.file) fail('Path PDF tidak dikenal.');
    file = fileInput;
  }

  const description = text(raw.description, 'Deskripsi', 1500);
  const kind = text(raw.kind, 'Jenis', 120);
  const validUntil = text(raw.validUntil, 'Berlaku sampai', 40);
  const credentialId = text(raw.credentialId, 'ID kredensial', 120);
  const credentialUrl = url(raw.credentialUrl, 'Link verifikasi');
  const tags = list(raw.tags, 'Tags', 10, 40);

  const certificate: Certificate = {
    id,
    title: text(raw.title, 'Judul', 160, true)!,
    issuer: text(raw.issuer, 'Penerbit', 80, true)!,
    ...(kind && { kind }),
    date: text(raw.date, 'Tanggal terbit', 40, true)!,
    ...(validUntil && { validUntil }),
    ...(credentialId && { credentialId }),
    ...(credentialUrl && { credentialUrl }),
    ...(description && { description }),
    ...(image && { image }),
    ...(file && { file }),
    ...(tags.length > 0 && { tags }),
  };
  return { certificate, files };
}

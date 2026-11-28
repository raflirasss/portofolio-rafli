/**
 * Certificates for /dashboard. Saved to src/data/certificates.json in the
 * order chosen on the dashboard, plus the preview image and PDF in /public.
 *
 *   GET     → all certificates
 *   POST    → create { certificate }
 *   PUT     → update { certificate }   (matched by id)
 *   DELETE  → remove ?id=<id>
 *   PATCH   → reorder { order: [id, …] }   (order shown on the site)
 */
import type { APIRoute } from 'astro';
import type { Certificate } from '../../../types/portfolio';
import { handle, json } from '../../../utils/admin-api';
import { certificateFiles, parseCertificate } from '../../../utils/admin-certificate';
import { reorder, ValidationError } from '../../../utils/admin-project';
import { CERTIFICATES_PATH, getStore } from '../../../utils/admin-store';

export const prerender = false;

const store = () => getStore<Certificate>(CERTIFICATES_PATH);

export const GET: APIRoute = ({ request }) =>
  handle(request, async () => {
    const certificates = store();
    return json({ mode: certificates.mode, certificates: await certificates.list() });
  });

const save = (request: Request, isNew: boolean) =>
  handle(request, async () => {
    const body = (await request.json()) as { certificate?: unknown };
    const certificates = store();
    let id = '';
    await certificates.update((items) => {
      const idInput = (body.certificate as { id?: unknown } | undefined)?.id;
      const index = items.findIndex((item) => item.id === idInput);
      if (isNew && index !== -1) throw new ValidationError('Sertifikat dengan ID ini sudah ada. Ubah judulnya sedikit.');
      if (!isNew && index === -1) throw new ValidationError('Sertifikat tidak ditemukan (mungkin sudah dihapus).');
      const previous = isNew ? undefined : items[index];
      const { certificate, files } = parseCertificate(body.certificate, previous);
      id = certificate.id!;

      const kept = new Set(certificateFiles(certificate));
      const next = [...items];
      // New certificates go to the top; edits keep their place.
      if (isNew) next.unshift(certificate);
      else next[index] = certificate;
      return {
        items: next,
        add: files,
        remove: certificateFiles(previous).filter((path) => !kept.has(path)),
        message: `${isNew ? 'feat: add' : 'chore: update'} certificate "${certificate.title}" from dashboard`,
      };
    });
    return json({ ok: true, id, mode: certificates.mode }, isNew ? 201 : 200);
  });

export const POST: APIRoute = ({ request }) => save(request, true);
export const PUT: APIRoute = ({ request }) => save(request, false);

export const DELETE: APIRoute = ({ request, url }) =>
  handle(request, async () => {
    const id = url.searchParams.get('id');
    const certificates = store();
    await certificates.update((items) => {
      const certificate = items.find((item) => item.id === id);
      if (!certificate) throw new ValidationError('Sertifikat tidak ditemukan.');
      return {
        items: items.filter((item) => item !== certificate),
        add: [],
        remove: certificateFiles(certificate),
        message: `chore: remove certificate "${certificate.title}" from dashboard`,
      };
    });
    return json({ ok: true, mode: certificates.mode });
  });

export const PATCH: APIRoute = ({ request }) =>
  handle(request, async () => {
    const body = (await request.json()) as { order?: unknown };
    const certificates = store();
    await certificates.update((items) => ({
      items: reorder(items, body.order, (certificate) => certificate.id!),
      add: [],
      remove: [],
      message: 'chore: reorder certificates from dashboard',
    }));
    return json({ ok: true, mode: certificates.mode });
  });

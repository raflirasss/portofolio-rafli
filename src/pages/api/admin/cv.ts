/**
 * Replace the downloadable CV from /dashboard.
 *
 *   PUT { file: "data:application/pdf;base64,…" }  → overwrites public/documents/cv.pdf
 *
 * Saved like projects: on disk in dev, as a GitHub commit in production.
 */
import type { APIRoute } from 'astro';
import { cv } from '../../../data/cv';
import { handle, json } from '../../../utils/admin-api';
import { ValidationError } from '../../../utils/admin-project';
import { getStore } from '../../../utils/admin-store';

export const prerender = false;

/** Vercel functions accept ~4.5 MB per request; base64 adds a third on top. */
export const MAX_CV_BYTES = 3 * 1024 * 1024;

export const PUT: APIRoute = ({ request }) =>
  handle(request, async () => {
    const body = (await request.json()) as { file?: unknown };
    const match = typeof body.file === 'string' ? /^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/.exec(body.file) : null;
    if (!match) throw new ValidationError('File CV harus berupa PDF.');
    const bytes = Buffer.from(match[1], 'base64');
    if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new ValidationError('File ini bukan PDF yang valid.');
    if (bytes.length > MAX_CV_BYTES) throw new ValidationError('CV terlalu besar (maks 3 MB). Kompres PDF-nya dulu.');

    const store = getStore();
    await store.update(() => ({
      add: [{ path: cv.path, base64: match[1] }],
      remove: [],
      message: 'chore: update CV from dashboard',
    }));
    return json({ ok: true, mode: store.mode, path: cv.path, size: bytes.length });
  });

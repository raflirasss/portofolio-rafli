/**
 * Admin API for /dashboard. Runs on demand (Vercel function); the rest of the
 * site stays static. Every request needs `Authorization: Bearer <ADMIN_PASSWORD>`.
 *
 *   GET     → projects added from the dashboard
 *   POST    → create   { project }
 *   PUT     → update   { project }            (matched by slug)
 *   DELETE  → remove   ?slug=<slug>
 */
import type { APIRoute } from 'astro';
import { createHash, timingSafeEqual } from 'node:crypto';
import { getSecret } from 'astro:env/server';
import { filesOf, imagePaths, parseProject, ValidationError } from '../../../utils/admin-project';
import { getStore, StoreError } from '../../../utils/admin-store';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });

const digest = (value: string) => createHash('sha256').update(value).digest();

async function authorize(request: Request): Promise<Response | undefined> {
  const password = getSecret('ADMIN_PASSWORD');
  if (!password) return json({ error: 'ADMIN_PASSWORD belum diatur di server.' }, 503);
  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!timingSafeEqual(digest(given), digest(password))) {
    await new Promise((resolve) => setTimeout(resolve, 600)); // slow down guessing
    return json({ error: 'Password salah.' }, 401);
  }
  return undefined;
}

async function handle(request: Request, run: () => Promise<Response>) {
  const denied = await authorize(request);
  if (denied) return denied;
  try {
    return await run();
  } catch (error) {
    if (error instanceof ValidationError) return json({ error: error.message }, 400);
    if (error instanceof StoreError) return json({ error: error.message }, 502);
    if (error instanceof SyntaxError) return json({ error: 'Data yang dikirim tidak valid.' }, 400);
    console.error('[admin]', error);
    return json({ error: 'Terjadi kesalahan di server.' }, 500);
  }
}

export const GET: APIRoute = ({ request }) =>
  handle(request, async () => {
    const store = getStore();
    return json({ mode: store.mode, projects: await store.list() });
  });

const save = (request: Request, isNew: boolean) =>
  handle(request, async () => {
    const body = (await request.json()) as { project?: unknown };
    const store = getStore();
    let slug = '';
    await store.update((projects) => {
      const slugInput = (body.project as { slug?: unknown } | undefined)?.slug;
      const index = projects.findIndex((item) => item.slug === slugInput);
      if (isNew && index !== -1) throw new ValidationError('Slug sudah dipakai proyek lain.');
      if (!isNew && index === -1) throw new ValidationError('Proyek tidak ditemukan (mungkin sudah dihapus).');
      const previous = isNew ? undefined : projects[index];
      const { project, files } = parseProject(body.project, previous);
      slug = project.slug;

      const kept = new Set(imagePaths(project));
      const next = [...projects];
      if (isNew) next.push(project);
      else next[index] = project;
      return {
        projects: next,
        add: files,
        remove: filesOf(imagePaths(previous).filter((path) => !kept.has(path))),
        message: `${isNew ? 'feat: add' : 'chore: update'} project "${project.title}" from dashboard`,
      };
    });
    return json({ ok: true, slug, mode: store.mode }, isNew ? 201 : 200);
  });

export const POST: APIRoute = ({ request }) => save(request, true);
export const PUT: APIRoute = ({ request }) => save(request, false);

export const DELETE: APIRoute = ({ request, url }) =>
  handle(request, async () => {
    const slug = url.searchParams.get('slug');
    const store = getStore();
    await store.update((projects) => {
      const project = projects.find((item) => item.slug === slug);
      if (!project) throw new ValidationError('Proyek tidak ditemukan.');
      return {
        projects: projects.filter((item) => item !== project),
        add: [],
        remove: filesOf([...new Set(imagePaths(project))]),
        message: `chore: remove project "${project.title}" from dashboard`,
      };
    });
    return json({ ok: true, mode: store.mode });
  });

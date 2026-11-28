/**
 * Admin API for /dashboard. Runs on demand (Vercel function); the rest of the
 * site stays static. Every request needs `Authorization: Bearer <ADMIN_PASSWORD>`.
 *
 *   GET     → projects added from the dashboard
 *   POST    → create   { project }
 *   PUT     → update   { project }            (matched by slug)
 *   DELETE  → remove   ?slug=<slug>
 *   PATCH   → reorder  { order: [slug, …] }   (order shown on the site)
 */
import type { APIRoute } from 'astro';
import { handle, json } from '../../../utils/admin-api';
import { filesOf, imagePaths, parseProject, reorder, ValidationError } from '../../../utils/admin-project';
import { getStore } from '../../../utils/admin-store';

export const prerender = false;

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
        items: next,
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
        items: projects.filter((item) => item !== project),
        add: [],
        remove: filesOf([...new Set(imagePaths(project))]),
        message: `chore: remove project "${project.title}" from dashboard`,
      };
    });
    return json({ ok: true, mode: store.mode });
  });

export const PATCH: APIRoute = ({ request }) =>
  handle(request, async () => {
    const body = (await request.json()) as { order?: unknown };
    const store = getStore();
    await store.update((projects) => ({
      items: reorder(projects, body.order, (project) => project.slug),
      add: [],
      remove: [],
      message: 'chore: reorder projects from dashboard',
    }));
    return json({ ok: true, mode: store.mode });
  });

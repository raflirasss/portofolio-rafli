/**
 * Shared pieces for the /api/admin/* endpoints: password check, JSON
 * responses and error mapping. Every request needs
 * `Authorization: Bearer <ADMIN_PASSWORD>`.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { getSecret } from 'astro:env/server';
import { ValidationError } from './admin-project';
import { StoreError } from './admin-store';

export const json = (body: unknown, status = 200) =>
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

/** Checks the password, runs the handler and turns known errors into JSON responses. */
export async function handle(request: Request, run: () => Promise<Response>) {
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

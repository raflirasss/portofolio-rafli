/**
 * Shared pieces for the /api/admin/* endpoints: session check, JSON
 * responses and error mapping. Requests need the session cookie set by
 * POST /api/admin/login (see utils/admin-auth.ts), must come from this site
 * and carry the `X-Dashboard: 1` header the dashboard adds.
 */
import { getSecret } from 'astro:env/server';
import { readCookie, sameOrigin, SESSION_COOKIE, verifySession } from './admin-auth';
import { ValidationError } from './admin-project';
import { StoreError } from './admin-store';

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
      ...headers,
    },
  });

function authorize(request: Request): Response | undefined {
  if (!getSecret('ADMIN_PASSWORD')) return json({ error: 'ADMIN_PASSWORD belum diatur di server.' }, 503);
  const url = new URL(request.url);
  // Cross-site requests can't add custom headers without a CORS preflight we never allow.
  if (!sameOrigin(request, url) || request.headers.get('x-dashboard') !== '1') {
    return json({ error: 'Permintaan ditolak.' }, 403);
  }
  if (!verifySession(readCookie(request, SESSION_COOKIE))) {
    return json({ error: 'Sesi berakhir. Silakan masuk lagi.' }, 401);
  }
  return undefined;
}

/** Checks the session, runs the handler and turns known errors into JSON responses. */
export async function handle(request: Request, run: () => Promise<Response>) {
  const denied = authorize(request);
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

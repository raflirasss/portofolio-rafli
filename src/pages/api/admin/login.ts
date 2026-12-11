/**
 * Dashboard login.
 *
 *   GET     → { authenticated }             is the session still valid?
 *   POST    → { password }                  sets the session cookie
 *   DELETE  →                               signs out (clears the cookie)
 *
 * Wrong logins are slowed down and lock the IP out after 5 tries for 15
 * minutes (see utils/admin-auth.ts).
 */
import type { APIRoute } from 'astro';
import { getSecret } from 'astro:env/server';
import {
  checkPassword,
  clearFailures,
  clearSessionCookie,
  clientIp,
  createSession,
  lockedMinutes,
  passwordIsWeak,
  readCookie,
  recordFailure,
  sameOrigin,
  SESSION_COOKIE,
  sessionCookie,
  verifySession,
} from '../../../utils/admin-auth';
import { json } from '../../../utils/admin-api';

export const prerender = false;

const isSecure = (url: URL) => url.protocol === 'https:';

export const GET: APIRoute = ({ request }) =>
  json({ authenticated: verifySession(readCookie(request, SESSION_COOKIE)) });

export const POST: APIRoute = async ({ request, url, clientAddress }) => {
  if (!getSecret('ADMIN_PASSWORD')) return json({ error: 'ADMIN_PASSWORD belum diatur di server.' }, 503);
  if (!sameOrigin(request, url) || request.headers.get('x-dashboard') !== '1') return json({ error: 'Permintaan ditolak.' }, 403);

  let ip = 'unknown';
  try {
    ip = clientIp(request, clientAddress);
  } catch {
    ip = clientIp(request);
  }

  const locked = await lockedMinutes(ip);
  if (locked) {
    return json({ error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${locked} menit.` }, 429, { 'Retry-After': String(locked * 60) });
  }

  let body: { password?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: 'Data yang dikirim tidak valid.' }, 400);
  }
  const password = typeof body.password === 'string' ? body.password.slice(0, 500) : '';

  if (!checkPassword(password)) {
    const left = await recordFailure(ip);
    const hint = left > 0 ? ` Sisa ${left} percobaan sebelum diblokir 15 menit.` : ' Diblokir 15 menit.';
    return json({ error: `Password salah.${hint}` }, left > 0 ? 401 : 429);
  }

  await clearFailures(ip);
  const session = createSession()!;
  return json(
    { ok: true, weakPassword: passwordIsWeak() },
    200,
    { 'Set-Cookie': sessionCookie(session.token, session.maxAge, isSecure(url)) },
  );
};

export const DELETE: APIRoute = ({ url }) => json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie(isSecure(url)) });

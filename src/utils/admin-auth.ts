/**
 * Login security for /dashboard.
 *
 * - Sessions: after a correct login the browser gets a signed, HttpOnly,
 *   SameSite=Strict cookie that expires after 12 hours. The password itself
 *   is never sent again. Changing ADMIN_PASSWORD signs everyone out.
 * - Lockout: 5 wrong logins from one IP lock that IP out for 15 minutes, and
 *   every wrong attempt is slowed down. Counts are kept in Upstash Redis when
 *   UPSTASH_REDIS_REST_URL/TOKEN are set (shared by every server instance),
 *   otherwise in memory (per instance; still slows guessing down).
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { getSecret } from 'astro:env/server';

export const SESSION_COOKIE = 'dashboard_session';
const SESSION_HOURS = 12;
export const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
/** Below this length the dashboard shows a warning to pick a stronger password. */
export const MIN_PASSWORD_LENGTH = 12;

const sha256 = (value: string) => createHash('sha256').update(value).digest();
const equal = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b));
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/* ── Sessions ─────────────────────────────────────────────────────────── */

function sessionKey(): Buffer | undefined {
  const password = getSecret('ADMIN_PASSWORD');
  if (!password) return undefined;
  return sha256(`dashboard-session:${password}:${getSecret('ADMIN_SESSION_SECRET') ?? ''}`);
}

const sign = (key: Buffer, payload: string) => createHmac('sha256', key).update(payload).digest('base64url');

export function createSession(): { token: string; maxAge: number } | undefined {
  const key = sessionKey();
  if (!key) return undefined;
  const maxAge = SESSION_HOURS * 3600;
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + maxAge * 1000 })).toString('base64url');
  return { token: `${payload}.${sign(key, payload)}`, maxAge };
}

export function verifySession(token: string | undefined): boolean {
  const key = sessionKey();
  if (!key || !token) return false;
  const [payload, signature] = token.split('.');
  if (!payload || !signature || !equal(signature, sign(key, payload))) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: number };
    return typeof exp === 'number' && exp > Date.now();
  } catch {
    return false;
  }
}

export function sessionCookie(token: string, maxAge: number, secure: boolean) {
  return `${SESSION_COOKIE}=${token}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}
export const clearSessionCookie = (secure: boolean) =>
  `${SESSION_COOKIE}=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`;

export function readCookie(request: Request, name: string) {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return undefined;
}

/* ── Password ─────────────────────────────────────────────────────────── */

export const checkPassword = (given: string) => {
  const password = getSecret('ADMIN_PASSWORD');
  return !!password && equal(given, password);
};

export const passwordIsWeak = () => (getSecret('ADMIN_PASSWORD') ?? '').length < MIN_PASSWORD_LENGTH;

/* ── Failed-attempt counter ───────────────────────────────────────────── */

interface Counter {
  get(key: string): Promise<number>;
  /** Adds one and (re)starts the window; returns the new count. */
  hit(key: string, seconds: number): Promise<number>;
  clear(key: string): Promise<void>;
}

const memory = new Map<string, { count: number; until: number }>();
const memoryCounter: Counter = {
  async get(key) {
    const entry = memory.get(key);
    if (!entry || entry.until < Date.now()) return 0;
    return entry.count;
  },
  async hit(key, seconds) {
    const count = (await this.get(key)) + 1;
    memory.set(key, { count, until: Date.now() + seconds * 1000 });
    return count;
  },
  async clear(key) {
    memory.delete(key);
  },
};

function upstashCounter(url: string, token: string): Counter {
  const call = async (commands: (string | number)[][]) => {
    const response = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
    });
    if (!response.ok) throw new Error(`Upstash ${response.status}`);
    return (await response.json()) as { result: unknown }[];
  };
  return {
    async get(key) {
      const [result] = await call([['GET', key]]);
      return Number(result?.result ?? 0) || 0;
    },
    async hit(key, seconds) {
      const [count] = await call([['INCR', key], ['EXPIRE', key, seconds]]);
      return Number(count?.result ?? 0) || 0;
    },
    async clear(key) {
      await call([['DEL', key]]);
    },
  };
}

/** Upstash when configured; falls back to memory if it is unreachable. */
function counter(): Counter {
  const url = getSecret('UPSTASH_REDIS_REST_URL');
  const token = getSecret('UPSTASH_REDIS_REST_TOKEN');
  if (!url || !token) return memoryCounter;
  const remote = upstashCounter(url, token);
  const safe = <T>(run: (c: Counter) => Promise<T>) => run(remote).catch(() => run(memoryCounter));
  return {
    get: (key) => safe((c) => c.get(key)),
    hit: (key, seconds) => safe((c) => c.hit(key, seconds)),
    clear: (key) => safe((c) => c.clear(key)),
  };
}

const failKey = (ip: string) => `dashboard:login-fail:${ip}`;

/** Minutes left on a lockout for this IP, or 0. */
export async function lockedMinutes(ip: string) {
  return (await counter().get(failKey(ip))) >= MAX_FAILURES ? LOCK_MINUTES : 0;
}

/** Records a wrong login; returns how many tries are left before the lock. */
export async function recordFailure(ip: string) {
  const count = await counter().hit(failKey(ip), LOCK_MINUTES * 60);
  // Each further miss waits longer: 1 s, 2 s, 3 s … (max 5 s).
  await sleep(Math.min(5000, 1000 * count));
  return Math.max(0, MAX_FAILURES - count);
}

export const clearFailures = (ip: string) => counter().clear(failKey(ip));

/** Best-effort client IP behind Vercel's proxy. */
export function clientIp(request: Request, fallback?: string) {
  return (
    request.headers.get('x-real-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    fallback ??
    'unknown'
  );
}

/** Blocks cross-site requests: the Origin (when sent) must be this site. */
export function sameOrigin(request: Request, url: URL) {
  const origin = request.headers.get('origin');
  return !origin || origin === url.origin;
}

/**
 * Sign-in for a server that is reachable from the internet.
 *
 * One shared workspace password (SLOTLY_PASSWORD). A correct password sets a signed, HttpOnly
 * cookie. With no password set the server only starts on a loopback address (the desktop app and
 * local development), where it keeps behaving as before.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';

const COOKIE = 'slotly_session';
const SESSION_MS = 14 * 24 * 60 * 60 * 1000;

const password = process.env.SLOTLY_PASSWORD ?? '';
export const authRequired = password.length > 0;

if (authRequired && password.length < 10) {
  console.error('SLOTLY_PASSWORD must be at least 10 characters.');
  process.exit(1);
}

/** Calls the MCP bridge makes to this same process carry this per-run secret instead of a cookie. */
export const INTERNAL_KEY = randomBytes(24).toString('hex');

const secret = process.env.SLOTLY_SESSION_SECRET?.trim() || createHash('sha256').update(`slotly-session:${password}`).digest('hex');

const sign = (value: string) => createHmac('sha256', secret).update(value).digest('base64url');

function safeEqual(a: string, b: string): boolean {
  const x = createHash('sha256').update(a).digest();
  const y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y);
}

function readCookie(req: Request): string | undefined {
  const raw = req.header('cookie');
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return undefined;
}

function validSession(token: string | undefined): boolean {
  if (!token) return false;
  const dot = token.lastIndexOf('.');
  if (dot < 1) return false;
  const expires = token.slice(0, dot);
  if (!/^\d{10,15}$/.test(expires) || Number(expires) < Date.now()) return false;
  return safeEqual(token.slice(dot + 1), sign(expires));
}

/** True when this request may use the API. Always true when no password is configured. */
export function isAuthenticated(req: Request): boolean {
  if (!authRequired) return true;
  const internal = req.header('x-slotly-internal');
  if (internal && safeEqual(internal, INTERNAL_KEY)) return true;
  return validSession(readCookie(req));
}

/**
 * Mounted on /api, so it matches exactly the paths the API routers match (Express ignores case there).
 * Everything needs a sign-in except the sign-in routes, health and the OAuth return. Fails closed.
 */
export const requireAuth: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
  if (isAuthenticated(req)) return next();
  const p = req.path.toLowerCase().replace(/\/+$/, '');
  if (p === '/health' || p === '/connect/callback' || p === '/auth' || p.startsWith('/auth/')) return next();
  res.status(401).json({ message: 'Sign in to continue.' });
};

// Slows down password guessing: 8 wrong tries per address per 15 minutes.
const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRIES = 8;
const MAX_TRACKED = 5000;
// Guesses from all addresses together, so rotating addresses (or a spoofed header) can't enable unlimited tries.
const GLOBAL_MAX = 60;
let globalFails = { count: 0, resetAt: 0 };
let throttle: Promise<unknown> = Promise.resolve();
let waiting = 0;
const waitingByIp = new Map<string, number>();
const MAX_WAITING = 20;

export function authRoutes(): express.Router {
  const r = express.Router();

  r.get('/me', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ authRequired, authenticated: isAuthenticated(req) });
  });

  r.post('/login', express.json({ limit: '4kb' }), async (req: Request, res: Response) => {
    if (!authRequired) return void res.json({ authRequired, authenticated: true });
    const key = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    let now = Date.now();
    if (globalFails.resetAt <= now) globalFails = { count: 0, resetAt: now + WINDOW_MS };
    // Under a flood of wrong guesses, attempts queue up and are handled about one per 1.5s overall. The line is
    // capped: when it is full, new attempts get an immediate 429, so guessing stays slow and memory stays bounded.
    // (If a flood ever locks you out, it clears within minutes, or restart the server after changing the password.)
    if (globalFails.count >= GLOBAL_MAX) {
      if (waiting >= MAX_WAITING || (waitingByIp.get(key) ?? 0) >= 2) {
        res.setHeader('Retry-After', '60');
        res.status(429).json({ message: 'Too many tries. Wait a few minutes and try again.' });
        return;
      }
      waiting += 1;
      waitingByIp.set(key, (waitingByIp.get(key) ?? 0) + 1);
      const turn = throttle.then(() => new Promise((r) => setTimeout(r, 1500)));
      throttle = turn;
      await turn;
      waiting -= 1;
      const left = (waitingByIp.get(key) ?? 1) - 1;
      if (left > 0) waitingByIp.set(key, left);
      else waitingByIp.delete(key);
    }
    now = Date.now();
    const slot = attempts.get(key);
    if (slot && slot.resetAt > now && slot.count >= MAX_TRIES) {
      res.status(429).json({ message: 'Too many tries. Wait a few minutes and try again.' });
      return;
    }
    const given = String((req.body as { password?: unknown } | undefined)?.password ?? '');
    if (!safeEqual(given, password)) {
      globalFails.count += 1;
      if (attempts.size >= MAX_TRACKED) attempts.clear();
      attempts.set(key, slot && slot.resetAt > now ? { ...slot, count: slot.count + 1 } : { count: 1, resetAt: now + WINDOW_MS });
      res.status(401).json({ message: 'That password is not right.' });
      return;
    }
    attempts.delete(key);
    const expires = String(now + SESSION_MS);
    const flags = ['Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${SESSION_MS / 1000}`];
    if (req.secure) flags.push('Secure');
    res.setHeader('Set-Cookie', `${COOKIE}=${expires}.${sign(expires)}; ${flags.join('; ')}`);
    res.json({ authRequired, authenticated: true });
  });

  r.post('/logout', (req: Request, res: Response) => {
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${req.secure ? '; Secure' : ''}`);
    res.json({ authRequired, authenticated: false });
  });

  // Old entries would otherwise pile up for addresses that never come back.
  setInterval(() => {
    const t = Date.now();
    for (const [k, v] of attempts) if (v.resetAt <= t) attempts.delete(k);
  }, WINDOW_MS).unref();

  return r;
}

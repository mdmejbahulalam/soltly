/**
 * Accounts and sign-in for a server that is reachable from the internet.
 *
 * Each person has their own account (email + password, hashed with scrypt). A sign-in sets an
 * HttpOnly cookie holding a random token; only a hash of that token is stored, so sessions can be
 * revoked (sign out, password change, password reset) and a copy of the database can't be replayed.
 *
 * SLOTLY_PASSWORD turns this on. It doubles as the access code needed to create an account, so the
 * public can't register. With no SLOTLY_PASSWORD the server only starts on a loopback address (the
 * desktop app and local development), where it keeps behaving as before with no sign-in.
 */
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { db } from './db.js';

export type Role = 'owner' | 'admin' | 'editor' | 'approver' | 'viewer';
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

const accessCode = process.env.SLOTLY_PASSWORD ?? '';
export const authRequired = accessCode.length > 0;
if (authRequired && accessCode.length < 10) {
  console.error('SLOTLY_PASSWORD must be at least 10 characters.');
  process.exit(1);
}

const OWNER_EMAIL = (process.env.SLOTLY_OWNER_EMAIL ?? '').trim().toLowerCase();
const PUBLIC_URL = (process.env.PUBLIC_URL ?? '').trim().replace(/\/$/, '');
const SESSION_MS = 14 * 24 * 60 * 60 * 1000;
const RESET_MS = 60 * 60 * 1000;

/** Calls the MCP bridge makes to this same process carry this per-run secret instead of a cookie. */
export const INTERNAL_KEY = randomBytes(24).toString('hex');

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}
const nowIso = () => new Date().toISOString();

/** One line per security-relevant event. Never contains passwords or tokens. */
function audit(event: string, req: Request, extra: Record<string, unknown> = {}) {
  console.log(`[security] ${JSON.stringify({ at: nowIso(), event, ip: clientIp(req), ...extra })}`);
}
const clientIp = (req: Request) => req.ip ?? req.socket.remoteAddress ?? 'unknown';

// ---- Passwords --------------------------------------------------------------------------------

const N = 16384;
const scryptAsync = (pw: string, salt: Buffer, len: number) =>
  new Promise<Buffer>((resolve, reject) => scrypt(pw, salt, len, { N, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? reject(e) : resolve(k))));

let hashing = 0;
const MAX_HASHING = 8;
class Busy extends Error {}

async function withHashSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (hashing >= MAX_HASHING) throw new Busy();
  hashing += 1;
  try {
    return await fn();
  } finally {
    hashing -= 1;
  }
}

async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await withHashSlot(() => scryptAsync(pw, salt, 32));
  return `scrypt$${N}$${salt.toString('base64')}$${key.toString('base64')}`;
}

async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [kind, n, salt, key] = stored.split('$');
  if (kind !== 'scrypt' || Number(n) !== N || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64');
  const actual = await withHashSlot(() => scryptAsync(pw, Buffer.from(salt, 'base64'), expected.length));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// A hash to compare against when the email is unknown, so "no such account" takes as long as "wrong password".
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(12).toString('hex')));

const COMMON = new Set(['password1234', '1234567890', 'qwertyuiop', 'iloveyou123', 'letmein1234', 'password123!', 'welcome1234']);
/** Returns a message when the password is too weak, or null when it is fine. */
export function passwordProblem(pw: string, email = ''): string | null {
  if (pw.length < 10) return 'Use at least 10 characters.';
  if (pw.length > 200) return 'That password is too long (200 characters at most).';
  if (new Set(pw).size < 5) return 'Use a mix of different characters.';
  if (COMMON.has(pw.toLowerCase())) return 'That password is too common. Pick another.';
  if (email && pw.toLowerCase().includes(email.split('@')[0]!.toLowerCase()) && email.split('@')[0]!.length >= 4) return 'Do not use your email in your password.';
  return null;
}

// ---- Rate limits ------------------------------------------------------------------------------

class Limiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(
    private max: number,
    private windowMs: number,
    private cap = 5000,
  ) {
    setInterval(() => {
      const t = Date.now();
      for (const [k, v] of this.hits) if (v.resetAt <= t) this.hits.delete(k);
    }, Math.max(windowMs, 60_000)).unref();
  }
  blocked(key: string): boolean {
    const slot = this.hits.get(key);
    return !!slot && slot.resetAt > Date.now() && slot.count >= this.max;
  }
  hit(key: string): void {
    const t = Date.now();
    const slot = this.hits.get(key);
    if (slot && slot.resetAt > t) slot.count += 1;
    else {
      if (this.hits.size >= this.cap) this.hits.clear();
      this.hits.set(key, { count: 1, resetAt: t + this.windowMs });
    }
  }
  clear(key: string): void {
    this.hits.delete(key);
  }
}
const MIN15 = 15 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const loginIp = new Limiter(10, MIN15);
const loginEmail = new Limiter(20, MIN15);
const loginAll = new Limiter(300, MIN15, 2); // whole-server ceiling on failed sign-ins, whatever addresses they come from
const registerIp = new Limiter(8, HOUR); // 8 attempts an hour
const registerAll = new Limiter(100, HOUR, 2);
const forgotIp = new Limiter(5, MIN15);
const forgotEmail = new Limiter(3, HOUR);
const resetIp = new Limiter(10, MIN15);
const secretIp = new Limiter(8, MIN15); // wrong current password on profile / change-password

// ---- Sessions ---------------------------------------------------------------------------------

const userRow = (row: Record<string, unknown> | undefined): AuthUser | undefined =>
  row ? { id: String(row.id), email: String(row.email), name: String(row.name), role: row.role as Role } : undefined;

const userById = (id: string) => userRow(db.prepare('SELECT id,email,name,role FROM users WHERE id = ?').get(id));
const userByEmail = (email: string) => db.prepare('SELECT id,email,name,role,pw_hash FROM users WHERE email = ?').get(email) as
  | (AuthUser & { pw_hash: string })
  | undefined;

function cookieName(secure: boolean) {
  return secure ? '__Host-slotly_session' : 'slotly_session';
}
const isSecure = (req: Request) => req.secure || PUBLIC_URL.startsWith('https://');

function readToken(req: Request): string | undefined {
  const raw = req.header('cookie');
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const name = part.slice(0, i).trim();
    if (name === cookieName(true) || name === cookieName(false)) return part.slice(i + 1).trim();
  }
  return undefined;
}

function startSession(req: Request, res: Response, userId: string) {
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?,?,?,?)').run(sha256(token), userId, now + SESSION_MS, now);
  const secure = isSecure(req);
  const flags = ['Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${SESSION_MS / 1000}`];
  if (secure) flags.push('Secure');
  res.setHeader('Set-Cookie', `${cookieName(secure)}=${token}; ${flags.join('; ')}`);
}

function clearCookie(req: Request, res: Response) {
  const secure = isSecure(req);
  res.setHeader('Set-Cookie', `${cookieName(secure)}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`);
}

const endSessionsFor = (userId: string, exceptHash?: string) =>
  exceptHash
    ? db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(userId, exceptHash)
    : db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);

const signedIn = new WeakMap<Request, AuthUser>();

/** The account behind this request (or the built-in owner for the MCP bridge). Undefined when not signed in. */
export const userOf = (req: Request): AuthUser | undefined => signedIn.get(req);

function authenticate(req: Request): AuthUser | undefined {
  const cached = signedIn.get(req);
  if (cached) return cached;
  const internal = req.header('x-slotly-internal');
  if (internal && safeEqual(internal, INTERNAL_KEY)) {
    const u: AuthUser = { id: 'owner', email: '', name: 'Claude', role: 'owner' };
    signedIn.set(req, u);
    return u;
  }
  const token = readToken(req);
  if (!token || token.length > 100) return undefined;
  const row = db
    .prepare('SELECT u.id,u.email,u.name,u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .get(sha256(token), Date.now()) as Record<string, unknown> | undefined;
  const user = userRow(row);
  if (user) signedIn.set(req, user);
  return user;
}

/** True when this request may use the API. Always true when accounts are off. */
export function isAuthenticated(req: Request): boolean {
  return !authRequired || authenticate(req) !== undefined;
}

/**
 * Mounted on /api, so it matches exactly the paths the API routers match (Express ignores case there).
 * Everything needs a sign-in except the account routes, health and the OAuth return. Fails closed.
 */
export const requireAuth: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
  if (!authRequired) return next();
  res.setHeader('Cache-Control', 'no-store');
  if (authenticate(req)) return next();
  const p = req.path.toLowerCase().replace(/\/+$/, '');
  if (p === '/health' || p === '/connect/callback' || p === '/auth' || p.startsWith('/auth/')) return next();
  res.status(401).json({ message: 'Sign in to continue.' });
};

/**
 * Refuses state-changing requests that a browser sent from another site. The cookie is SameSite=Lax
 * already; this is the second wall. Requests with no Origin at all are not browser form posts.
 */
export const sameOriginOnly: RequestHandler = (req, res, next) => {
  if (!authRequired || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const internal = req.header('x-slotly-internal');
  if (internal && safeEqual(internal, INTERNAL_KEY)) return next();
  const origin = req.header('origin');
  let ok = true;
  if (origin) {
    try {
      ok = new URL(origin).host === req.header('host');
    } catch {
      ok = false;
    }
  } else {
    const site = req.header('sec-fetch-site');
    ok = !site || site === 'same-origin' || site === 'none';
  }
  if (!ok) {
    audit('cross_site_blocked', req, { path: req.path });
    res.status(403).json({ message: 'Not allowed.' });
    return;
  }
  next();
};

/** Owner and admins only. Used for connecting social accounts and the Claude connection details. */
export const requireManager: RequestHandler = (req, res, next) => {
  if (!authRequired) return next();
  const role = authenticate(req)?.role;
  if (role === 'owner' || role === 'admin') return next();
  res.status(403).json({ message: 'Only an owner or admin can do that.' });
};

// ---- Email ------------------------------------------------------------------------------------

const mailConfigured = !!(process.env.RESEND_API_KEY?.trim() && process.env.MAIL_FROM?.trim());
// Reset links are credentials, so they only go to the log when the owner explicitly opts in (no mail provider yet).
const logResetLinks = process.env.SLOTLY_LOG_RESET_LINKS === 'true';

async function sendMail(to: string, subject: string, text: string): Promise<void> {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim();
  if (!key || !from) {
    if (logResetLinks) console.log(`[mail] SLOTLY_LOG_RESET_LINKS is on. To: ${to}\n${subject}\n${text}`);
    return;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`[mail] Resend refused the message (${res.status}).`);
  } catch (error) {
    console.error('[mail] Could not send:', error instanceof Error ? error.message : error);
  }
}

// ---- Routes -----------------------------------------------------------------------------------

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const normEmail = (v: unknown) => String(v ?? '').trim().toLowerCase();
const cleanName = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
const text = (v: unknown, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const msg = (res: Response, status: number, message: string) => void res.status(status).json({ message });

function state(req: Request) {
  const user = authRequired ? authenticate(req) : undefined;
  const users = authRequired ? (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n : 0;
  return { authRequired, authenticated: !authRequired || !!user, hasUsers: users > 0, user: user && user.id !== 'owner' ? user : undefined };
}

export function authRoutes(): express.Router {
  const r = express.Router();
  r.use(express.json({ limit: '8kb' }));
  r.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  r.use(sameOriginOnly);

  const busy = (res: Response) => msg(res, 503, 'The server is busy. Try again in a moment.');

  r.get('/me', (req, res) => void res.json(state(req)));

  r.post('/register', async (req, res) => {
    if (!authRequired) return msg(res, 400, 'Accounts are not turned on for this server.');
    const ip = clientIp(req);
    if (registerIp.blocked(ip) || registerAll.blocked('all')) return msg(res, 429, 'Too many tries. Wait a while and try again.');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = normEmail(body.email);
    const name = cleanName(body.name);
    const password = text(body.password, 400);
    if (!safeEqual(text(body.accessCode), accessCode)) {
      registerIp.hit(ip);
      registerAll.hit('all');
      audit('register_bad_code', req);
      return msg(res, 403, 'That access code is not right. Ask the workspace owner for it.');
    }
    if (!name) return msg(res, 400, 'Enter your name.');
    if (email.length > 254 || !EMAIL.test(email)) return msg(res, 400, 'Enter a valid email address.');
    const weak = passwordProblem(password, email);
    if (weak) return msg(res, 400, weak);
    registerIp.hit(ip); // a valid code still counts, so one address can't create accounts without limit
    if (userByEmail(email)) return msg(res, 409, 'There is already an account with that email. Sign in instead.');
    try {
      // Never a second owner: once one exists, everyone else is an editor, whatever email they claim.
      const owners = (db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'owner'").get() as { n: number }).n;
      const count = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
      const wantsOwner = OWNER_EMAIL ? email === OWNER_EMAIL : count === 0;
      const role: Role = wantsOwner && owners === 0 ? 'owner' : 'editor';
      const id = `u_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const at = nowIso();
      db.prepare('INSERT INTO users (id,email,name,role,pw_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(id, email, name, role, await hashPassword(password), at, at);
      startSession(req, res, id);
      audit('register', req, { userId: id, role });
      res.status(201).json({ authRequired, authenticated: true, hasUsers: true, user: { id, email, name, role } });
    } catch (error) {
      if (error instanceof Busy) return busy(res);
      throw error;
    }
  });

  r.post('/login', async (req, res) => {
    if (!authRequired) return void res.json(state(req));
    const ip = clientIp(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = normEmail(body.email).slice(0, 254);
    const password = text(body.password, 400);
    if (loginIp.blocked(ip) || loginEmail.blocked(email) || loginAll.blocked('all')) {
      res.setHeader('Retry-After', '900');
      return msg(res, 429, 'Too many tries. Wait a few minutes and try again.');
    }
    try {
      const user = userByEmail(email);
      const ok = await verifyPassword(password, user?.pw_hash ?? (await getDummyHash()));
      if (!user || !ok) {
        loginIp.hit(ip);
        loginEmail.hit(email);
        loginAll.hit('all');
        audit('login_failed', req, { email: email.slice(0, 80) });
        return msg(res, 401, 'The email or password is not right.');
      }
      loginEmail.clear(email);
      startSession(req, res, user.id);
      audit('login', req, { userId: user.id });
      res.json({ authRequired, authenticated: true, hasUsers: true, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
    } catch (error) {
      if (error instanceof Busy) return busy(res);
      throw error;
    }
  });

  r.post('/logout', (req, res) => {
    const token = readToken(req);
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    clearCookie(req, res);
    res.json({ authRequired, authenticated: false, hasUsers: true });
  });

  r.post('/forgot-password', async (req, res) => {
    if (!authRequired) return msg(res, 400, 'Accounts are not turned on for this server.');
    const ip = clientIp(req);
    const email = normEmail((req.body as Record<string, unknown> | undefined)?.email).slice(0, 254);
    // The same answer whether or not the address has an account, so this can't be used to find who is registered.
    const generic = { message: 'If there is an account with that email, we have sent a link to reset the password.' };
    if (forgotIp.blocked(ip) || forgotEmail.blocked(email)) return void res.json(generic);
    forgotIp.hit(ip);
    forgotEmail.hit(email);
    const user = EMAIL.test(email) ? userByEmail(email) : undefined;
    if (user && !mailConfigured && !logResetLinks) {
      console.warn('[mail] Password reset requested, but no mail provider is set (RESEND_API_KEY, MAIL_FROM), so no link was made.');
    } else if (user) {
      db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(user.id);
      db.prepare('DELETE FROM password_resets WHERE expires_at < ?').run(Date.now());
      const token = randomBytes(32).toString('base64url');
      db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?,?,?)').run(sha256(token), user.id, Date.now() + RESET_MS);
      // The link's address comes from PUBLIC_URL, never from the request, so a forged Host header can't redirect it.
      const base = PUBLIC_URL || `http://localhost:${process.env.PORT ?? 5173}`;
      audit('reset_requested', req, { userId: user.id });
      void sendMail(
        user.email,
        'Reset your Slotly password',
        `Hi ${user.name},\n\nSomeone asked to reset the password for your Slotly account. To choose a new one, open this link within one hour:\n\n${base}/reset-password?token=${token}\n\nIf this wasn't you, ignore this email and your password stays the same.`,
      );
    } else {
      audit('reset_unknown_email', req);
    }
    res.json(generic);
  });

  r.post('/reset-password', async (req, res) => {
    if (!authRequired) return msg(res, 400, 'Accounts are not turned on for this server.');
    const ip = clientIp(req);
    if (resetIp.blocked(ip)) return msg(res, 429, 'Too many tries. Wait a few minutes and try again.');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const token = text(body.token, 100);
    const password = text(body.password, 400);
    const row = token
      ? (db.prepare('SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > ?').get(sha256(token), Date.now()) as { user_id: string } | undefined)
      : undefined;
    if (!row) {
      resetIp.hit(ip);
      return msg(res, 400, 'This reset link is not valid any more. Ask for a new one.');
    }
    const user = userById(row.user_id);
    const weak = passwordProblem(password, user?.email);
    if (weak) return msg(res, 400, weak);
    try {
      const hash = await hashPassword(password);
      db.prepare('UPDATE users SET pw_hash = ?, updated_at = ? WHERE id = ?').run(hash, nowIso(), row.user_id);
      db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(row.user_id);
      endSessionsFor(row.user_id); // anyone signed in with the old password is signed out
      audit('password_reset', req, { userId: row.user_id });
      res.json({ message: 'Password changed. You can sign in now.' });
    } catch (error) {
      if (error instanceof Busy) return busy(res);
      throw error;
    }
  });

  // The routes below need a signed-in account (the guard on /api lets /auth/* through, so they check here).
  const mustBeSignedIn: RequestHandler = (req, res, next) => {
    if (!authRequired) return msg(res, 400, 'Accounts are not turned on for this server.');
    const user = authenticate(req);
    if (!user || user.id === 'owner') return msg(res, 401, 'Sign in to continue.');
    next();
  };

  r.patch('/profile', mustBeSignedIn, async (req, res) => {
    const me = userOf(req)!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = body.name === undefined ? me.name : cleanName(body.name);
    const email = body.email === undefined ? me.email : normEmail(body.email);
    if (!name) return msg(res, 400, 'Enter your name.');
    if (email.length > 254 || !EMAIL.test(email)) return msg(res, 400, 'Enter a valid email address.');
    try {
      if (email !== me.email) {
        // A hijacked session shouldn't be able to move the account to another inbox without the password.
        const ip = clientIp(req);
        if (secretIp.blocked(ip)) return msg(res, 429, 'Too many tries. Wait a few minutes and try again.');
        const current = db.prepare('SELECT pw_hash FROM users WHERE id = ?').get(me.id) as { pw_hash: string };
        if (!(await verifyPassword(text(body.currentPassword, 400), current.pw_hash))) {
          secretIp.hit(ip);
          audit('profile_bad_password', req, { userId: me.id });
          return msg(res, 403, 'Your current password is not right.');
        }
        if (userByEmail(email)) return msg(res, 409, 'There is already an account with that email.');
      }
      db.prepare('UPDATE users SET name = ?, email = ?, updated_at = ? WHERE id = ?').run(name, email, nowIso(), me.id);
      if (email !== me.email) audit('email_changed', req, { userId: me.id });
      res.json({ user: { id: me.id, email, name, role: me.role } });
    } catch (error) {
      if (error instanceof Busy) return busy(res);
      throw error;
    }
  });

  r.post('/change-password', mustBeSignedIn, async (req, res) => {
    const me = userOf(req)!;
    const ip = clientIp(req);
    if (secretIp.blocked(ip)) return msg(res, 429, 'Too many tries. Wait a few minutes and try again.');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const next = text(body.newPassword, 400);
    try {
      const current = db.prepare('SELECT pw_hash FROM users WHERE id = ?').get(me.id) as { pw_hash: string };
      if (!(await verifyPassword(text(body.currentPassword, 400), current.pw_hash))) {
        secretIp.hit(ip);
        audit('change_password_bad_password', req, { userId: me.id });
        return msg(res, 403, 'Your current password is not right.');
      }
      const weak = passwordProblem(next, me.email);
      if (weak) return msg(res, 400, weak);
      db.prepare('UPDATE users SET pw_hash = ?, updated_at = ? WHERE id = ?').run(await hashPassword(next), nowIso(), me.id);
      const token = readToken(req);
      endSessionsFor(me.id, token ? sha256(token) : undefined); // every other device is signed out
      audit('password_changed', req, { userId: me.id });
      res.json({ message: 'Password changed. Other devices were signed out.' });
    } catch (error) {
      if (error instanceof Busy) return busy(res);
      throw error;
    }
  });

  // Expired sessions and reset links are useless; clear them out now and then.
  const sweep = () => {
    const t = Date.now();
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(t);
    db.prepare('DELETE FROM password_resets WHERE expires_at < ?').run(t);
  };
  sweep();
  setInterval(sweep, 60 * 60 * 1000).unref();

  return r;
}

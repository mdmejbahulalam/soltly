import { roleSchema, type Role } from '@/types/domain';
import { z } from 'zod';

/** The person signed in on a server that has accounts turned on. */
export const accountSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: roleSchema,
});
export type Account = z.infer<typeof accountSchema>;

const meSchema = z.object({
  authRequired: z.boolean(),
  authenticated: z.boolean(),
  hasUsers: z.boolean().optional(),
  user: accountSchema.optional(),
});
export type Me = z.infer<typeof meSchema>;

export class AccountError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body: unknown, parse: (v: unknown) => T): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/auth/${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    throw new AccountError('Could not reach the server. Check your connection.', 0);
  }
  const json: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (json as { message?: unknown }).message;
    throw new AccountError(typeof message === 'string' ? message : 'Something went wrong. Try again.', res.status);
  }
  return parse(json);
}

const messageOf = (v: unknown) => z.object({ message: z.string() }).parse(v).message;

/** Null means there is no server to ask (mock-only development): carry on without accounts. */
export async function fetchMe(): Promise<Me | null> {
  try {
    const res = await fetch('/api/auth/me', { cache: 'no-store' });
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return null;
    return meSchema.parse(await res.json());
  } catch {
    return null;
  }
}

export const signIn = (email: string, password: string) => call('POST', 'login', { email, password }, (v) => meSchema.parse(v));
export const register = (input: { name: string; email: string; password: string }) => call('POST', 'register', input, messageOf);
export const verifyEmail = (token: string) => call('POST', 'verify-email', { token }, (v) => meSchema.parse(v));
export const resendVerification = (email: string) => call('POST', 'resend-verification', { email }, messageOf);
export const signOut = () => call('POST', 'logout', {}, (v) => meSchema.parse(v));
export const forgotPassword = (email: string) => call('POST', 'forgot-password', { email }, messageOf);
export const resetPassword = (token: string, password: string) => call('POST', 'reset-password', { token, password }, messageOf);
export const updateProfile = (input: { name?: string; email?: string; currentPassword?: string }) =>
  call('PATCH', 'profile', input, (v) => z.object({ user: accountSchema }).parse(v).user);
export const changePassword = (currentPassword: string, newPassword: string) =>
  call('POST', 'change-password', { currentPassword, newPassword }, messageOf);

/** Same rule as the server, so people see the problem before they submit. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return 'Use at least 10 characters.';
  if (pw.length > 200) return 'That password is too long.';
  if (new Set(pw).size < 5) return 'Use a mix of different characters.';
  return null;
}

export const isEmail = (v: string) => /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(v.trim());

export type { Role };

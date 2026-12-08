import { useState, type FormEvent } from 'react';

/** Shown instead of the app when the server asks for the workspace password. */
export function LoginPage({ onSignedIn }: { onSignedIn: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.ok) return onSignedIn();
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      setError(body.message ?? 'Could not sign in. Try again.');
    } catch {
      setError('Could not reach the server. Check your connection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--color-bg,#fafafa)] p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl border border-black/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-neutral-900">
        <div>
          <h1 className="text-xl font-semibold">Slotly</h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">Enter the workspace password to continue.</p>
        </div>
        <label className="block text-sm font-medium" htmlFor="slotly-password">
          Password
        </label>
        <input
          id="slotly-password"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'slotly-login-error' : undefined}
          className="h-11 w-full rounded-lg border border-black/20 bg-transparent px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-green-700"
        />
        {error && (
          <p id="slotly-login-error" role="alert" className="text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !password}
          className="h-11 w-full rounded-lg bg-green-700 font-medium text-white disabled:opacity-60"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  );
}

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AccountError, forgotPassword, isEmail, passwordProblem, register, resendVerification, resetPassword, signIn, verifyEmail } from '@/lib/account';

type Page = 'login' | 'register' | 'forgot' | 'reset' | 'verify';
const PATHS: Record<Page, string> = { login: '/login', register: '/register', forgot: '/forgot-password', reset: '/reset-password', verify: '/verify-email' };

function pageFor(pathname: string): Page {
  const hit = (Object.keys(PATHS) as Page[]).find((p) => PATHS[p] === pathname.replace(/\/+$/, ''));
  return hit ?? 'login';
}

/**
 * What a signed-out visitor sees. Tiny on purpose: four pages, no router, and it loads before the app does.
 * After signing in the page reloads, so the app starts fresh with the new account.
 */
export function AuthPages() {
  const [page, setPage] = useState<Page>(() => pageFor(window.location.pathname));
  useEffect(() => {
    const onPop = () => setPage(pageFor(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const go = (next: Page) => {
    window.history.pushState({}, '', PATHS[next]);
    setPage(next);
    document.title = TITLES[next];
  };
  useEffect(() => {
    document.title = TITLES[page];
  }, [page]);

  // Back to the app: stay on the page that was asked for, unless it was one of these.
  const done = () => {
    const here = window.location.pathname;
    window.location.assign(Object.values(PATHS).includes(here) ? '/' : here + window.location.search);
  };

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas p-4 text-ink">
      <div className="mb-6 flex items-center gap-2">
        <span className="flex size-9 items-center justify-center rounded-ctl bg-accent text-base font-bold text-accent-ink">S</span>
        <span className="text-lg font-semibold tracking-tight">Slotly</span>
      </div>
      <div className="w-full max-w-sm rounded-card border border-line bg-surface p-6 shadow-float">
        {page === 'login' && <Login go={go} done={done} />}
        {page === 'register' && <Register go={go} />}
        {page === 'forgot' && <Forgot go={go} />}
        {page === 'reset' && <Reset go={go} />}
        {page === 'verify' && <Verify go={go} done={done} />}
      </div>
    </main>
  );
}

const TITLES: Record<Page, string> = {
  login: 'Sign in · Slotly',
  register: 'Create account · Slotly',
  forgot: 'Forgot password · Slotly',
  reset: 'Reset password · Slotly',
  verify: 'Confirm email · Slotly',
};

type Go = (page: Page) => void;

function PageLink({ to, go, children }: { to: Page; go: Go; children: ReactNode }) {
  return (
    <a
      href={PATHS[to]}
      onClick={(e) => {
        e.preventDefault();
        go(to);
      }}
      className="font-medium text-accent underline-offset-2 hover:underline"
    >
      {children}
    </a>
  );
}

function Heading({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-5">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

function Field(props: {
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  autoFocus?: boolean;
  hint?: string;
  invalid?: boolean;
}) {
  const id = `f-${props.label.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {props.label}
      </label>
      <input
        id={id}
        type={props.type ?? 'text'}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        autoComplete={props.autoComplete}
        autoFocus={props.autoFocus}
        required
        aria-invalid={props.invalid || undefined}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
        className="h-11 w-full rounded-ctl border border-line bg-canvas px-3 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent"
      />
      {props.hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          {props.hint}
        </p>
      )}
    </div>
  );
}

function Submit({ busy, label, busyLabel, disabled }: { busy: boolean; label: string; busyLabel: string; disabled?: boolean }) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      className="h-11 w-full rounded-ctl bg-accent font-medium text-accent-ink transition hover:brightness-110 disabled:opacity-60"
    >
      {busy ? busyLabel : label}
    </button>
  );
}

const Problem = ({ text }: { text: string }) =>
  text ? (
    <p role="alert" className="rounded-ctl bg-[color-mix(in_srgb,var(--st-failed)_12%,transparent)] px-3 py-2 text-sm text-st-failed">
      {text}
    </p>
  ) : null;

/** Runs an async submit with a busy flag and a visible error. */
function useSubmit(run: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await run();
    } catch (e) {
      setError(e instanceof AccountError ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, submit };
}

function Login({ go, done }: { go: Go; done: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resent, setResent] = useState('');
  const { busy, error, submit } = useSubmit(async () => {
    setResent('');
    await signIn(email.trim(), password);
    done();
  });
  const unconfirmed = error.startsWith('Confirm your email');
  return (
    <form onSubmit={submit} className="space-y-4" noValidate={false}>
      <Heading title="Sign in" hint="Welcome back. Sign in to your workspace." />
      <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" autoFocus />
      <Field label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />
      <Problem text={error} />
      {unconfirmed && (
        <p className="text-sm">
          {resent || (
            <button
              type="button"
              className="font-medium text-accent underline-offset-2 hover:underline"
              onClick={() => void resendVerification(email.trim()).then(setResent, () => setResent('Could not send. Try again in a moment.'))}
            >
              Send the confirmation email again
            </button>
          )}
        </p>
      )}
      <Submit busy={busy} label="Sign in" busyLabel="Signing in…" />
      <p className="text-center text-sm">
        <PageLink to="forgot" go={go}>
          Forgot your password?
        </PageLink>
      </p>
      <p className="text-center text-sm text-muted">
        New here? <PageLink to="register" go={go}>Create an account</PageLink>
      </p>
    </form>
  );
}

function Register({ go }: { go: Go }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState('');
  const { busy, error, setError, submit } = useSubmit(async () => {
    if (!isEmail(email)) return setError('Enter a valid email address.');
    const weak = passwordProblem(password);
    if (weak) return setError(weak);
    setSent(await register({ name, email: email.trim(), password }));
  });
  if (sent)
    return (
      <div className="space-y-4">
        <Heading title="Check your email" />
        <p role="status" className="text-sm">
          We sent a link to <strong>{email.trim()}</strong>. Open it to confirm your address, then sign in.
        </p>
        <p className="text-sm text-muted">The link works for 24 hours. Check your spam folder if it doesn't arrive.</p>
        <p className="text-center text-sm">
          <PageLink to="login" go={go}>
            Go to sign in
          </PageLink>
        </p>
      </div>
    );
  return (
    <form onSubmit={submit} className="space-y-4">
      <Heading title="Create your account" hint="We'll email you a link to confirm your address." />
      <Field label="Your name" value={name} onChange={setName} autoComplete="name" autoFocus />
      <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" />
      <Field label="Password" type="password" value={password} onChange={setPassword} autoComplete="new-password" hint="At least 10 characters." />
      <Problem text={error} />
      <Submit busy={busy} label="Create account" busyLabel="Creating…" />
      <p className="text-center text-sm text-muted">
        Already have an account? <PageLink to="login" go={go}>Sign in</PageLink>
      </p>
    </form>
  );
}

/** The page the confirmation email links to. Confirms, signs in, then opens the app. */
function Verify({ go, done }: { go: Go; done: () => void }) {
  const [problem, setProblem] = useState('');
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token') ?? '';
    // The token is spent either way; don't leave it in the address bar or history.
    window.history.replaceState({}, '', PATHS.verify);
    if (!token) return setProblem('This link is not valid.');
    let cancelled = false;
    verifyEmail(token).then(
      () => {
        if (!cancelled) window.location.assign('/');
      },
      (e: unknown) => {
        if (!cancelled) setProblem(e instanceof AccountError ? e.message : 'Something went wrong. Try again.');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [done]);
  if (!problem) return <p role="status" className="text-center text-sm text-muted">Confirming your email…</p>;
  return (
    <div className="space-y-4">
      <Heading title="Could not confirm" />
      <p role="alert" className="text-sm">{problem}</p>
      <p className="text-center text-sm">
        <PageLink to="login" go={go}>
          Go to sign in
        </PageLink>
      </p>
    </div>
  );
}

function Forgot({ go }: { go: Go }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState('');
  const { busy, error, setError, submit } = useSubmit(async () => {
    if (!isEmail(email)) return setError('Enter a valid email address.');
    setSent(await forgotPassword(email.trim()));
  });
  if (sent)
    return (
      <div className="space-y-4">
        <Heading title="Check your email" />
        <p role="status" className="text-sm">
          {sent}
        </p>
        <p className="text-sm text-muted">The link works for one hour. Check your spam folder if it doesn't arrive.</p>
        <p className="text-center text-sm">
          <PageLink to="login" go={go}>
            Back to sign in
          </PageLink>
        </p>
      </div>
    );
  return (
    <form onSubmit={submit} className="space-y-4">
      <Heading title="Forgot your password?" hint="Enter your email and we'll send you a link to choose a new one." />
      <Field label="Email" type="email" value={email} onChange={setEmail} autoComplete="email" autoFocus />
      <Problem text={error} />
      <Submit busy={busy} label="Send reset link" busyLabel="Sending…" />
      <p className="text-center text-sm">
        <PageLink to="login" go={go}>
          Back to sign in
        </PageLink>
      </p>
    </form>
  );
}

function Reset({ go }: { go: Go }) {
  const token = new URLSearchParams(window.location.search).get('token') ?? '';
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [message, setMessage] = useState('');
  const { busy, error, setError, submit } = useSubmit(async () => {
    const weak = passwordProblem(password);
    if (weak) return setError(weak);
    if (password !== again) return setError('The two passwords are different.');
    setMessage(await resetPassword(token, password));
    // The token is spent; don't leave it in the address bar or history.
    window.history.replaceState({}, '', PATHS.reset);
  });
  if (message)
    return (
      <div className="space-y-4">
        <Heading title="Password changed" />
        <p role="status" className="text-sm">
          {message}
        </p>
        <button type="button" onClick={() => go('login')} className="h-11 w-full rounded-ctl bg-accent font-medium text-accent-ink hover:brightness-110">
          Sign in
        </button>
      </div>
    );
  if (!token)
    return (
      <div className="space-y-4">
        <Heading title="This link is not valid" hint="Open the link from the email we sent, or ask for a new one." />
        <p className="text-center text-sm">
          <PageLink to="forgot" go={go}>
            Send a new link
          </PageLink>
        </p>
      </div>
    );
  return (
    <form onSubmit={submit} className="space-y-4">
      <Heading title="Choose a new password" hint="You'll be signed out on every device." />
      <Field label="New password" type="password" value={password} onChange={setPassword} autoComplete="new-password" autoFocus hint="At least 10 characters." />
      <Field label="Repeat the password" type="password" value={again} onChange={setAgain} autoComplete="new-password" />
      <Problem text={error} />
      <Submit busy={busy} label="Change password" busyLabel="Saving…" />
    </form>
  );
}

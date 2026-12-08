import { useState, type FormEvent } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { AccountError, changePassword, isEmail, passwordProblem, updateProfile } from '@/lib/account';
import { ROLE_LABEL } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';

const INPUT = 'h-10 w-full rounded-ctl border border-line bg-canvas px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent';

function Labeled({ label, hint, children }: { label: string; hint?: string; children: (id: string) => React.ReactNode }) {
  const id = `p-${label.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

const Problem = ({ text }: { text: string }) =>
  text ? (
    <p role="alert" className="text-sm text-st-failed">
      {text}
    </p>
  ) : null;

/** Your own details and password. Only meaningful on a server with accounts. */
export function ProfileTab() {
  const account = useSession((s) => s.account);
  if (!account) {
    return (
      <section className="rounded-card border border-line bg-surface p-5">
        <h2 className="text-base font-semibold">Profile</h2>
        <p className="mt-1 text-sm text-muted">
          Accounts are switched off on this copy of Slotly (local development), so there is no profile to edit. They are on for the hosted version.
        </p>
      </section>
    );
  }
  return (
    <div className="space-y-6">
      <Details />
      <Password />
    </div>
  );
}

function Details() {
  const account = useSession((s) => s.account)!;
  const setAccount = useSession((s) => s.setAccount);
  const [name, setName] = useState(account.name);
  const [email, setEmail] = useState(account.email);
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const emailChanged = email.trim().toLowerCase() !== account.email;
  const dirty = name.trim() !== account.name || emailChanged;

  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!name.trim()) return setError('Enter your name.');
    if (!isEmail(email)) return setError('Enter a valid email address.');
    setBusy(true);
    try {
      const next = await updateProfile({ name, email, currentPassword: emailChanged ? current : undefined });
      setAccount(next);
      setCurrent('');
      toast({ title: 'Profile saved' });
    } catch (e) {
      setError(e instanceof AccountError ? e.message : 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4 rounded-card border border-line bg-surface p-5">
      <div className="flex items-center gap-3">
        <Avatar name={account.name} className="size-12 text-base" />
        <div>
          <h2 className="text-base font-semibold">Your details</h2>
          <p className="text-sm text-muted">{ROLE_LABEL[account.role]}</p>
        </div>
      </div>
      <Labeled label="Name">{(id) => <input id={id} className={INPUT} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="name" />}</Labeled>
      <Labeled label="Email" hint="Password reset links are sent here.">
        {(id) => <input id={id} type="email" className={INPUT} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />}
      </Labeled>
      {emailChanged && (
        <Labeled label="Current password" hint="Needed to change your email.">
          {(id) => <input id={id} type="password" className={INPUT} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />}
        </Labeled>
      )}
      <Problem text={error} />
      <Button type="submit" variant="primary" disabled={busy || !dirty || (emailChanged && !current)}>
        {busy ? 'Saving…' : 'Save changes'}
      </Button>
    </form>
  );
}

function Password() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    const weak = passwordProblem(next);
    if (weak) return setError(weak);
    if (next !== again) return setError('The two new passwords are different.');
    setBusy(true);
    try {
      const message = await changePassword(current, next);
      setCurrent('');
      setNext('');
      setAgain('');
      toast({ title: 'Password changed', description: message });
    } catch (e) {
      setError(e instanceof AccountError ? e.message : 'Could not change the password. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4 rounded-card border border-line bg-surface p-5">
      <div>
        <h2 className="text-base font-semibold">Change password</h2>
        <p className="text-sm text-muted">Every other device you are signed in on will be signed out.</p>
      </div>
      <Labeled label="Current password">
        {(id) => <input id={id} type="password" className={INPUT} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />}
      </Labeled>
      <Labeled label="New password" hint="At least 10 characters.">
        {(id) => <input id={id} type="password" className={INPUT} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />}
      </Labeled>
      <Labeled label="Repeat the new password">
        {(id) => <input id={id} type="password" className={INPUT} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />}
      </Labeled>
      <Problem text={error} />
      <Button type="submit" variant="primary" disabled={busy || !current || !next || !again}>
        {busy ? 'Changing…' : 'Change password'}
      </Button>
    </form>
  );
}

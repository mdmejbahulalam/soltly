import { Mail, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useBilling, useCancelInvite, useChangeRole, useInvite, useInvites, useRemoveMember, useUsers } from '@/api/client';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { hasRoom, PLANS } from '@/lib/billing';
import { CAPABILITIES, can, ROLE_LABEL, ROLES } from '@/lib/permissions';
import { ASSIGNABLE_ROLES, isEmail, removeDecision, roleChangeDecision } from '@/lib/team';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';
import type { Role } from '@/types/domain';

export function TeamTab() {
  const users = useUsers();
  const invites = useInvites();
  const { data: billing } = useBilling();
  const invite = useInvite();
  const cancel = useCancelInvite();
  const changeRole = useChangeRole();
  const removeMember = useRemoveMember();
  const meId = useSession((s) => s.userId);
  const meRole = useSession((s) => s.role);
  const me = { id: meId, role: meRole };
  const manage = can(me.role, 'manage');

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('editor');
  const [error, setError] = useState<string | null>(null);

  const seatLimit = billing ? PLANS[billing.plan].limits.seats : null;
  const noSeats = billing ? !hasRoom(billing.usage.seats, seatLimit) : false;
  const inviteRoles = ASSIGNABLE_ROLES.filter((r) => r !== 'admin' || me.role === 'owner');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!isEmail(email)) return setError('Enter a valid email address.');
    setError(null);
    invite.mutate(
      { email: email.trim(), role },
      {
        onSuccess: () => {
          toast({ title: `Invited ${email.trim()}`, description: `They'll join as ${ROLE_LABEL[role]}.` });
          setEmail('');
        },
        onError: (err) => setError(err.message),
      },
    );
  };

  return (
    <div className="space-y-6">
      <section aria-labelledby="people-h">
        <h2 id="people-h" className="text-base font-semibold">People</h2>
        <p className="text-sm text-muted">
          {billing ? (seatLimit === null ? `${billing.usage.seats} seats used` : `${billing.usage.seats} of ${seatLimit} seats used`) : ' '}
        </p>
        {users.isLoading ? (
          <div className="mt-4 space-y-2" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : users.isError ? (
          <LoadError what="your team" onRetry={users.refetch} />
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
            {(users.data ?? []).map((u) => {
              const isMe = u.id === me.id;
              return (
                <li key={u.id} className="flex flex-wrap items-center gap-3 p-3">
                  <Avatar name={u.name} />
                  <div className="mr-auto min-w-0">
                    <p className="truncate text-sm font-medium">
                      {u.name} {isMe && <span className="text-muted">(you)</span>}
                    </p>
                    <p className="truncate text-xs text-muted">{u.email}</p>
                  </div>
                  {manage && u.role !== 'owner' && !isMe ? (
                    <select
                      aria-label={`Role for ${u.name}`}
                      value={u.role}
                      onChange={(e) => {
                        const next = e.target.value as Role;
                        const decision = roleChangeDecision(me, u, next);
                        if (!decision.allowed) return toast({ title: "Can't change that role", description: decision.reason });
                        changeRole.mutate(
                          { id: u.id, role: next },
                          {
                            onSuccess: () => toast({ title: `${u.name} is now ${ROLE_LABEL[next]}` }),
                            onError: (err) => toast({ title: "Couldn't change the role", description: err.message }),
                          },
                        );
                      }}
                      className="h-9 rounded-ctl border border-line bg-surface px-2 text-sm"
                    >
                      {ASSIGNABLE_ROLES.map((r) => (
                        <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium">{ROLE_LABEL[u.role]}</span>
                  )}
                  {manage && removeDecision(me, u).allowed && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove ${u.name}`}
                      disabled={removeMember.isPending}
                      onClick={() => {
                        if (!window.confirm(`Remove ${u.name} from the workspace? They will lose access.`)) return;
                        removeMember.mutate(u.id, {
                          onSuccess: () => toast({ title: `${u.name} was removed` }),
                          onError: (err) => toast({ title: "Couldn't remove them", description: err.message }),
                        });
                      }}
                    >
                      Remove
                    </Button>
                  )}
                </li>
              );
            })}
            {(invites.data ?? []).map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 p-3">
                <span className="flex size-8 items-center justify-center rounded-full bg-surface-2 text-muted">
                  <Mail className="size-4" aria-hidden="true" />
                </span>
                <div className="mr-auto min-w-0">
                  <p className="truncate text-sm font-medium">{i.email}</p>
                  <p className="text-xs text-muted">Invited as {ROLE_LABEL[i.role]} · pending</p>
                </div>
                {manage && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={cancel.isPending}
                    onClick={() => cancel.mutate(i.id, { onError: (err) => toast({ title: "Couldn't cancel the invite", description: err.message }) })}
                  >
                    Cancel invite
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {manage ? (
        <section aria-labelledby="invite-h" className="rounded-card border border-line bg-surface p-4">
          <h2 id="invite-h" className="text-base font-semibold">Invite someone</h2>
          {noSeats ? (
            <p className="mt-2 text-sm text-muted">
              Every seat on your plan is in use.{' '}
              <Link to="/settings/billing" className="font-medium text-accent underline">Upgrade to add more people</Link>.
            </p>
          ) : (
            <form onSubmit={submit} className="mt-3 flex flex-wrap items-start gap-2" noValidate>
              <div className="min-w-56 flex-1">
                <label htmlFor="invite-email" className="sr-only">Email address</label>
                <input
                  id="invite-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? 'invite-error' : undefined}
                  className="h-10 w-full rounded-ctl border border-line bg-surface px-3 text-sm"
                />
                {error && <p id="invite-error" role="alert" className="mt-1 text-sm text-st-failed">{error}</p>}
              </div>
              <label className="sr-only" htmlFor="invite-role">Role</label>
              <select id="invite-role" value={role} onChange={(e) => setRole(e.target.value as Role)} className="h-10 rounded-ctl border border-line bg-surface px-2 text-sm">
                {inviteRoles.map((r) => (
                  <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                ))}
              </select>
              <Button type="submit" variant="primary" disabled={invite.isPending}>
                {invite.isPending ? 'Sending…' : 'Send invite'}
              </Button>
            </form>
          )}
        </section>
      ) : (
        <p className="flex items-center gap-2 rounded-card border border-line bg-surface p-3 text-sm text-muted">
          <Users className="size-4 shrink-0" aria-hidden="true" />
          Only admins and the owner can invite people or change roles.
        </p>
      )}

      <section aria-labelledby="roles-h">
        <h2 id="roles-h" className="text-base font-semibold">What each role can do</h2>
        <div className="mt-3 overflow-x-auto rounded-card border border-line">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-surface-2 text-left text-xs text-muted">
              <tr>
                <th scope="col" className="p-2.5 font-medium">Capability</th>
                {ROLES.map((r) => (
                  <th key={r} scope="col" className="p-2.5 text-center font-medium">{ROLE_LABEL[r]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CAPABILITIES.map((c) => (
                <tr key={c.action} className="border-t border-line">
                  <th scope="row" className="p-2.5 text-left font-normal">{c.label}</th>
                  {ROLES.map((r) => (
                    <td key={r} className="p-2.5 text-center">
                      {can(r, c.action) ? (
                        <span aria-label="Yes" className="text-st-published">✓</span>
                      ) : (
                        <span aria-label="No" className="text-muted">–</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

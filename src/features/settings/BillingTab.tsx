import { Check, CreditCard } from 'lucide-react';
import { useBilling, useChangePlan } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';
import { downgradeBlockers, formatMoney, meterState, PLAN_ORDER, PLANS } from '@/lib/billing';
import { can } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';

const METERS = [
  { key: 'channels', label: 'Channels' },
  { key: 'seats', label: 'Team seats' },
  { key: 'posts', label: 'Posts this month' },
] as const;

export function BillingTab() {
  const { data: billing, isLoading, isError, refetch } = useBilling();
  const change = useChangePlan();
  const role = useSession((s) => s.role);
  const owner = can(role, 'billing');

  if (isLoading) return <Skeleton className="h-96" />;
  if (isError || !billing) return <LoadError what="billing" onRetry={refetch} />;

  const current = PLANS[billing.plan];

  return (
    <div className="space-y-6">
      {!owner && (
        <p className="rounded-card border border-line bg-surface p-3 text-sm text-muted">
          Only the owner can change the plan or see payment details.
        </p>
      )}

      <section aria-labelledby="usage-h" className="rounded-card border border-line bg-surface p-4">
        <h2 id="usage-h" className="text-base font-semibold">Usage on {current.label}</h2>
        <ul className="mt-3 space-y-3">
          {METERS.map(({ key, label }) => {
            const used = billing.usage[key];
            const limit = current.limits[key];
            const m = meterState(used, limit);
            return (
              <li key={key}>
                <div className="flex justify-between text-sm">
                  <span>{label}</span>
                  <span className="tabular-nums text-muted">{limit === null ? `${used} · unlimited` : `${used} of ${limit}`}</span>
                </div>
                <div
                  role="progressbar"
                  aria-label={label}
                  aria-valuemin={0}
                  aria-valuemax={limit ?? undefined}
                  aria-valuenow={used}
                  className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2"
                >
                  <div
                    style={{ width: `${m.ratio * 100}%` }}
                    className={cn('h-full rounded-full', m.state === 'full' ? 'bg-st-failed' : m.state === 'near' ? 'bg-st-approval' : 'bg-accent')}
                  />
                </div>
                {m.state === 'full' && <p className="mt-1 text-xs text-st-failed">Limit reached.</p>}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="plans-h">
        <h2 id="plans-h" className="text-base font-semibold">Plans</h2>
        <ul className="mt-3 grid gap-3 md:grid-cols-3">
          {PLAN_ORDER.map((id) => {
            const plan = PLANS[id];
            const isCurrent = id === billing.plan;
            const blockers = downgradeBlockers(billing.usage, id);
            return (
              <li key={id} className={cn('flex flex-col rounded-card border p-4', isCurrent ? 'border-accent bg-accent-soft' : 'border-line bg-surface')}>
                <h3 className="text-sm font-semibold">{plan.label}</h3>
                <p className="mt-1 text-2xl font-semibold tabular-nums">
                  {formatMoney(plan.price)}<span className="text-sm font-normal text-muted"> / month</span>
                </p>
                <p className="mt-1 text-sm text-muted">{plan.blurb}</p>
                <ul className="mt-3 space-y-1 text-sm">
                  <li>{plan.limits.channels ?? 'Unlimited'} channels</li>
                  <li>{plan.limits.seats ?? 'Unlimited'} team seats</li>
                  <li>{plan.limits.posts ?? 'Unlimited'} posts a month</li>
                </ul>
                <div className="mt-auto pt-4">
                  {isCurrent ? (
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-accent">
                      <Check className="size-4" aria-hidden="true" /> Current plan
                    </span>
                  ) : (
                    <>
                      <Button
                        className="w-full justify-center"
                        variant={PLAN_ORDER.indexOf(id) > PLAN_ORDER.indexOf(billing.plan) ? 'primary' : 'secondary'}
                        disabled={!owner || blockers.length > 0 || change.isPending}
                        onClick={() =>
                          change.mutate(id, {
                            onSuccess: () => toast({ title: `You're on ${plan.label}` }),
                            onError: (e) => toast({ title: "Couldn't change the plan", description: e.message }),
                          })
                        }
                      >
                        {PLAN_ORDER.indexOf(id) > PLAN_ORDER.indexOf(billing.plan) ? 'Upgrade' : 'Downgrade'} to {plan.label}
                      </Button>
                      {blockers.length > 0 && (
                        <p className="mt-2 text-xs text-muted">Not available yet: {blockers.join('; ')}.</p>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {owner && (
        <>
          <section aria-labelledby="pm-h" className="flex items-center gap-3 rounded-card border border-line bg-surface p-4">
            <CreditCard className="size-5 text-muted" aria-hidden="true" />
            <div className="mr-auto">
              <h2 id="pm-h" className="text-base font-semibold">Payment method</h2>
              <p className="text-sm text-muted">
                {billing.paymentMethod.brand} ending {billing.paymentMethod.last4} · expires {billing.paymentMethod.expires}
              </p>
            </div>
          </section>

          <section aria-labelledby="inv-h">
            <h2 id="inv-h" className="text-base font-semibold">Invoices</h2>
            <div className="mt-3 overflow-x-auto rounded-card border border-line">
              <table className="w-full min-w-[360px] text-sm">
                <thead className="bg-surface-2 text-left text-xs text-muted">
                  <tr>
                    <th scope="col" className="p-2.5 font-medium">Date</th>
                    <th scope="col" className="p-2.5 font-medium">Amount</th>
                    <th scope="col" className="p-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {billing.invoices.map((inv) => (
                    <tr key={inv.id} className="border-t border-line">
                      <td className="p-2.5">{new Date(inv.date).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</td>
                      <td className="p-2.5 tabular-nums">{formatMoney(inv.amount)}</td>
                      <td className="p-2.5">{inv.status === 'paid' ? 'Paid' : 'Due'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

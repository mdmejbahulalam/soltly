import { ArrowLeft, Check, Lock, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useBilling, useChannels, useConnectChannel, useStartConnect } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { cn } from '@/lib/cn';
import { hasRoom, PLANS } from '@/lib/billing';
import { can } from '@/lib/permissions';
import { PLATFORMS } from '@/lib/platforms';
import { REAL_CHANNELS, REAL_PLATFORMS } from '@/lib/realChannels';
import { useSession } from '@/store/session';
import { platformSchema, type Platform } from '@/types/domain';

type Step = 'pick' | 'authorize' | 'done';

const STEPS: { id: Step; label: string }[] = [
  { id: 'pick', label: 'Choose a platform' },
  { id: 'authorize', label: 'Allow access' },
  { id: 'done', label: 'Ready to post' },
];

const PLATFORM_LIST = REAL_CHANNELS ? REAL_PLATFORMS : platformSchema.options;

const SCOPES = ['Publish posts and media on your behalf', 'Read comments and mentions', 'Read basic profile and post metrics'];

/** A stand-in for each platform's OAuth screen: the real flow would redirect to the platform and back. */
export default function OnboardingPage() {
  const navigate = useNavigate();
  const role = useSession((s) => s.role);
  const { data: channels = [] } = useChannels();
  const { data: billing } = useBilling();
  const mockConnect = useConnectChannel();
  const realConnect = useStartConnect();
  const connect = REAL_CHANNELS ? realConnect : mockConnect;
  const [step, setStep] = useState<Step>('pick');
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [connectedHandle, setConnectedHandle] = useState<string | null>(null);

  if (!can(role, 'manage')) {
    return (
      <EmptyState
        Icon={Lock}
        title="Ask an admin to connect channels"
        description="Only admins and the owner can connect channels to this workspace."
        action={<Link to="/calendar" className="text-sm font-medium text-accent underline">Back to the calendar</Link>}
      />
    );
  }

  const limit = billing ? PLANS[billing.plan].limits.channels : null;
  const full = billing ? !hasRoom(channels.length, limit) : false;
  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const connectedPlatforms = new Set(channels.map((c) => c.platform));

  const allow = () => {
    if (!platform) return;
    if (REAL_CHANNELS) {
      // Real accounts: leave for the platform's sign-in page. It sends the person back to Settings.
      realConnect.mutate({ platform }, { onSuccess: ({ redirectUrl }) => window.location.assign(redirectUrl) });
      return;
    }
    mockConnect.mutate(
      { platform },
      {
        onSuccess: (channel) => {
          setConnectedHandle(channel.handle);
          setStep('done');
        },
      },
    );
  };

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-xl font-semibold tracking-tight">Connect a channel</h1>
        <ol aria-label="Progress" className="mt-4 flex gap-2 text-sm">
          {STEPS.map((s, i) => (
            <li
              key={s.id}
              aria-current={i === stepIndex ? 'step' : undefined}
              className={cn('flex flex-1 items-center gap-2 border-t-2 pt-2', i <= stepIndex ? 'border-accent text-ink' : 'border-line text-muted')}
            >
              <span className="hidden sm:inline">{i + 1}.</span> {s.label}
            </li>
          ))}
        </ol>

        {step === 'pick' && (
          <section className="mt-6" aria-labelledby="pick-h">
            <h2 id="pick-h" className="text-base font-semibold">Where do you want to post?</h2>
            <p className="text-sm text-muted">
              {limit === null ? '' : `${channels.length} of ${limit} channels used on your ${billing ? PLANS[billing.plan].label : ''} plan.`}
            </p>
            {full ? (
              <p role="status" className="mt-4 rounded-card border border-line bg-surface p-3 text-sm">
                You've reached your plan's channel limit.{' '}
                <Link to="/settings/billing" className="font-medium text-accent underline">Upgrade to connect more</Link>.
              </p>
            ) : (
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {PLATFORM_LIST.map((p) => (
                  <li key={p}>
                    <button
                      type="button"
                      onClick={() => {
                        setPlatform(p);
                        setStep('authorize');
                      }}
                      className="flex w-full items-center gap-3 rounded-card border border-line bg-surface p-3 text-left hover:border-accent"
                    >
                      <PlatformGlyph platform={p} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{PLATFORMS[p].label}</span>
                        {connectedPlatforms.has(p) && <span className="block text-xs text-muted">Already connected. Add another account</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {step === 'authorize' && platform && (
          <section className="mt-6 rounded-card border border-line bg-surface p-5" aria-labelledby="auth-h">
            <div className="flex items-center gap-3">
              <PlatformGlyph platform={platform} />
              <h2 id="auth-h" className="text-base font-semibold">Slotly wants to access your {PLATFORMS[platform].label} account</h2>
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              {SCOPES.map((s) => (
                <li key={s} className="flex items-start gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-st-published" aria-hidden="true" />
                  {s}
                </li>
              ))}
            </ul>
            <p className="mt-4 flex items-center gap-2 text-xs text-muted">
              <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
              {REAL_CHANNELS
                ? `You'll sign in on ${PLATFORMS[platform].label} and be sent back here. Slotly never sees your password.`
                : `This is a prototype screen. In the real app you'd sign in on ${PLATFORMS[platform].label} and be sent back here.`}
            </p>
            {connect.isError && (
              <p role="alert" className="mt-3 text-sm text-st-failed">{connect.error.message}</p>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="ghost" onClick={() => setStep('pick')} disabled={connect.isPending}>
                <ArrowLeft className="size-4" aria-hidden="true" /> Back
              </Button>
              <Button variant="primary" onClick={allow} disabled={connect.isPending}>
                {connect.isPending ? 'Connecting…' : connect.isError ? 'Try again' : 'Allow access'}
              </Button>
            </div>
          </section>
        )}

        {step === 'done' && platform && (
          <section className="mt-6 flex flex-col items-center gap-3 rounded-card border border-line bg-surface p-8 text-center" aria-live="polite">
            <span className="flex size-12 items-center justify-center rounded-full bg-st-published/10 text-st-published">
              <Check className="size-6" aria-hidden="true" />
            </span>
            <h2 className="text-lg font-semibold">{PLATFORMS[platform].label} is connected</h2>
            <p className="text-sm text-muted">{connectedHandle} is ready. You can schedule posts to it now.</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Button
                onClick={() => {
                  setStep('pick');
                  setPlatform(null);
                  connect.reset();
                }}
              >
                Connect another
              </Button>
              <Button variant="primary" onClick={() => navigate('/calendar')}>Go to the calendar</Button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

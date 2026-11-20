import { Link2, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  useBilling,
  useChannels,
  useRemoveChannel,
  useSetChannelHealth,
  useSetSampleContent,
  useStartConnect,
  useWorkspace,
} from '@/api/client';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadError } from '@/components/ui/LoadError';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { Skeleton } from '@/components/ui/Skeleton';
import { Switch } from '@/components/ui/Switch';
import { FacebookPagesDialog } from './FacebookPagesDialog';
import { hasRoom, PLANS } from '@/lib/billing';
import { PLATFORMS } from '@/lib/platforms';
import { can } from '@/lib/permissions';
import { REAL_CHANNELS } from '@/lib/realChannels';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';

export function ChannelsTab() {
  const { data: channels = [], isLoading, isError, refetch } = useChannels();
  const { data: billing } = useBilling();
  const { data: workspace } = useWorkspace();
  const setHealth = useSetChannelHealth();
  const setSample = useSetSampleContent();
  const startConnect = useStartConnect();
  const removeChannel = useRemoveChannel();
  const role = useSession((s) => s.role);
  const manage = can(role, 'manage');
  const [params, setParams] = useSearchParams();
  const [pagesFor, setPagesFor] = useState<string | null>(null);

  // The server sends people back here after the platform's sign-in page.
  const outcome = params.get('connect');
  useEffect(() => {
    if (!outcome) return;
    const platform = params.get('platform');
    toast(
      outcome === 'success'
        ? { title: 'Channel connected', description: platform ? `Your ${platform} account is ready.` : undefined }
        : { title: "Couldn't connect the channel", description: 'The sign-in was cancelled or did not finish. Try again.' },
    );
    void refetch();
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('connect');
        next.delete('platform');
        return next;
      },
      { replace: true },
    );
    // Run once per redirect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcome]);

  function onChannelAction(id: string, platform: (typeof channels)[number]['platform'], ok: boolean) {
    const fail = (e: Error) => toast({ title: "Couldn't update the channel", description: e.message });
    if (!REAL_CHANNELS) {
      setHealth.mutate({ id, health: ok ? 'needs_reconnect' : 'connected' }, { onError: fail });
      return;
    }
    if (ok) {
      if (window.confirm('Disconnect this account? Scheduled posts to it will stop publishing.')) {
        removeChannel.mutate(id, { onError: fail });
      }
      return;
    }
    // Reconnecting means signing in again on the platform.
    startConnect.mutate({ platform }, { onSuccess: ({ redirectUrl }) => window.location.assign(redirectUrl), onError: fail });
  }

  const limit = billing ? PLANS[billing.plan].limits.channels : null;
  const atLimit = billing ? !hasRoom(channels.length, limit) : false;

  return (
    <div className="space-y-6">
      <section aria-labelledby="channels-h">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h2 id="channels-h" className="text-base font-semibold">Connected channels</h2>
            <p className="text-sm text-muted">
              {limit === null ? `${channels.length} connected` : `${channels.length} of ${limit} channels used`}
            </p>
          </div>
          {manage &&
            (atLimit ? (
              <Link to="/settings/billing" className="text-sm font-medium text-accent underline">
                Channel limit reached. Upgrade
              </Link>
            ) : (
              <Link
                to="/onboarding"
                className="inline-flex h-10 items-center gap-2 rounded-ctl bg-accent px-4 text-sm font-medium text-accent-ink hover:brightness-110"
              >
                <Plus className="size-4" aria-hidden="true" /> Connect a channel
              </Link>
            ))}
        </div>

        {isLoading ? (
          <div className="mt-4 space-y-2" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : isError ? (
          <LoadError what="your channels" onRetry={refetch} />
        ) : channels.length === 0 ? (
          <EmptyState
            Icon={Link2}
            title="No channels connected"
            description="Connect your first channel to start scheduling posts."
            action={
              manage ? (
                <Link to="/onboarding" className="inline-flex h-10 items-center rounded-ctl bg-accent px-4 text-sm font-medium text-accent-ink">
                  Connect a channel
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
            {channels.map((c) => {
              const ok = c.health === 'connected';
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-3 p-3">
                  {c.avatarUrl ? (
                    <span className="relative shrink-0">
                      <img src={c.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-10 rounded-full object-cover" />
                      <PlatformGlyph platform={c.platform} size="sm" className="absolute -bottom-1 -right-1" />
                    </span>
                  ) : (
                    <PlatformGlyph platform={c.platform} />
                  )}
                  <div className="mr-auto min-w-0">
                    <p className="truncate text-sm font-medium">{c.handle}</p>
                    <p className="text-xs text-muted">{PLATFORMS[c.platform].label} · {c.timezone}</p>
                  </div>
                  <span className={ok ? 'text-sm text-st-published' : 'text-sm text-st-approval'}>
                    {ok ? 'Connected' : 'Needs reconnect'}
                  </span>
                  {manage && REAL_CHANNELS && ok && c.platform === 'facebook' && (
                    <Button size="sm" variant="ghost" onClick={() => setPagesFor(c.id)}>
                      Choose Pages
                    </Button>
                  )}
                  {manage && REAL_CHANNELS && !ok && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove ${c.handle}`}
                      onClick={() => {
                        if (window.confirm('Remove this account from Slotly?')) {
                          removeChannel.mutate(c.id, {
                            onError: (e) => toast({ title: "Couldn't remove the channel", description: e.message }),
                          });
                        }
                      }}
                    >
                      Remove
                    </Button>
                  )}
                  {manage && (
                    <Button
                      size="sm"
                      variant={ok ? 'ghost' : 'primary'}
                      onClick={() => onChannelAction(c.id, c.platform, ok)}
                    >
                      {ok ? 'Disconnect' : 'Reconnect'}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {manage && workspace && (
        <section aria-labelledby="workspace-h" className="rounded-card border border-line bg-surface p-4">
          <div className="flex items-center gap-4">
            <div className="mr-auto">
              <h2 id="workspace-h" className="text-base font-semibold">Sample content</h2>
              <p className="text-sm text-muted">
                Turn off to see the app as a brand-new account would, with no posts, media or messages.
              </p>
            </div>
            <Switch
              label="Sample content"
              checked={workspace.sampleContent}
              disabled={setSample.isPending}
              onCheckedChange={(on) => setSample.mutate(on)}
            />
          </div>
        </section>
      )}
      <FacebookPagesDialog channelId={pagesFor} onClose={() => setPagesFor(null)} />
    </div>
  );
}

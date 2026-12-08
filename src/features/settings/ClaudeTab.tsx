import { useQuery } from '@tanstack/react-query';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { toast } from '@/store/toasts';

const setupSchema = z.union([
  z.object({ enabled: z.literal(false) }),
  z.object({ enabled: z.literal(true), hosted: z.boolean().optional(), url: z.string(), httpUrl: z.string(), certPath: z.string(), token: z.string(), claudeCode: z.string(), claudeDesktop: z.string() }),
]);

async function loadSetup() {
  const res = await fetch('/api/claude');
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return setupSchema.parse(await res.json());
}

const TOOLS = [
  ['List channels, posts and media', 'Ask "what is scheduled this week?"'],
  ['Create and edit posts', 'Drafts stay drafts until you ask for them to be scheduled.'],
  ['Schedule and delete posts', 'Scheduled posts publish automatically, so check what Claude schedules.'],
  ['Read analytics', 'Reach, engagement and per-post results from your connected accounts.'],
  ['Comment on posts', 'Internal team comments, never published.'],
];

function CopyBlock({ label, text, copyLabel }: { label: string; text: string; copyLabel: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Couldn't copy", description: 'Select the text and copy it yourself.' });
    }
  };
  return (
    <div>
      <h3 className="text-sm font-medium">{label}</h3>
      <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-ctl border border-line bg-surface-2 p-3 font-mono text-xs select-all">{text}</pre>
      <Button size="sm" className="mt-2" onClick={copy}>
        {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        {copied ? 'Copied' : copyLabel}
      </Button>
    </div>
  );
}

export function ClaudeTab() {
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['claude-setup'], queryFn: loadSetup });

  if (isLoading) return <Skeleton className="h-72" />;
  if (isError || !data) return <LoadError what="the Claude connection details (is the Slotly server running?)" onRetry={refetch} />;

  return (
    <div className="space-y-6">
      <section aria-labelledby="claude-h">
        <h2 id="claude-h" className="text-base font-semibold">Manage Slotly with Claude</h2>
        <p className="text-sm text-muted">
          Connect Claude over MCP so you can ask it to draft, schedule and review posts and read your analytics. Anyone with the secret token below can control your
          Slotly, so keep it private.
        </p>
      </section>

      {!data.enabled ? (
        <div className="rounded-card border border-line bg-surface p-4 text-sm">
          <p className="font-medium">Claude access is switched off.</p>
          <p className="mt-1 text-muted">
            Add <code className="font-mono">SLOTLY_MCP_TOKEN=</code> and a long random value to <code className="font-mono">server/.env</code>, then restart the
            server. The Windows app does this for you.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-5 rounded-card border border-line bg-surface p-4">
            <CopyBlock label="Claude Code: run this in PowerShell" text={data.claudeCode} copyLabel="Copy command" />
            <CopyBlock
              label="Claude Desktop: add this to claude_desktop_config.json, then restart it (needs Node.js)"
              text={data.claudeDesktop}
              copyLabel="Copy config"
            />
            {data.hosted ? (
              <p className="text-xs text-muted">
                The address is <code className="font-mono">{data.url}</code>. The token is the secret that lets Claude in: treat it like a password, and change{' '}
                <code className="font-mono">SLOTLY_MCP_TOKEN</code> on the server if it leaks. claude.ai&rsquo;s &ldquo;Add custom connector&rdquo; can&rsquo;t be used, because it
                can&rsquo;t send the token.
              </p>
            ) : (
              <>
                <p className="text-xs text-muted">
                  The address is <code className="font-mono">{data.url}</code>. It uses a certificate Slotly made for this computer (<code className="font-mono break-all">{data.certPath}</code>);
                  the commands above tell Claude to trust it. Claude Code needs <code className="font-mono">NODE_EXTRA_CA_CERTS</code> set to that file every time it runs, so for
                  everyday use you can add it once with <code className="font-mono">setx NODE_EXTRA_CA_CERTS &quot;{data.certPath}&quot;</code>. Plain http also works at{' '}
                  <code className="font-mono">{data.httpUrl}</code> and needs no certificate.
                </p>
                <p className="text-xs text-muted">
                  claude.ai&rsquo;s &ldquo;Add custom connector&rdquo; can&rsquo;t be used: it connects from Anthropic&rsquo;s servers, which can&rsquo;t reach this computer.
                </p>
              </>
            )}
          </div>

          <section aria-labelledby="can-h">
            <h2 id="can-h" className="text-base font-semibold">What Claude can do</h2>
            <ul className="mt-3 divide-y divide-line rounded-card border border-line bg-surface text-sm">
              {TOOLS.map(([title, hint]) => (
                <li key={title} className="p-3">
                  <span className="block font-medium">{title}</span>
                  <span className="block text-xs text-muted">{hint}</span>
                </li>
              ))}
            </ul>
          </section>

          <p className="text-xs text-muted">
            Keep the token private: anyone with it can schedule posts to your accounts. In the Windows app, <strong>Connect Claude…</strong> in the tray menu can create a
            new one.
          </p>
        </>
      )}
    </div>
  );
}

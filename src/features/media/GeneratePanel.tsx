import { Sparkles } from 'lucide-react';
import { useId, useState } from 'react';
import { ApiError, useAiStatus, useGenerateMedia, type AiAspect, type AiKind } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { toast } from '@/store/toasts';

const ASPECTS: { id: AiAspect; label: string }[] = [
  { id: '1:1', label: 'Square' },
  { id: '16:9', label: 'Landscape' },
  { id: '9:16', label: 'Vertical' },
];

/** Describe an image or a short video and it lands in the media library under "AI Generated". */
export function GeneratePanel({ disabled }: { disabled: boolean }) {
  const { data: status } = useAiStatus();
  const { mutate, isPending } = useGenerateMedia();
  const [kind, setKind] = useState<AiKind>('image');
  const [aspect, setAspect] = useState<AiAspect>('1:1');
  const [prompt, setPrompt] = useState('');
  const promptId = useId();

  if (!status) return null; // The server has no AI engine (or this is the demo): show nothing.

  const ready = status.enabled && !disabled;
  const submit = () => {
    const text = prompt.trim();
    if (!ready || isPending || text.length < 3) return;
    mutate(
      { kind, prompt: text, aspect },
      {
        onSuccess: (asset) => {
          toast({ title: kind === 'image' ? 'Image ready' : 'Video ready', description: `Saved to ${asset.folder}.` });
          setPrompt('');
        },
        onError: (e) => toast({ title: "Couldn't generate it", description: e instanceof ApiError ? e.message : 'Please try again.' }),
      },
    );
  };

  const chip = (active: boolean) =>
    cn('h-9 rounded-ctl border px-3 text-sm font-medium', active ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-surface hover:bg-surface-2');

  return (
    <section aria-label="Generate with AI" className="mt-4 rounded-ctl border border-line bg-surface p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Sparkles className="size-4 text-accent" aria-hidden="true" />
        Generate with AI
      </h2>
      {!status.enabled && <p className="mt-1 text-xs text-muted">Add your AI key in Slotly Settings to turn this on.</p>}
      <form
        className="mt-3 grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor={promptId} className="sr-only">
          Describe the {kind}
        </label>
        <textarea
          id={promptId}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={2000}
          rows={2}
          disabled={!ready || isPending}
          placeholder={kind === 'image' ? 'A flat-lay of a laptop with a rising keyword chart, bold colors' : 'A slow camera push over a desk with analytics on screen'}
          className="w-full rounded-ctl border border-line bg-surface p-3 text-sm placeholder:text-muted"
        />
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Type" className="flex gap-1.5">
            {(['image', 'video'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={chip(kind === k)}>
                {k === 'image' ? 'Image' : 'Video'}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Shape" className="flex gap-1.5">
            {ASPECTS.map((a) => (
              <button key={a.id} type="button" aria-pressed={aspect === a.id} onClick={() => setAspect(a.id)} className={chip(aspect === a.id)}>
                {a.label}
              </button>
            ))}
          </div>
          <Button type="submit" variant="primary" className="ml-auto" disabled={!ready || isPending || prompt.trim().length < 3}>
            {isPending ? (kind === 'video' ? 'Making video… (a few minutes)' : 'Making image…') : 'Generate'}
          </Button>
        </div>
      </form>
    </section>
  );
}

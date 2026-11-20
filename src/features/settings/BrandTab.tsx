import { ImagePlus, X } from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useBrandKit, useSaveBrandKit } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { LoadError } from '@/components/ui/LoadError';
import { Skeleton } from '@/components/ui/Skeleton';
import { mergeHashtags, normalizeHex, textOn } from '@/lib/brand';
import { can } from '@/lib/permissions';
import { useSession } from '@/store/session';
import { toast } from '@/store/toasts';
import type { BrandKit } from '@/types/domain';

const MAX_LOGO_BYTES = 512 * 1024;

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

export function BrandTab() {
  const { data, isLoading, isError, refetch } = useBrandKit();
  const save = useSaveBrandKit();
  const role = useSession((s) => s.role);
  const manage = can(role, 'manage');

  const [kit, setKit] = useState<BrandKit | null>(null);
  const [colorInput, setColorInput] = useState('');
  const [colorError, setColorError] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState('');

  useEffect(() => {
    if (data) setKit(data);
  }, [data]);

  if (isLoading || (!kit && !isError)) return <Skeleton className="h-80" />;
  if (isError || !kit) return <LoadError what="your brand kit" onRetry={refetch} />;

  const dirty = JSON.stringify(kit) !== JSON.stringify(data);

  const addColor = (e: FormEvent) => {
    e.preventDefault();
    const hex = normalizeHex(colorInput);
    if (!hex) return setColorError('Enter a hex colour like #5B5BD6.');
    if (kit.colors.includes(hex)) return setColorError('That colour is already in your palette.');
    if (kit.colors.length >= 8) return setColorError('A palette holds up to 8 colours.');
    setColorError(null);
    setKit({ ...kit, colors: [...kit.colors, hex] });
    setColorInput('');
  };

  const addTags = (e: FormEvent) => {
    e.preventDefault();
    setKit({ ...kit, hashtags: mergeHashtags(kit.hashtags, tagInput) });
    setTagInput('');
  };

  const onLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast({ title: 'That file is not an image' });
    if (file.size > MAX_LOGO_BYTES) return toast({ title: 'Logo is too large', description: 'Use an image under 512 KB.' });
    setKit({ ...kit, logoUrl: await readAsDataUrl(file) });
  };

  const submit = () =>
    save.mutate(kit, {
      onSuccess: () => toast({ title: 'Brand kit saved' }),
      onError: (err) => toast({ title: "Couldn't save your brand kit", description: err.message }),
    });

  return (
    <div className="space-y-6">
      {!manage && (
        <p className="rounded-card border border-line bg-surface p-3 text-sm text-muted">
          Only admins and the owner can edit the brand kit. You can still see it here.
        </p>
      )}

      <section aria-labelledby="logo-h" className="rounded-card border border-line bg-surface p-4">
        <h2 id="logo-h" className="text-base font-semibold">Logo</h2>
        <div className="mt-3 flex items-center gap-4">
          <div className="flex size-20 items-center justify-center overflow-hidden rounded-card border border-line bg-surface-2">
            {kit.logoUrl ? <img src={kit.logoUrl} alt="Your logo" className="max-h-full max-w-full object-contain" /> : <ImagePlus className="size-6 text-muted" aria-hidden="true" />}
          </div>
          {manage && (
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex h-10 cursor-pointer items-center rounded-ctl border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2 focus-within:ring-2 focus-within:ring-accent">
                {kit.logoUrl ? 'Replace logo' : 'Upload logo'}
                <input type="file" accept="image/*" className="sr-only" onChange={onLogo} />
              </label>
              {kit.logoUrl && (
                <Button variant="ghost" onClick={() => setKit({ ...kit, logoUrl: undefined })}>Remove</Button>
              )}
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="colors-h" className="rounded-card border border-line bg-surface p-4">
        <h2 id="colors-h" className="text-base font-semibold">Colours</h2>
        <p className="text-sm text-muted">The first colour is your primary.</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {kit.colors.map((c, i) => (
            <li key={c} className="flex items-center gap-1 rounded-full border border-line py-1 pr-1 pl-1">
              <span style={{ backgroundColor: c, color: textOn(c) }} className="rounded-full px-2.5 py-0.5 text-xs font-medium">
                {c}{i === 0 ? ' · primary' : ''}
              </span>
              {manage && (
                <button
                  type="button"
                  aria-label={`Remove ${c}`}
                  onClick={() => setKit({ ...kit, colors: kit.colors.filter((x) => x !== c) })}
                  className="flex size-6 items-center justify-center rounded-full text-muted hover:bg-surface-2"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {manage && (
          <form onSubmit={addColor} className="mt-3 flex flex-wrap items-start gap-2" noValidate>
            <div>
              <label htmlFor="brand-color" className="sr-only">Hex colour</label>
              <input
                id="brand-color"
                value={colorInput}
                onChange={(e) => setColorInput(e.target.value)}
                placeholder="#5B5BD6"
                aria-invalid={colorError ? true : undefined}
                className="h-10 w-36 rounded-ctl border border-line bg-surface px-3 text-sm"
              />
              {colorError && <p role="alert" className="mt-1 text-sm text-st-failed">{colorError}</p>}
            </div>
            <Button type="submit">Add colour</Button>
          </form>
        )}
      </section>

      <section aria-labelledby="tags-h" className="rounded-card border border-line bg-surface p-4">
        <h2 id="tags-h" className="text-base font-semibold">Saved hashtags</h2>
        <p className="text-sm text-muted">Add these to a caption in one click from the composer.</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {kit.hashtags.length === 0 && <li className="text-sm text-muted">No hashtags saved yet.</li>}
          {kit.hashtags.map((h) => (
            <li key={h} className="flex items-center gap-1 rounded-full bg-accent-soft py-1 pr-1 pl-3 text-sm text-accent">
              {h}
              {manage && (
                <button
                  type="button"
                  aria-label={`Remove ${h}`}
                  onClick={() => setKit({ ...kit, hashtags: kit.hashtags.filter((x) => x !== h) })}
                  className="flex size-6 items-center justify-center rounded-full hover:bg-surface/60"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {manage && (
          <form onSubmit={addTags} className="mt-3 flex flex-wrap gap-2">
            <label htmlFor="brand-tags" className="sr-only">Hashtags</label>
            <input
              id="brand-tags"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="#YourBrand, #Launch"
              className="h-10 min-w-56 flex-1 rounded-ctl border border-line bg-surface px-3 text-sm"
            />
            <Button type="submit">Add</Button>
          </form>
        )}
      </section>

      {manage && (
        <div className="flex items-center justify-end gap-2">
          {dirty && <span className="text-sm text-muted">Unsaved changes</span>}
          <Button variant="ghost" disabled={!dirty} onClick={() => setKit(data ?? kit)}>Discard</Button>
          <Button variant="primary" disabled={!dirty || save.isPending} onClick={submit}>
            {save.isPending ? 'Saving…' : 'Save brand kit'}
          </Button>
        </div>
      )}
    </div>
  );
}

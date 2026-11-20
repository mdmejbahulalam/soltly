import * as Dialog from '@radix-ui/react-dialog';
import { Check, Film, Images, Search, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useMedia, useMediaFolders } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { filterMedia, folderCounts, NO_FILTERS, sortMedia } from '@/lib/media';
import type { MediaAsset } from '@/types/domain';
import { Thumb } from './MediaTile';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Already attached to the post, so not offered again. */
  excludeIds: string[];
  /** How many more can be attached. */
  remaining: number;
  onPick: (assets: MediaAsset[]) => void;
}

/** A library chooser that opens on top of the composer. */
export function MediaPicker({ open, onOpenChange, excludeIds, remaining, onPick }: Props) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/40" />
        <Dialog.Content className="fixed inset-x-3 top-[5vh] bottom-[5vh] z-[61] mx-auto flex max-w-3xl flex-col rounded-card border border-line bg-surface shadow-float">
          {open && <Body excludeIds={excludeIds} remaining={remaining} onPick={onPick} onClose={() => onOpenChange(false)} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Body({ excludeIds, remaining, onPick, onClose }: Omit<Props, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const { data: assets = [], isLoading, isError, refetch } = useMedia();
  const { data: folderNames = [] } = useMediaFolders();
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const searchId = useId();
  const folderId = useId();

  const folders = useMemo(() => folderCounts(assets, folderNames), [assets, folderNames]);
  const visible = useMemo(
    () =>
      sortMedia(
        filterMedia(assets, { ...NO_FILTERS, query, folder }).filter((a) => !excludeIds.includes(a.id)),
        'newest',
      ),
    [assets, query, folder, excludeIds],
  );
  const full = chosen.length >= remaining;

  const toggle = (id: string) =>
    setChosen((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= remaining ? prev : [...prev, id]));

  function confirm() {
    onPick(chosen.map((id) => assets.find((a) => a.id === id)).filter((a): a is MediaAsset => a !== undefined));
    onClose();
  }

  return (
    <>
      <header className="flex items-start gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1">
          <Dialog.Title className="text-base font-semibold">Choose from library</Dialog.Title>
          <Dialog.Description className="text-sm text-muted">
            {remaining > 0 ? `Pick up to ${remaining} to attach to this post.` : 'This post already has the maximum number of files.'}
          </Dialog.Description>
        </div>
        <Dialog.Close asChild>
          <Button variant="ghost" size="icon" className="-mt-1 -mr-2" aria-label="Close">
            <X className="size-5" aria-hidden="true" />
          </Button>
        </Dialog.Close>
      </header>

      <div className="flex flex-wrap gap-2 border-b border-line px-5 py-3">
        <div className="relative min-w-0 flex-1 basis-48">
          <label htmlFor={searchId} className="sr-only">
            Search media
          </label>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, alt text, tags"
            className="h-10 w-full rounded-ctl border border-line bg-canvas pr-3 pl-9 text-sm placeholder:text-muted"
          />
        </div>
        <label htmlFor={folderId} className="sr-only">
          Folder
        </label>
        <select
          id={folderId}
          value={folder ?? ''}
          onChange={(e) => setFolder(e.target.value || null)}
          className="h-10 rounded-ctl border border-line bg-canvas px-2 text-sm"
        >
          <option value="">All folders</option>
          {folders.map((f) => (
            <option key={f.folder} value={f.folder}>
              {f.folder} ({f.count})
            </option>
          ))}
        </select>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {isLoading ? (
          <p className="text-sm text-muted" role="status">
            Loading library…
          </p>
        ) : isError ? (
          <div className="text-sm">
            <p>Couldn't load the library.</p>
            <Button variant="secondary" size="sm" className="mt-2" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted">
            <Images className="size-8" aria-hidden="true" />
            <p>{assets.length === 0 ? 'The library is empty. Upload files from the Media page.' : 'Nothing to show. Try a different search or folder.'}</p>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {visible.map((asset) => {
              const on = chosen.includes(asset.id);
              const disabled = !on && full;
              return (
                <li key={asset.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    disabled={disabled}
                    onClick={() => toggle(asset.id)}
                    className={cn(
                      'relative block w-full overflow-hidden rounded-card border bg-surface text-left transition-shadow hover:shadow-float disabled:cursor-not-allowed disabled:opacity-50',
                      on ? 'border-accent ring-2 ring-accent' : 'border-line',
                    )}
                  >
                    <Thumb asset={asset} square />
                    <span className="block truncate px-2 py-1.5 text-xs font-medium">{asset.name}</span>
                    {asset.type === 'video' && (
                      <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        <Film className="size-3" aria-hidden="true" />
                        Video
                      </span>
                    )}
                    {on && (
                      <span className="absolute top-1.5 left-1.5 flex size-5 items-center justify-center rounded-full bg-accent text-white">
                        <Check className="size-3" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
        <span className="mr-auto text-sm text-muted" aria-live="polite">
          {chosen.length === 0 ? 'Nothing selected' : `${chosen.length} selected`}
        </span>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" disabled={chosen.length === 0} onClick={confirm}>
          {chosen.length > 0 ? `Add ${chosen.length} to post` : 'Add to post'}
        </Button>
      </footer>
    </>
  );
}

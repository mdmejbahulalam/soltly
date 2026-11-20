import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFacebookPages, useSaveFacebookPages } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { toast } from '@/store/toasts';

interface Props {
  /** The Facebook login's channel id (a Page channel's id also works). */
  channelId: string | null;
  onClose: () => void;
}

/** Pick which of the Pages this Facebook login manages should appear as channels. */
export function FacebookPagesDialog({ channelId, onClose }: Props) {
  const { data: pages, isLoading, isError, error } = useFacebookPages(channelId);
  const save = useSaveFacebookPages();
  const [chosen, setChosen] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (pages) setChosen(new Set(pages.filter((p) => p.selected).map((p) => p.id)));
  }, [pages]);

  const toggle = (id: string) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Dialog.Root open={channelId !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col rounded-card border border-line bg-surface shadow-float">
          <div className="flex items-start gap-3 border-b border-line p-4">
            <div className="mr-auto">
              <Dialog.Title className="text-base font-semibold">Choose Facebook Pages</Dialog.Title>
              <Dialog.Description className="text-sm text-muted">
                Each Page you tick becomes its own channel in Slotly.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label="Close" className="rounded-ctl p-1 text-muted hover:bg-canvas">
                <X className="size-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {isLoading && <p className="text-sm text-muted">Loading your Pages…</p>}
            {isError && (
              <p role="alert" className="text-sm text-st-failed">
                {error.message}
              </p>
            )}
            {pages && pages.length === 0 && <p className="text-sm text-muted">This Facebook account doesn't manage any Pages.</p>}
            {pages && pages.length > 0 && (
              <ul className="space-y-1">
                {pages.map((p) => (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-ctl px-2 py-2 hover:bg-canvas has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--accent,#127a50)]"
                        checked={chosen.has(p.id)}
                        disabled={!p.canPost}
                        onChange={() => toggle(p.id)}
                      />
                      <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
                      {!p.canPost && <span className="text-xs text-muted">Can't post</span>}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center gap-2 border-t border-line p-4">
            <span className="mr-auto text-xs text-muted">{pages ? `${chosen.size} selected` : ''}</span>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!pages || save.isPending}
              onClick={() =>
                channelId &&
                save.mutate(
                  { channelId, pageIds: [...chosen] },
                  {
                    onSuccess: () => {
                      toast({ title: 'Pages updated', description: `${chosen.size} ${chosen.size === 1 ? 'Page is' : 'Pages are'} now channels.` });
                      onClose();
                    },
                    onError: (e) => toast({ title: "Couldn't save the Pages", description: e.message }),
                  },
                )
              }
            >
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

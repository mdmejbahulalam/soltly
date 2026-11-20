import * as Dialog from '@radix-ui/react-dialog';
import { format } from 'date-fns';
import { Plus, Send, Trash2, X } from 'lucide-react';
import { useId, useState } from 'react';
import { ApiError, useCreateMedia, useDeleteMedia, useUpdateMedia } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { aspectLabel, isPlayable, mergeTags, needsAlt, type MediaPatch } from '@/lib/media';
import { dismissToast, toast } from '@/store/toasts';
import { useUI } from '@/store/ui';
import type { MediaAsset } from '@/types/domain';
import { Thumb } from './MediaTile';

interface Props {
  /** The asset to show. The drawer is closed when this is undefined. */
  asset: MediaAsset | undefined;
  folders: string[];
  canEdit: boolean;
  onClose: () => void;
}

export function MediaDetail({ asset, folders, canEdit, onClose }: Props) {
  return (
    <Dialog.Root open={asset !== undefined} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-line bg-surface shadow-float sm:max-w-md">
          {asset && <Body key={asset.id} asset={asset} folders={folders} canEdit={canEdit} onClose={onClose} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

const reason = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

function Body({ asset, folders, canEdit, onClose }: Props & { asset: MediaAsset }) {
  const { mutate: update } = useUpdateMedia();
  const { mutate: remove } = useDeleteMedia();
  const { mutate: create } = useCreateMedia();
  const openComposer = useUI((s) => s.openComposer);

  const [name, setName] = useState(asset.name);
  const [alt, setAlt] = useState(asset.altText ?? '');
  const [tagText, setTagText] = useState('');
  const nameId = useId();
  const altId = useId();
  const folderId = useId();
  const tagId = useId();

  function save(patch: MediaPatch) {
    update(
      { id: asset.id, patch },
      { onError: (e) => toast({ title: "Couldn't save the change", description: reason(e, 'Nothing was changed.') }) },
    );
  }

  function addTags() {
    const next = mergeTags(asset.tags, tagText.split(','));
    setTagText('');
    if (next.length !== asset.tags.length) save({ tags: next });
  }

  function destroy() {
    const toastId = toast({
      title: 'Media deleted',
      description: asset.name,
      action: {
        label: 'Undo',
        onClick: () =>
          create(asset, {
            onError: () => toast({ title: "Couldn't restore it", description: 'Please try again.' }),
          }),
      },
    });
    remove(asset.id, {
      onError: (e) => {
        dismissToast(toastId);
        toast({ title: "Couldn't delete it", description: reason(e, 'It is still in the library.') });
      },
    });
    onClose();
  }

  const options = folders.includes(asset.folder) ? folders : [...folders, asset.folder];
  const inputClass = 'mt-1 w-full rounded-ctl border border-line bg-canvas px-3 text-sm disabled:opacity-60';

  return (
    <>
      <header className="flex items-start gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1">
          <Dialog.Title className="truncate text-base font-semibold">{asset.name}</Dialog.Title>
          <Dialog.Description className="text-sm text-muted">
            {asset.type === 'video' ? 'Video' : 'Image'}
            {asset.width > 0 && ` · ${asset.width}×${asset.height} (${aspectLabel(asset.width, asset.height)})`}
          </Dialog.Description>
        </div>
        <Dialog.Close asChild>
          <Button variant="ghost" size="icon" className="-mt-1 -mr-2" aria-label="Close">
            <X className="size-5" aria-hidden="true" />
          </Button>
        </Dialog.Close>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        <div className="overflow-hidden rounded-card border border-line bg-surface-2">
          {isPlayable(asset) ? (
            <video
              src={asset.url}
              poster={asset.thumbnailUrl}
              controls
              preload="metadata"
              className="max-h-80 w-full object-contain"
            />
          ) : (
            <Thumb asset={asset} className="mx-auto max-h-80" />
          )}
        </div>

        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() => {
                onClose();
                openComposer({ mediaIds: [asset.id] });
              }}
            >
              <Send className="size-4" aria-hidden="true" />
              Use in post
            </Button>
          </div>
        )}

        <div>
          <label htmlFor={nameId} className="text-sm font-medium">
            Name
          </label>
          <input
            id={nameId}
            type="text"
            value={name}
            disabled={!canEdit}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              const next = name.trim();
              if (!next) setName(asset.name);
              else if (next !== asset.name) save({ name: next });
            }}
            className={`${inputClass} h-10`}
          />
        </div>

        {asset.type === 'image' && (
          <div>
            <label htmlFor={altId} className="text-sm font-medium">
              Alt text
            </label>
            <textarea
              id={altId}
              rows={2}
              value={alt}
              disabled={!canEdit}
              onChange={(e) => setAlt(e.target.value)}
              onBlur={() => {
                if (alt.trim() !== (asset.altText ?? '')) save({ altText: alt.trim() || null });
              }}
              placeholder="Describe the picture for people who can't see it"
              className={`${inputClass} resize-none py-2 placeholder:text-muted`}
            />
            {needsAlt(asset) && !alt.trim() && (
              <p className="mt-1 text-xs text-st-approval">Posts using this image will be flagged until it has alt text.</p>
            )}
          </div>
        )}

        <div>
          <label htmlFor={folderId} className="text-sm font-medium">
            Folder
          </label>
          <select
            id={folderId}
            value={asset.folder}
            disabled={!canEdit}
            onChange={(e) => save({ folder: e.target.value })}
            className={`${inputClass} h-10`}
          >
            {options.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={tagId} className="text-sm font-medium">
            Tags
          </label>
          {asset.tags.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {asset.tags.map((tag) => (
                <li
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full border border-line py-0.5 pr-1 pl-2.5 text-xs"
                >
                  #{tag}
                  {canEdit && (
                    <button
                      type="button"
                      aria-label={`Remove tag ${tag}`}
                      onClick={() => save({ tags: asset.tags.filter((t) => t !== tag) })}
                      className="flex size-5 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
                    >
                      <X className="size-3" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canEdit && (
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addTags();
              }}
            >
              <input
                id={tagId}
                type="text"
                value={tagText}
                onChange={(e) => setTagText(e.target.value)}
                placeholder="Add tags, separated by commas"
                className="h-9 min-w-0 flex-1 rounded-ctl border border-line bg-canvas px-3 text-sm placeholder:text-muted"
              />
              <Button type="submit" variant="secondary" size="sm" disabled={!tagText.trim()} className="h-9">
                <Plus className="size-4" aria-hidden="true" />
                Add
              </Button>
            </form>
          )}
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-muted">Added</dt>
          <dd>{format(new Date(asset.createdAt), 'MMM d, yyyy')}</dd>
          <dt className="text-muted">Used in</dt>
          <dd>{asset.usageCount === 0 ? 'No posts yet' : `${asset.usageCount} ${asset.usageCount === 1 ? 'post' : 'posts'}`}</dd>
        </dl>

        {canEdit && (
          <div className="border-t border-line pt-4">
            <Button variant="ghost" className="text-st-failed" disabled={asset.usageCount > 0} onClick={destroy}>
              <Trash2 className="size-4" aria-hidden="true" />
              Delete
            </Button>
            {asset.usageCount > 0 && (
              <p className="mt-1 text-xs text-muted">
                It's used in {asset.usageCount} {asset.usageCount === 1 ? 'post' : 'posts'}. Remove it from them first.
              </p>
            )}
          </div>
        )}
        {!canEdit && <p className="text-xs text-muted">View-only access: you can look but not change media.</p>}
      </div>
    </>
  );
}

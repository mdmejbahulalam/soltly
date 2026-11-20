import { Film, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';
import { aspectLabel, needsAlt } from '@/lib/media';
import type { MediaAsset } from '@/types/domain';

/** The picture itself: a still for images and posters, the first frame for uploaded video. */
export function Thumb({ asset, className, square = false }: { asset: MediaAsset; className?: string; square?: boolean }) {
  const ratio = asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 1;
  const style = { aspectRatio: square ? '1' : String(Math.min(2, Math.max(0.5, ratio))) };
  const still = asset.thumbnailUrl ?? (asset.type === 'image' ? asset.url : undefined);
  return (
    <span className={cn('relative block overflow-hidden bg-surface-2', className)} style={style}>
      {still ? (
        <img src={still} alt={asset.altText ?? ''} loading="lazy" className="size-full object-cover" />
      ) : (
        <video src={asset.url} preload="metadata" muted playsInline className="size-full object-cover" />
      )}
    </span>
  );
}

const usage = (n: number) => (n === 0 ? 'Unused' : `Used in ${n} ${n === 1 ? 'post' : 'posts'}`);

interface Props {
  asset: MediaAsset;
  selected: boolean;
  /** Any tile selected: checkboxes stay visible so more can be added without hovering. */
  selecting: boolean;
  canSelect: boolean;
  onOpen: () => void;
  onToggle: () => void;
}

export function MediaTile({ asset, selected, selecting, canSelect, onOpen, onToggle }: Props) {
  const missingAlt = needsAlt(asset);
  return (
    <li className="group relative mb-3 break-inside-avoid">
      <div
        className={cn(
          'overflow-hidden rounded-card border bg-surface transition-shadow focus-within:shadow-float hover:shadow-float',
          selected ? 'border-accent ring-2 ring-accent' : 'border-line',
        )}
      >
        <button type="button" onClick={onOpen} className="block w-full text-left" aria-haspopup="dialog">
          <Thumb asset={asset} />
          <span className="block px-3 pt-2 pb-2.5">
            <span className="block truncate text-sm font-medium">{asset.name}</span>
            <span className="mt-0.5 block text-xs text-muted">
              {asset.width > 0 ? `${asset.width}×${asset.height} · ${aspectLabel(asset.width, asset.height)}` : 'Size unknown'}
              {' · '}
              {usage(asset.usageCount)}
            </span>
          </span>
        </button>

        <span className="pointer-events-none absolute top-2 right-2 flex flex-col items-end gap-1">
          {asset.type === 'video' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">
              <Film className="size-3" aria-hidden="true" />
              Video
            </span>
          )}
          {missingAlt && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">
              <TriangleAlert className="size-3 text-st-approval" aria-hidden="true" />
              No alt text
            </span>
          )}
        </span>
      </div>

      {canSelect && (
        <label
          className={cn(
            'absolute top-2 left-2 flex size-6 cursor-pointer items-center justify-center rounded-md bg-surface/90 shadow-sm',
            'opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100',
            (selected || selecting) && 'opacity-100',
          )}
        >
          <span className="sr-only">Select {asset.name}</span>
          <input type="checkbox" checked={selected} onChange={onToggle} className="size-4 accent-[var(--accent)]" />
        </label>
      )}
    </li>
  );
}

import { Film, Images, Upload, X } from 'lucide-react';
import { useId, useRef, useState, type DragEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import type { DraftMedia } from './state';

const MAX_FILES = 10;

interface Props {
  media: DraftMedia[];
  onAdd: (items: DraftMedia[]) => void;
  onRemove: (id: string) => void;
  onAlt: (id: string, value: string) => void;
  onDimensions: (id: string, width: number, height: number) => void;
  /** Lets the validation panel focus a specific alt-text field. */
  registerAltInput?: (id: string, el: HTMLInputElement | null) => void;
  /** Opens the library chooser. */
  onChooseFromLibrary?: () => void;
}

export const MAX_MEDIA = MAX_FILES;

export function MediaUploader({
  media,
  onAdd,
  onRemove,
  onAlt,
  onDimensions,
  registerAltInput,
  onChooseFromLibrary,
}: Props) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function addFiles(files: FileList | File[]) {
    const accepted = [...files]
      .filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'))
      .slice(0, Math.max(0, MAX_FILES - media.length));
    if (accepted.length === 0) return;

    const items: DraftMedia[] = accepted.map((file) => ({
      id: crypto.randomUUID(),
      url: URL.createObjectURL(file),
      type: file.type.startsWith('video/') ? 'video' : 'image',
      name: file.name,
      altText: '',
    }));
    onAdd(items);

    // Read image dimensions so aspect-ratio problems can be flagged.
    for (const item of items) {
      if (item.type !== 'image') continue;
      const img = new Image();
      img.onload = () => onDimensions(item.id, img.naturalWidth, img.naturalHeight);
      img.src = item.url;
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    addFiles(event.dataTransfer.files);
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex flex-col items-center gap-1 rounded-card border border-dashed border-line px-4 py-5 text-center text-sm text-muted transition-colors',
          dragging && 'border-accent bg-accent-soft text-accent',
        )}
      >
        <Upload className="size-5" aria-hidden="true" />
        <p>
          Drag images or video here, or{' '}
          <label htmlFor={inputId} className="cursor-pointer font-medium text-accent underline">
            browse
          </label>
        </p>
        {onChooseFromLibrary && (
          <Button
            variant="secondary"
            size="sm"
            className="mt-1"
            disabled={media.length >= MAX_FILES}
            onClick={onChooseFromLibrary}
          >
            <Images className="size-4" aria-hidden="true" />
            Choose from library
          </Button>
        )}
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept="image/*,video/*"
          multiple
          className="sr-only"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {media.length > 0 && (
        <ul className="space-y-2">
          {media.map((item) => (
            <li key={item.id} className="flex items-center gap-3 rounded-card border border-line bg-surface p-2">
              <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-ctl bg-surface-2">
                {item.type === 'image' ? (
                  <img src={item.url} alt="" className="size-full object-cover" />
                ) : (
                  <Film className="size-6 text-muted" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs text-muted">{item.name}</p>
                {item.type === 'image' ? (
                  <input
                    ref={(el) => registerAltInput?.(item.id, el)}
                    type="text"
                    value={item.altText}
                    onChange={(e) => onAlt(item.id, e.target.value)}
                    placeholder="Describe this image (alt text)"
                    aria-label={`Alt text for ${item.name}`}
                    className="mt-1 h-8 w-full rounded-ctl border border-line bg-canvas px-2 text-sm placeholder:text-muted"
                  />
                ) : (
                  <p className="mt-1 text-xs text-muted">Video</p>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={`Remove ${item.name}`}
                onClick={() => {
                  if (!item.fromLibrary) URL.revokeObjectURL(item.url);
                  onRemove(item.id);
                }}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import * as Popover from '@radix-ui/react-popover';
import { Hash, Smile } from 'lucide-react';
import { useRef } from 'react';
import { useBrandKit } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { appendHashtags } from '@/lib/brand';
import { cn } from '@/lib/cn';
import { PLATFORMS } from '@/lib/platforms';
import { countChars } from '@/lib/validation';
import type { Platform } from '@/types/domain';

const EMOJIS = ['😀', '😍', '🔥', '🎉', '👏', '🙌', '💡', '✨', '🚀', '📅', '❤️', '👍', '🙏', '😂', '🤝', '📣'];

interface Props {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /**
   * One counter per platform. Each carries the text that platform will actually
   * receive, so a trimmed per-channel caption shows its own length.
   */
  counters: { platform: Platform; text: string }[];
  placeholder?: string;
}

export function CaptionEditor({ id, value, onChange, counters, placeholder }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const { data: brand } = useBrandKit();

  function insert(text: string) {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + text.length, start + text.length);
    });
  }

  return (
    <div className="rounded-card border border-line bg-surface focus-within:border-accent">
      <textarea
        ref={ref}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? 'What do you want to share?'}
        rows={6}
        className="block min-h-36 w-full resize-y rounded-t-card bg-transparent p-3 text-sm leading-relaxed outline-none placeholder:text-muted"
      />
      <div className="flex flex-wrap items-center gap-1 border-t border-line px-2 py-1.5">
        <Popover.Root>
          <Popover.Trigger asChild>
            <Button variant="ghost" size="icon" className="size-8" aria-label="Insert emoji">
              <Smile className="size-4" aria-hidden="true" />
            </Button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              sideOffset={6}
              className="z-[70] grid w-56 grid-cols-8 gap-0.5 rounded-card border border-line bg-surface p-2 shadow-float"
            >
              {EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="flex size-6 items-center justify-center rounded text-base hover:bg-surface-2"
                  onClick={() => insert(emoji)}
                  aria-label={`Insert ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Insert hashtag"
          onClick={() => insert('#')}
        >
          <Hash className="size-4" aria-hidden="true" />
        </Button>
        {brand && brand.hashtags.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8"
            onClick={() => {
              onChange(appendHashtags(value, brand.hashtags));
              requestAnimationFrame(() => ref.current?.focus());
            }}
          >
            Brand hashtags
          </Button>
        )}

        <ul className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" aria-label="Character counts">
          {counters.length === 0 && <li className="text-muted">{countChars(value)} characters</li>}
          {counters.map(({ platform, text }) => {
            const { label, maxChars } = PLATFORMS[platform];
            const length = countChars(text);
            const over = length > maxChars;
            return (
              <li key={platform} className={cn('tabular-nums', over ? 'font-semibold text-st-failed' : 'text-muted')}>
                {label} {length.toLocaleString()}/{maxChars.toLocaleString()}
                {over && <span className="sr-only"> over the limit</span>}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

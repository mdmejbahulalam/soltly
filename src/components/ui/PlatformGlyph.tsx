import { PLATFORMS } from '@/lib/platforms';
import { cn } from '@/lib/cn';
import type { Platform } from '@/types/domain';

interface Props {
  platform: Platform;
  size?: 'sm' | 'md';
  className?: string;
}

export function PlatformGlyph({ platform, size = 'md', className }: Props) {
  const meta = PLATFORMS[platform];
  return (
    <span
      role="img"
      aria-label={meta.label}
      title={meta.label}
      style={{ backgroundColor: meta.color }}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md font-semibold text-white ring-1 ring-white/20',
        size === 'sm' ? 'size-5 text-[9px]' : 'size-7 text-[11px]',
        className,
      )}
    >
      {meta.short}
    </span>
  );
}

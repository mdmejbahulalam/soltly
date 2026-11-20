import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { cn } from '@/lib/cn';
import type { Channel } from '@/types/domain';

interface Props {
  channels: Channel[];
  selected: string[];
  onToggle: (id: string) => void;
}

export function ChannelPicker({ channels, selected, onToggle }: Props) {
  return (
    <div role="group" aria-label="Channels to post to" className="flex flex-wrap gap-2">
      {channels.map((channel) => {
        const pressed = selected.includes(channel.id);
        const broken = channel.health === 'needs_reconnect';
        return (
          <button
            key={channel.id}
            type="button"
            aria-pressed={pressed}
            disabled={broken}
            title={broken ? 'Reconnect this channel in Settings to publish' : channel.handle}
            onClick={() => onToggle(channel.id)}
            className={cn(
              'inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface py-0 pr-3.5 pl-1.5 text-sm font-medium transition-colors hover:bg-surface-2',
              pressed && 'border-accent bg-accent-soft text-accent hover:bg-accent-soft',
              broken && 'opacity-50',
            )}
          >
            <PlatformGlyph platform={channel.platform} />
            <span className="max-w-32 truncate">{channel.handle}</span>
            {broken && <span className="text-xs text-st-approval">Reconnect</span>}
          </button>
        );
      })}
    </div>
  );
}

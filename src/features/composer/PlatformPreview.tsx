import {
  Bookmark,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Repeat2,
  Send,
  Share2,
  ThumbsUp,
} from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { PLATFORMS } from '@/lib/platforms';
import type { Channel } from '@/types/domain';
import type { DraftMedia } from './state';

interface Props {
  channel: Channel;
  caption: string;
  media: DraftMedia[];
}

function truncate(text: string, max: number): { text: string; cut: boolean } {
  return text.length > max ? { text: text.slice(0, max).trimEnd(), cut: true } : { text, cut: false };
}

function MediaBlock({ media, className }: { media: DraftMedia[]; className?: string }) {
  const first = media[0];
  return (
    <div className={`relative overflow-hidden bg-surface-2 ${className ?? ''}`}>
      {first?.type === 'image' && <img src={first.url} alt="" className="size-full object-cover" />}
      {first?.type === 'video' && <video src={first.url} muted className="size-full object-cover" />}
      {!first && (
        <div className="flex size-full items-center justify-center text-muted">
          <ImageIcon className="size-8" aria-hidden="true" />
        </div>
      )}
      {media.length > 1 && (
        <span className="absolute top-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white">
          1/{media.length}
        </span>
      )}
    </div>
  );
}

function Placeholder({ caption }: { caption: string }) {
  return caption ? (
    <span className="whitespace-pre-wrap">{caption}</span>
  ) : (
    <span className="text-muted">Your caption will appear here.</span>
  );
}

function InstagramPreview({ channel, caption, media }: Props) {
  const { text, cut } = truncate(caption, 125);
  return (
    <article className="overflow-hidden rounded-card border border-line bg-surface text-sm">
      <header className="flex items-center gap-2 p-3">
        <Avatar name={channel.name} className="size-8" />
        <span className="font-semibold">{channel.handle.replace('@', '')}</span>
      </header>
      <MediaBlock media={media} className="aspect-square" />
      <div className="flex items-center gap-3 px-3 pt-3">
        <Heart className="size-5" aria-hidden="true" />
        <MessageCircle className="size-5" aria-hidden="true" />
        <Send className="size-5" aria-hidden="true" />
        <Bookmark className="ml-auto size-5" aria-hidden="true" />
      </div>
      <p className="p-3 pt-2">
        <span className="font-semibold">{channel.handle.replace('@', '')}</span>{' '}
        {caption ? (
          <>
            <span className="whitespace-pre-wrap">{text}</span>
            {cut && <span className="text-muted">… more</span>}
          </>
        ) : (
          <Placeholder caption="" />
        )}
      </p>
    </article>
  );
}

function LinkedInPreview({ channel, caption, media }: Props) {
  const { text, cut } = truncate(caption, 210);
  return (
    <article className="overflow-hidden rounded-card border border-line bg-surface text-sm">
      <header className="flex items-center gap-2 p-3">
        <Avatar name={channel.name} className="size-10" />
        <div className="leading-tight">
          <p className="font-semibold">{channel.name}</p>
          <p className="text-xs text-muted">Just now</p>
        </div>
      </header>
      <p className="px-3 pb-3">
        {caption ? (
          <>
            <span className="whitespace-pre-wrap">{text}</span>
            {cut && <span className="text-muted">…see more</span>}
          </>
        ) : (
          <Placeholder caption="" />
        )}
      </p>
      {media.length > 0 && <MediaBlock media={media} className="aspect-[1.91/1]" />}
      <footer className="flex items-center justify-around border-t border-line p-2 text-xs font-medium text-muted">
        <span className="inline-flex items-center gap-1.5"><ThumbsUp className="size-4" aria-hidden="true" />Like</span>
        <span className="inline-flex items-center gap-1.5"><MessageCircle className="size-4" aria-hidden="true" />Comment</span>
        <span className="inline-flex items-center gap-1.5"><Repeat2 className="size-4" aria-hidden="true" />Repost</span>
        <span className="inline-flex items-center gap-1.5"><Send className="size-4" aria-hidden="true" />Send</span>
      </footer>
    </article>
  );
}

function XPreview({ channel, caption, media }: Props) {
  return (
    <article className="flex gap-3 rounded-card border border-line bg-surface p-3 text-sm">
      <Avatar name={channel.name} className="size-10" />
      <div className="min-w-0 flex-1">
        <p>
          <span className="font-semibold">{channel.name}</span>{' '}
          <span className="text-muted">{channel.handle} · now</span>
        </p>
        <p className="mt-0.5">
          <Placeholder caption={caption} />
        </p>
        {media.length > 0 && <MediaBlock media={media} className="mt-2 aspect-video rounded-card border border-line" />}
        <div className="mt-3 flex items-center justify-between pr-6 text-muted">
          <MessageCircle className="size-4" aria-hidden="true" />
          <Repeat2 className="size-4" aria-hidden="true" />
          <Heart className="size-4" aria-hidden="true" />
          <Share2 className="size-4" aria-hidden="true" />
        </div>
      </div>
    </article>
  );
}

function TikTokPreview({ channel, caption, media }: Props) {
  const { text, cut } = truncate(caption, 100);
  return (
    <article className="relative mx-auto aspect-[9/16] w-full max-w-60 overflow-hidden rounded-card border border-line bg-black text-sm text-white">
      <MediaBlock media={media} className="absolute inset-0" />
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10">
        <p className="font-semibold">{channel.handle}</p>
        <p className="mt-1 text-xs">
          {caption ? (
            <>
              <span className="whitespace-pre-wrap">{text}</span>
              {cut && '… more'}
            </>
          ) : (
            <span className="opacity-70">Your caption will appear here.</span>
          )}
        </p>
      </div>
    </article>
  );
}

function GenericPreview({ channel, caption, media }: Props) {
  return (
    <article className="overflow-hidden rounded-card border border-line bg-surface text-sm">
      <header className="flex items-center gap-2 p-3">
        <Avatar name={channel.name} className="size-8" />
        <div className="leading-tight">
          <p className="font-semibold">{channel.name}</p>
          <p className="text-xs text-muted">{PLATFORMS[channel.platform].label}</p>
        </div>
      </header>
      <p className="px-3 pb-3">
        <Placeholder caption={caption} />
      </p>
      {media.length > 0 && <MediaBlock media={media} className="aspect-video" />}
    </article>
  );
}

export function PlatformPreview(props: Props) {
  switch (props.channel.platform) {
    case 'instagram':
      return <InstagramPreview {...props} />;
    case 'linkedin':
      return <LinkedInPreview {...props} />;
    case 'x':
      return <XPreview {...props} />;
    case 'tiktok':
      return <TikTokPreview {...props} />;
    default:
      return <GenericPreview {...props} />;
  }
}

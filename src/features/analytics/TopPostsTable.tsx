import { format } from 'date-fns';
import { ArrowDown, ImageOff } from 'lucide-react';
import { PlatformGlyph } from '@/components/ui/PlatformGlyph';
import { cn } from '@/lib/cn';
import { postRate, type PostSort } from '@/lib/analytics';
import type { Channel, PostPerformance } from '@/types/domain';
import { formatCount, formatPercent } from './format';

const COLUMNS: { sort: PostSort; label: string }[] = [
  { sort: 'reach', label: 'Reach' },
  { sort: 'rate', label: 'Eng. rate' },
  { sort: 'clicks', label: 'Clicks' },
];

interface Props {
  posts: PostPerformance[];
  channels: Channel[];
  sort: PostSort;
  onSort: (sort: PostSort) => void;
}

export function TopPostsTable({ posts, channels, sort, onSort }: Props) {
  const byId = new Map(channels.map((c) => [c.id, c]));
  return (
    <table className="w-full text-left text-sm">
      <caption className="sr-only">Top posts, best first. Use the column buttons to change what they are ranked by.</caption>
      <thead>
        <tr className="border-b border-line text-xs text-muted">
          <th scope="col" className="pb-2 font-medium">
            Post
          </th>
          {COLUMNS.map((col) => (
            <th key={col.sort} scope="col" aria-sort={sort === col.sort ? 'descending' : 'none'} className="pb-2 text-right font-medium">
              <button
                type="button"
                onClick={() => onSort(col.sort)}
                className={cn('inline-flex items-center gap-0.5 rounded px-1 py-0.5 hover:text-ink', sort === col.sort && 'text-ink')}
              >
                {col.label}
                {sort === col.sort && <ArrowDown className="size-3" aria-hidden="true" />}
              </button>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {posts.map((post) => {
          const channel = byId.get(post.channelId);
          return (
            <tr key={`${post.postId}-${post.channelId}`} className="border-b border-line last:border-0">
              <td className="py-2.5 pr-2">
                <div className="flex items-center gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-ctl bg-surface-2">
                    {post.thumbnailUrl ? (
                      <img src={post.thumbnailUrl} alt="" loading="lazy" className="size-full object-cover" />
                    ) : (
                      <ImageOff className="size-4 text-muted" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-sm">{post.caption}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                      {channel && <PlatformGlyph platform={channel.platform} size="sm" />}
                      {format(new Date(post.publishedAt), 'MMM d, yyyy')}
                    </span>
                  </span>
                </div>
              </td>
              <td className="py-2.5 text-right tabular-nums">{formatCount(post.reach)}</td>
              <td className="py-2.5 text-right tabular-nums">{formatPercent(postRate(post), 1)}</td>
              <td className="py-2.5 text-right tabular-nums">{formatCount(post.clicks)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

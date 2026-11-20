import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Channel, Post } from '@/types/domain';
import { CalendarDnd, dropTarget } from './CalendarDnd';
import { ListView } from './ListView';
import { MonthView } from './MonthView';

afterEach(cleanup);

const channel: Channel = {
  id: 'ch_x',
  platform: 'x',
  name: 'Slotly on X',
  handle: '@slotlyhq',
  health: 'connected',
  timezone: 'UTC',
};
const channelsById = new Map([[channel.id, channel]]);

function post(id: string, when: Date, status: Post['status'] = 'scheduled'): Post {
  return {
    id,
    caption: `Caption ${id}`,
    mediaIds: [],
    channelIds: [channel.id],
    variants: [],
    status,
    scheduledAt: when.toISOString(),
    authorId: 'u',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  } as Post;
}

function wrap(node: React.ReactNode) {
  const client = new QueryClient();
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

describe('dropTarget', () => {
  const original = post('a', new Date(2026, 10, 18, 15, 25));

  it('keeps the time of day when dropped on a day', () => {
    const target = dropTarget(original, { day: new Date(2026, 10, 24) });
    expect(target).toEqual(new Date(2026, 10, 24, 15, 25));
  });

  it('takes the hour but keeps the minutes when dropped on an hour slot', () => {
    const target = dropTarget(original, { slot: new Date(2026, 10, 24, 9) });
    expect(target).toEqual(new Date(2026, 10, 24, 9, 25));
  });

  it('is null for anything that is not a calendar target', () => {
    expect(dropTarget(original, undefined)).toBeNull();
    expect(dropTarget(original, {})).toBeNull();
  });
});

describe('MonthView', () => {
  // A month far in the future so nothing counts as "past".
  const anchor = new Date(2031, 2, 10); // March 2031
  const day = (d: number, h: number) => new Date(2031, 2, d, h);

  it('collapses extra posts into a "+N more" popover with every post in it', () => {
    const posts = [1, 2, 3, 4, 5].map((n) => post(`p${n}`, day(12, 8 + n)));
    wrap(
      <CalendarDnd channelsById={channelsById}>
        <MonthView anchor={anchor} posts={posts} channelsById={channelsById} onOpenDay={() => {}} />
      </CalendarDnd>,
    );

    const cell = screen.getByRole('gridcell', { name: /Wednesday March 12, 5 posts/ });
    const more = within(cell).getByRole('button', { name: /\+2 more/ });
    expect(within(cell).getAllByRole('button', { name: /Scheduled post at/ })).toHaveLength(3);

    fireEvent.click(more);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByRole('button', { name: /Scheduled post at/ })).toHaveLength(5);
  });

  it('lists the weeks Monday first and opens a day from the phone tap target', () => {
    const onOpenDay = vi.fn();
    wrap(
      <CalendarDnd channelsById={channelsById}>
        <MonthView anchor={anchor} posts={[post('p', day(5, 10))]} channelsById={channelsById} onOpenDay={onOpenDay} />
      </CalendarDnd>,
    );

    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

    fireEvent.click(screen.getByRole('button', { name: /Open Wednesday March 5, 1 post/ }));
    expect(onOpenDay).toHaveBeenCalledTimes(1);
    expect(onOpenDay.mock.calls[0]![0].getDate()).toBe(5);
  });
});

describe('ListView', () => {
  const anchor = new Date(2031, 2, 10);

  it('shows only days that have posts, in order, with posts earliest first', () => {
    const posts = [
      post('late', new Date(2031, 2, 20, 17)),
      post('early', new Date(2031, 2, 20, 8)),
      post('first', new Date(2031, 2, 3, 12)),
      post('otherMonth', new Date(2031, 3, 2, 12)),
    ];
    wrap(<ListView anchor={anchor} posts={posts} channelsById={channelsById} />);

    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Monday, Mar 3', 'Thursday, Mar 20']);

    const lastDay = screen.getByRole('heading', { name: 'Thursday, Mar 20' }).closest('li') as HTMLElement;
    const order = within(lastDay)
      .getAllByRole('button', { name: /Scheduled post at/ })
      .map((b) => b.getAttribute('aria-label'));
    expect(order[0]).toContain('Caption early');
    expect(order[1]).toContain('Caption late');
  });

  it('says so when the month has nothing in it', () => {
    wrap(<ListView anchor={anchor} posts={[]} channelsById={channelsById} />);
    expect(screen.getByText('Nothing scheduled in March')).toBeInTheDocument();
  });
});
